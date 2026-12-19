import { Router } from "express";
import { requireAuth } from "../auth/session.js";
import { query, withTransaction } from "../db.js";
import { HttpError } from "../http-error.js";
import { recordActivity } from "../activity/service.js";
import {
  canDeleteAnnouncementComment,
  canEditAnnouncementComment,
  requireAdmin,
} from "../policy/visibility.js";
import { asObject, parseId, parseOptionalDate, parseRequiredText } from "../validation.js";

export const announcementsRouter = Router();

announcementsRouter.use(requireAuth);

type AnnouncementInput = {
  title: string;
  body: string;
  endsOn: string | null;
  isPinned: boolean;
};

type AnnouncementRow = {
  id: string;
  title: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
  endsOn: string | null;
  isPinned: boolean;
  archivedAt: Date | null;
  createdBy: string;
  isExpired: boolean;
  commentCount: number;
};

function parseAnnouncementInput(value: unknown): AnnouncementInput {
  const body = asObject(value);
  if (Object.keys(body).some((key) => !["title", "body", "endsOn", "isPinned"].includes(key))) {
    throw new HttpError(400, "Duyuruda desteklenmeyen bir alan var.");
  }
  if (body.isPinned !== undefined && typeof body.isPinned !== "boolean") {
    throw new HttpError(400, "Sabitleme durumu geçersiz.");
  }
  return {
    title: parseRequiredText(body.title, "Duyuru başlığı", 200),
    body: parseRequiredText(body.body, "Duyuru metni", 10000),
    endsOn: parseOptionalDate(body.endsOn, "Yayın bitiş tarihi"),
    isPinned: body.isPinned === true,
  };
}

function parseCommentBody(value: unknown): string {
  const body = asObject(value);
  if (Object.keys(body).some((key) => key !== "body")) {
    throw new HttpError(400, "Yorumda desteklenmeyen bir alan var.");
  }
  return parseRequiredText(body.body, "Yorum", 2000);
}

const LIST_FIELDS = `
  a.id::text AS id, a.title, a.body, a.created_at AS "createdAt",
  a.updated_at AS "updatedAt", a.ends_on AS "endsOn",
  a.is_pinned AS "isPinned", a.archived_at AS "archivedAt",
  u.name AS "createdBy",
  (a.ends_on IS NOT NULL AND a.ends_on < (now() AT TIME ZONE 'Europe/Istanbul')::date) AS "isExpired",
  count(c.id)::integer AS "commentCount"`;

const LIST_JOINS = `
  JOIN users u ON u.id = a.created_by
  LEFT JOIN announcement_comments c
    ON c.announcement_id = a.id AND c.deleted_at IS NULL`;

function mapAnnouncementList(rows: AnnouncementRow[]) {
  return rows.map((row) => ({
    ...row,
    isArchived: row.archivedAt !== null || row.isExpired === true,
  }));
}

announcementsRouter.get("/", async (_req, res) => {
  const result = await query<AnnouncementRow>(
    `SELECT ${LIST_FIELDS}
       FROM announcements a
       ${LIST_JOINS}
      WHERE a.deleted_at IS NULL
        AND a.archived_at IS NULL
        AND (a.ends_on IS NULL OR a.ends_on >= (now() AT TIME ZONE 'Europe/Istanbul')::date)
      GROUP BY a.id, u.name
      ORDER BY a.is_pinned DESC, a.created_at DESC, a.id DESC`,
  );
  res.json({ announcements: mapAnnouncementList(result.rows) });
});

announcementsRouter.get("/archive", async (_req, res) => {
  const result = await query<AnnouncementRow>(
    `SELECT ${LIST_FIELDS}
       FROM announcements a
       ${LIST_JOINS}
      WHERE a.deleted_at IS NULL
        AND (a.archived_at IS NOT NULL
          OR a.ends_on < (now() AT TIME ZONE 'Europe/Istanbul')::date)
      GROUP BY a.id, u.name
      ORDER BY a.updated_at DESC, a.id DESC`,
  );
  res.json({ announcements: mapAnnouncementList(result.rows) });
});

