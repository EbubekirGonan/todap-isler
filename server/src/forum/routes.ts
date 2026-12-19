import { Router } from "express";
import type pg from "pg";
import { requireAuth } from "../auth/session.js";
import { query, withTransaction } from "../db.js";
import { HttpError } from "../http-error.js";
import { recordActivity } from "../activity/service.js";
import {
  canDeleteForumEntry,
  canEditForumEntry,
  canManageForumTopic,
} from "../policy/visibility.js";
import { asObject, parseId, parseRequiredText } from "../validation.js";

export const forumRouter = Router();

forumRouter.use(requireAuth);

type EntrySort = "newest" | "stars";

function parseEntrySort(value: unknown): EntrySort {
  if (value === undefined) return "newest";
  if (value !== "newest" && value !== "stars") {
    throw new HttpError(400, "Geçersiz sıralama.");
  }
  return value;
}

function parseTopicTitle(value: unknown): string {
  const body = asObject(value);
  if (Object.keys(body).some((key) => key !== "title")) {
    throw new HttpError(400, "Başlıkta desteklenmeyen bir alan var.");
  }
  return parseRequiredText(body.title, "Başlık", 200);
}

function parseEntryBody(value: unknown): string {
  const body = asObject(value);
  if (Object.keys(body).some((key) => key !== "body")) {
    throw new HttpError(400, "Gönderide desteklenmeyen bir alan var.");
  }
  return parseRequiredText(body.body, "Gönderi", 5000);
}

async function lockActiveForumEntry(
  client: pg.PoolClient,
  entryId: string,
): Promise<{ user_id: string; topic_id: string; topic_title: string } | null> {
  const topicResult = await client.query<{ topic_id: string }>(
    `SELECT e.topic_id::text AS topic_id
       FROM forum_entries e
       JOIN forum_topics t ON t.id = e.topic_id
      WHERE e.id = $1 AND e.deleted_at IS NULL AND t.deleted_at IS NULL`,
    [entryId],
  );
  const topicId = topicResult.rows[0]?.topic_id;
  if (!topicId) return null;

  const topic = await client.query<{ title: string }>(
    "SELECT title FROM forum_topics WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
    [topicId],
  );
  if (!topic.rows[0]) return null;

  const entry = await client.query<{ user_id: string; topic_id: string }>(
    `SELECT user_id::text, topic_id::text
       FROM forum_entries
      WHERE id = $1 AND topic_id = $2 AND deleted_at IS NULL
      FOR UPDATE`,
    [entryId, topicId],
  );
  return entry.rows[0] ? { ...entry.rows[0], topic_title: topic.rows[0].title } : null;
}

forumRouter.get("/topics", async (req, res) => {
  const result = await query<{
    id: string;
    title: string;
    createdBy: string;
    createdById: string;
    createdAt: Date;
    updatedAt: Date;
    entryCount: number;
    isMine: boolean;
  }>(
    `SELECT t.id::text AS id, t.title, u.name AS "createdBy",
            t.created_by::text AS "createdById", t.created_at AS "createdAt",
            t.updated_at AS "updatedAt", count(e.id)::integer AS "entryCount",
            (t.created_by = $1) AS "isMine"
       FROM forum_topics t
       JOIN users u ON u.id = t.created_by
       LEFT JOIN forum_entries e
         ON e.topic_id = t.id AND e.deleted_at IS NULL
      WHERE t.deleted_at IS NULL
      GROUP BY t.id, u.name
      ORDER BY t.updated_at DESC, t.id DESC`,
    [req.user!.id],
  );
  res.json({
    topics: result.rows.map(({ createdById, ...topic }) => ({
      ...topic,
      canManage: canManageForumTopic(req.user!, createdById),
    })),
  });
});

forumRouter.post("/topics", async (req, res) => {
  const title = parseTopicTitle(req.body);
  const id = await withTransaction(async (client) => {
    const result = await client.query<{ id: string }>(
      "INSERT INTO forum_topics (title, created_by) VALUES ($1, $2) RETURNING id::text",
      [title, req.user!.id],
    );
    const topicId = result.rows[0].id;
    await recordActivity(client, {
      userId: req.user!.id,
      action: "created",
      entityType: "forum_topic",
      entityId: topicId,
      entityName: title,
    });
    return topicId;
  });
  res.status(201).json({ id });
});