announcementsRouter.post("/", requireAdmin, async (req, res) => {
  const input = parseAnnouncementInput(req.body);
  const id = await withTransaction(async (client) => {
    const result = await client.query<{ id: string }>(
      `INSERT INTO announcements (title, body, created_by, ends_on, is_pinned)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id::text`,
      [input.title, input.body, req.user!.id, input.endsOn, input.isPinned],
    );
    const announcementId = result.rows[0].id;
    await recordActivity(client, {
      userId: req.user!.id,
      action: "created",
      entityType: "announcement",
      entityId: announcementId,
      entityName: input.title,
    });
    return announcementId;
  });
  res.status(201).json({ id });
});

announcementsRouter.get("/:id", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz duyuru kimliği.");
  const result = await query<AnnouncementRow>(
    `SELECT ${LIST_FIELDS}
       FROM announcements a
       ${LIST_JOINS}
      WHERE a.id = $1 AND a.deleted_at IS NULL
      GROUP BY a.id, u.name`,
    [id],
  );
  const announcement = result.rows[0];
  if (!announcement) throw new HttpError(404, "Duyuru bulunamadı.");

  const comments = await query<{
    id: string;
    body: string;
    author_name: string;
    user_id: string;
    created_at: Date;
    updated_at: Date;
  }>(
    `SELECT c.id::text AS id, c.body, c.user_id::text AS user_id,
            u.name AS author_name, c.created_at, c.updated_at
       FROM announcement_comments c
       JOIN users u ON u.id = c.user_id
      WHERE c.announcement_id = $1 AND c.deleted_at IS NULL
      ORDER BY c.created_at, c.id`,
    [id],
  );
  res.json({
    announcement: {
      ...announcement,
      isArchived: announcement.archivedAt !== null || announcement.isExpired === true,
      canComment: true,
      comments: comments.rows.map((comment) => ({
        id: comment.id,
        body: comment.body,
        authorName: comment.author_name,
        createdAt: comment.created_at,
        updatedAt: comment.updated_at,
        canEdit: canEditAnnouncementComment(req.user!, comment.user_id),
        canDelete: canDeleteAnnouncementComment(req.user!, comment.user_id),
      })),
    },
  });
});

announcementsRouter.patch("/:id", requireAdmin, async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz duyuru kimliği.");
  const input = parseAnnouncementInput(req.body);
  await withTransaction(async (client) => {
    const current = await client.query(
      "SELECT id FROM announcements WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [id],
    );
    if (!current.rowCount) throw new HttpError(404, "Duyuru bulunamadı.");
    await client.query(
      `UPDATE announcements
          SET title = $2, body = $3, ends_on = $4, is_pinned = $5, updated_at = now()
        WHERE id = $1 AND deleted_at IS NULL`,
      [id, input.title, input.body, input.endsOn, input.isPinned],
    );
    await recordActivity(client, {
      userId: req.user!.id,
      action: "updated",
      entityType: "announcement",
      entityId: id,
      entityName: input.title,
    });
  });
  res.status(204).end();
});

announcementsRouter.post("/:id/archive", requireAdmin, async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz duyuru kimliği.");
  await withTransaction(async (client) => {
    const current = await client.query<{ title: string; archived_at: Date | null }>(
      "SELECT title, archived_at FROM announcements WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [id],
    );
    const announcement = current.rows[0];
    if (!announcement) throw new HttpError(404, "Duyuru bulunamadı.");
    await client.query(
      `UPDATE announcements SET archived_at = COALESCE(archived_at, now()), updated_at = now()
        WHERE id = $1 AND deleted_at IS NULL`,
      [id],
    );
    if (!announcement.archived_at) {
      await recordActivity(client, {
        userId: req.user!.id,
        action: "archived",
        entityType: "announcement",
        entityId: id,
        entityName: announcement.title,
      });
    }
  });
  res.status(204).end();
});

announcementsRouter.delete("/:id/archive", requireAdmin, async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz duyuru kimliği.");
  await withTransaction(async (client) => {
    const current = await client.query<{ title: string; archived_at: Date | null }>(
      "SELECT title, archived_at FROM announcements WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [id],
    );
    const announcement = current.rows[0];
    if (!announcement) throw new HttpError(404, "Duyuru bulunamadı.");
    await client.query(
      "UPDATE announcements SET archived_at = NULL, updated_at = now() WHERE id = $1 AND deleted_at IS NULL",
      [id],
    );
    if (announcement.archived_at) {
      await recordActivity(client, {
        userId: req.user!.id,
        action: "unarchived",
        entityType: "announcement",
        entityId: id,
        entityName: announcement.title,
      });
    }
  });
  res.status(204).end();
});