forumRouter.get("/starred", async (req, res) => {
  const result = await query<{
    id: string;
    topicId: string;
    topicTitle: string;
    body: string;
    authorName: string;
    createdAt: Date;
    updatedAt: Date;
    starCount: number;
    isMine: boolean;
    isStarredByMe: boolean;
    authorId: string;
    my_star_id: string;
    my_star_started_at: Date;
  }>(
    `SELECT e.id::text AS id, t.id::text AS "topicId", t.title AS "topicTitle",
            e.body, author.name AS "authorName", e.created_at AS "createdAt",
            e.updated_at AS "updatedAt", count(all_stars.id)::integer AS "starCount",
            (e.user_id = $1) AS "isMine", true AS "isStarredByMe",
            e.user_id::text AS "authorId",
            my_star.id AS my_star_id, my_star.started_at AS my_star_started_at
       FROM forum_entry_stars my_star
       JOIN forum_entries e ON e.id = my_star.entry_id
       JOIN forum_topics t ON t.id = e.topic_id
       JOIN users author ON author.id = e.user_id
       LEFT JOIN forum_entry_stars all_stars
         ON all_stars.entry_id = e.id AND all_stars.ended_at IS NULL
      WHERE my_star.user_id = $1 AND my_star.ended_at IS NULL
        AND e.deleted_at IS NULL AND t.deleted_at IS NULL
      GROUP BY e.id, t.id, author.name, my_star.id, my_star.started_at
      ORDER BY my_star.started_at DESC, my_star.id DESC`,
    [req.user!.id],
  );
  res.json({
    entries: result.rows.map(({ my_star_id: _id, my_star_started_at: _startedAt, authorId, ...entry }) => ({
      ...entry,
      canEdit: canEditForumEntry(req.user!, authorId),
      canDelete: canDeleteForumEntry(req.user!, authorId),
    })),
  });
});

forumRouter.get("/topics/:id", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz başlık kimliği.");
  const sort = parseEntrySort(req.query.sort);
  const topicResult = await query<{
    id: string;
    title: string;
    createdBy: string;
    createdById: string;
    createdAt: Date;
    updatedAt: Date;
  }>(
    `SELECT t.id::text AS id, t.title, u.name AS "createdBy",
            t.created_by::text AS "createdById",
            t.created_at AS "createdAt", t.updated_at AS "updatedAt"
       FROM forum_topics t
       JOIN users u ON u.id = t.created_by
      WHERE t.id = $1 AND t.deleted_at IS NULL`,
    [id],
  );
  const topic = topicResult.rows[0];
  if (!topic) throw new HttpError(404, "Başlık bulunamadı.");

  const orderBy = sort === "stars"
    ? "count(s.id) DESC, e.created_at DESC, e.id DESC"
    : "e.created_at DESC, e.id DESC";
  const entries = await query<{
    id: string;
    body: string;
    authorName: string;
    createdAt: Date;
    updatedAt: Date;
    starCount: number;
    isMine: boolean;
    isStarredByMe: boolean;
    userId: string;
  }>(
    `SELECT e.id::text AS id, e.body, u.name AS "authorName",
            e.created_at AS "createdAt", e.updated_at AS "updatedAt",
            count(s.id)::integer AS "starCount",
            (e.user_id = $2) AS "isMine",
            EXISTS (
              SELECT 1 FROM forum_entry_stars own_star
               WHERE own_star.entry_id = e.id
                 AND own_star.user_id = $2
                 AND own_star.ended_at IS NULL
            ) AS "isStarredByMe",
            e.user_id::text AS "userId"
       FROM forum_entries e
       JOIN users u ON u.id = e.user_id
       LEFT JOIN forum_entry_stars s
         ON s.entry_id = e.id AND s.ended_at IS NULL
      WHERE e.topic_id = $1 AND e.deleted_at IS NULL
      GROUP BY e.id, u.name, e.user_id
      ORDER BY ${orderBy}`,
    [id, req.user!.id],
  );
  const canManage = canManageForumTopic(req.user!, topic.createdById);
  res.json({
    topic: {
      id: topic.id,
      title: topic.title,
      createdBy: topic.createdBy,
      createdAt: topic.createdAt,
      updatedAt: topic.updatedAt,
      isMine: topic.createdById === req.user!.id,
      canManage,
      sort,
      entries: entries.rows.map(({ userId, ...entry }) => ({
        ...entry,
        canEdit: canEditForumEntry(req.user!, userId),
        canDelete: canDeleteForumEntry(req.user!, userId),
      })),
    },
  });
});

forumRouter.patch("/topics/:id", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz başlık kimliği.");
  const title = parseTopicTitle(req.body);
  await withTransaction(async (client) => {
    const result = await client.query<{ created_by: string }>(
      "SELECT created_by::text FROM forum_topics WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [id],
    );
    const topic = result.rows[0];
    if (!topic || !canManageForumTopic(req.user!, topic.created_by)) {
      throw new HttpError(404, "Başlık bulunamadı.");
    }
    await client.query(
      "UPDATE forum_topics SET title = $2, updated_at = now() WHERE id = $1 AND deleted_at IS NULL",
      [id, title],
    );
    await recordActivity(client, {
      userId: req.user!.id,
      action: "renamed",
      entityType: "forum_topic",
      entityId: id,
      entityName: title,
    });
  });
  res.status(204).end();
});

forumRouter.delete("/topics/:id", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz başlık kimliği.");
  await withTransaction(async (client) => {
    const result = await client.query<{ created_by: string; title: string }>(
      "SELECT created_by::text, title FROM forum_topics WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [id],
    );
    const topic = result.rows[0];
    if (!topic || !canManageForumTopic(req.user!, topic.created_by)) {
      throw new HttpError(404, "Başlık bulunamadı.");
    }
    await client.query(
      "UPDATE forum_topics SET deleted_at = now(), updated_at = now() WHERE id = $1",
      [id],
    );
    await client.query(
      `UPDATE forum_entry_stars s
          SET ended_at = now()
         FROM forum_entries e
        WHERE s.entry_id = e.id AND e.topic_id = $1 AND s.ended_at IS NULL`,
      [id],
    );
    await recordActivity(client, {
      userId: req.user!.id,
      action: "deleted",
      entityType: "forum_topic",
      entityId: id,
      entityName: topic.title,
    });
  });
  res.status(204).end();
});

forumRouter.post("/topics/:id/entries", async (req, res) => {
  const topicId = parseId(req.params.id, "Geçersiz başlık kimliği.");
  const body = parseEntryBody(req.body);
  const id = await withTransaction(async (client) => {
    const topic = await client.query<{ id: string; title: string }>(
      "SELECT id::text, title FROM forum_topics WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [topicId],
    );
    if (!topic.rows[0]) throw new HttpError(404, "Başlık bulunamadı.");
    const result = await client.query<{ id: string }>(
      "INSERT INTO forum_entries (topic_id, user_id, body) VALUES ($1, $2, $3) RETURNING id::text",
      [topicId, req.user!.id, body],
    );
    await client.query("UPDATE forum_topics SET updated_at = now() WHERE id = $1", [topicId]);
    await recordActivity(client, {
      userId: req.user!.id,
      action: "created",
      entityType: "forum_entry",
      entityId: result.rows[0].id,
      entityName: topic.rows[0].title,
    });
    return result.rows[0].id;
  });
  res.status(201).json({ id });
});

forumRouter.patch("/entries/:id", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz gönderi kimliği.");
  const body = parseEntryBody(req.body);
  await withTransaction(async (client) => {
    const entry = await lockActiveForumEntry(client, id);
    if (!entry || !canEditForumEntry(req.user!, entry.user_id)) {
      throw new HttpError(404, "Gönderi bulunamadı.");
    }
    await client.query(
      "UPDATE forum_entries SET body = $2, updated_at = now() WHERE id = $1",
      [id, body],
    );
    await client.query(
      "UPDATE forum_topics SET updated_at = now() WHERE id = $1 AND deleted_at IS NULL",
      [entry.topic_id],
    );
    await recordActivity(client, {
      userId: req.user!.id,
      action: "updated",
      entityType: "forum_entry",
      entityId: id,
      entityName: entry.topic_title,
    });
  });
  res.status(204).end();
});

forumRouter.delete("/entries/:id", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz gönderi kimliği.");
  await withTransaction(async (client) => {
    const entry = await lockActiveForumEntry(client, id);
    if (!entry || !canDeleteForumEntry(req.user!, entry.user_id)) {
      throw new HttpError(404, "Gönderi bulunamadı.");
    }
    await client.query("UPDATE forum_entries SET deleted_at = now(), updated_at = now() WHERE id = $1", [id]);
    await client.query(
      "UPDATE forum_entry_stars SET ended_at = now() WHERE entry_id = $1 AND ended_at IS NULL",
      [id],
    );
    await client.query(
      "UPDATE forum_topics SET updated_at = now() WHERE id = $1 AND deleted_at IS NULL",
      [entry.topic_id],
    );
    await recordActivity(client, {
      userId: req.user!.id,
      action: "deleted",
      entityType: "forum_entry",
      entityId: id,
      entityName: entry.topic_title,
    });
  });
  res.status(204).end();
});

forumRouter.put("/entries/:id/star", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz gönderi kimliği.");
  await withTransaction(async (client) => {
    if (!await lockActiveForumEntry(client, id)) throw new HttpError(404, "Gönderi bulunamadı.");
    await client.query(
      `INSERT INTO forum_entry_stars (entry_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT (entry_id, user_id) WHERE ended_at IS NULL DO NOTHING`,
      [id, req.user!.id],
    );
  });
  res.status(204).end();
});

forumRouter.delete("/entries/:id/star", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz gönderi kimliği.");
  const entry = await query<{ id: string }>(
    `SELECT e.id::text
       FROM forum_entries e
       JOIN forum_topics t ON t.id = e.topic_id
      WHERE e.id = $1 AND e.deleted_at IS NULL AND t.deleted_at IS NULL`,
    [id],
  );
  if (!entry.rows[0]) throw new HttpError(404, "Gönderi bulunamadı.");
  await query(
    "UPDATE forum_entry_stars SET ended_at = now() WHERE entry_id = $1 AND user_id = $2 AND ended_at IS NULL",
    [id, req.user!.id],
  );
  res.status(204).end();
});