announcementsRouter.delete("/:id", requireAdmin, async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz duyuru kimliği.");
  await withTransaction(async (client) => {
    const current = await client.query<{ title: string }>(
      "SELECT title FROM announcements WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [id],
    );
    const announcement = current.rows[0];
    if (!announcement) throw new HttpError(404, "Duyuru bulunamadı.");
    await client.query(
      "UPDATE announcements SET deleted_at = now(), updated_at = now() WHERE id = $1 AND deleted_at IS NULL",
      [id],
    );
    await recordActivity(client, {
      userId: req.user!.id,
      action: "deleted",
      entityType: "announcement",
      entityId: id,
      entityName: announcement.title,
    });
  });
  res.status(204).end();
});

announcementsRouter.post("/:id/comments", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz duyuru kimliği.");
  const body = parseCommentBody(req.body);
  const commentId = await withTransaction(async (client) => {
    const announcement = await client.query<{ title: string }>(
      "SELECT title FROM announcements WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [id],
    );
    if (!announcement.rows[0]) throw new HttpError(404, "Duyuru bulunamadı.");
    const result = await client.query<{ id: string }>(
      `INSERT INTO announcement_comments (announcement_id, user_id, body)
       VALUES ($1, $2, $3)
       RETURNING id::text`,
      [id, req.user!.id, body],
    );
    const createdId = result.rows[0].id;
    await recordActivity(client, {
      userId: req.user!.id,
      action: "created",
      entityType: "announcement_comment",
      entityId: createdId,
      entityName: announcement.rows[0].title,
    });
    return createdId;
  });
  res.status(201).json({ id: commentId });
});

announcementsRouter.patch("/comments/:id", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz yorum kimliği.");
  const body = parseCommentBody(req.body);
  await withTransaction(async (client) => {
    const comment = await client.query<{ user_id: string; title: string }>(
      `SELECT c.user_id::text, a.title
         FROM announcement_comments c
         JOIN announcements a ON a.id = c.announcement_id
        WHERE c.id = $1 AND c.deleted_at IS NULL AND a.deleted_at IS NULL
        FOR UPDATE OF c, a`,
      [id],
    );
    const authorId = comment.rows[0]?.user_id;
    if (!authorId || !canEditAnnouncementComment(req.user!, authorId)) {
      throw new HttpError(404, "Yorum bulunamadı.");
    }
    await client.query(
      "UPDATE announcement_comments SET body = $2, updated_at = now() WHERE id = $1 AND deleted_at IS NULL",
      [id, body],
    );
    await recordActivity(client, {
      userId: req.user!.id,
      action: "updated",
      entityType: "announcement_comment",
      entityId: id,
      entityName: comment.rows[0].title,
    });
  });
  res.status(204).end();
});

announcementsRouter.delete("/comments/:id", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz yorum kimliği.");
  await withTransaction(async (client) => {
    const comment = await client.query<{ user_id: string; title: string }>(
      `SELECT c.user_id::text, a.title
         FROM announcement_comments c
         JOIN announcements a ON a.id = c.announcement_id
        WHERE c.id = $1 AND c.deleted_at IS NULL AND a.deleted_at IS NULL
        FOR UPDATE OF c, a`,
      [id],
    );
    const authorId = comment.rows[0]?.user_id;
    if (!authorId || !canDeleteAnnouncementComment(req.user!, authorId)) {
      throw new HttpError(404, "Yorum bulunamadı.");
    }
    await client.query(
      "UPDATE announcement_comments SET deleted_at = now(), updated_at = now() WHERE id = $1 AND deleted_at IS NULL",
      [id],
    );
    await recordActivity(client, {
      userId: req.user!.id,
      action: "deleted",
      entityType: "announcement_comment",
      entityId: id,
      entityName: comment.rows[0].title,
    });
  });
  res.status(204).end();
});
