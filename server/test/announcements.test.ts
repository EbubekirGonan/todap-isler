import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import type { Server } from "node:http";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl) {
  throw new Error("TEST_DATABASE_URL tanımlı değil; testler çalıştırılamaz.");
}
const dbName = new URL(testDatabaseUrl).pathname.replace(/^\//, "");
if (!dbName.endsWith("test")) {
  throw new Error(`Test veritabanı adı "test" ile bitmeli, alınan: "${dbName}".`);
}

process.env.DATABASE_URL = testDatabaseUrl;
process.env.PORT = "4001";
process.env.SESSION_SECRET = "test-session-secret";
process.env.APP_BASE_URL = "http://localhost:5173";

const serverDir = fileURLToPath(new URL("..", import.meta.url));
const { createApp } = await import("../src/app.js");
const { pool, query } = await import("../src/db.js");
const { createSession } = await import("../src/auth/session.js");

let server: Server;
let baseUrl: string;
let adminId: string;
let memberId: string;
let otherId: string;
let futureDate: string;
let pastDate: string;

before(async () => {
  execFileSync("npx", ["node-pg-migrate", "up", "-m", "migrations", "--database-url-var", "DATABASE_URL"], {
    cwd: serverDir,
    env: process.env,
    stdio: "inherit",
  });
  await query("TRUNCATE announcement_comments, announcements, sessions, login_tokens, users RESTART IDENTITY CASCADE");
  const users = await query<{ id: string }>(
    `INSERT INTO users (name, email, is_admin)
     VALUES ('Yönetici', 'announcement-admin@example.com', true),
            ('Üye', 'announcement-member@example.com', false),
            ('Diğer üye', 'announcement-other@example.com', false)
     RETURNING id`,
  );
  [adminId, memberId, otherId] = users.rows.map((row) => row.id);
  const dates = await query<{ future: string; past: string }>(
    `SELECT ((now() AT TIME ZONE 'Europe/Istanbul')::date + 5)::text AS future,
            ((now() AT TIME ZONE 'Europe/Istanbul')::date - 1)::text AS past`,
  );
  futureDate = dates.rows[0].future;
  pastDate = dates.rows[0].past;
  server = await new Promise<Server>((resolve) => {
    const listener = createApp().listen(0, () => resolve(listener));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test sunucusu adresi alınamadı.");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
});

async function api(method: string, path: string, userId: string | null, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (userId) headers.Cookie = `todap_session=${await createSession(userId)}`;
  return fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("duyurular", () => {
  test("yalnızca yöneticiler yayımlar, tüm üyeler görür ve sabitlenenler önce listelenir", async () => {
    assert.equal((await api("GET", "/api/announcements", null)).status, 401);
    assert.equal((await api("POST", "/api/announcements", memberId, {
      title: "Yetkisiz duyuru",
      body: "Üye yayımlayamaz.",
    })).status, 403);

    const first = await api("POST", "/api/announcements", adminId, {
      title: "Genel bilgilendirme",
      body: "Tüm üyeler bu duyuruyu görebilir.",
      endsOn: futureDate,
      isPinned: false,
    });
    assert.equal(first.status, 201);
    const { id: firstId } = await first.json() as { id: string };
    const pinned = await api("POST", "/api/announcements", adminId, {
      title: "Önemli duyuru",
      body: "Bu duyuru listenin başında görünür.",
      endsOn: null,
      isPinned: true,
    });
    assert.equal(pinned.status, 201);
    const { id: pinnedId } = await pinned.json() as { id: string };

    const list = await api("GET", "/api/announcements", memberId);
    const announcements = (await list.json() as { announcements: Array<{
      id: string;
      isPinned: boolean;
      isArchived: boolean;
    }> }).announcements;
    assert.equal(announcements[0].id, pinnedId);
    assert.equal(announcements[0].isPinned, true);
    assert.equal(announcements.find((item) => item.id === firstId)?.isArchived, false);
    assert.equal((await api("PATCH", `/api/announcements/${firstId}`, memberId, {
      title: "Üye düzenlemesi",
      body: "Yönetici yetkisi gerekir.",
      endsOn: futureDate,
      isPinned: false,
    })).status, 403);
    const feed = await api("GET", "/api/feed?limit=100", memberId);
    const entries = (await feed.json()) as {
      entries: Array<{ kind: string; entityId: string; action: string | null }>;
    };
    assert.ok(entries.entries.some((entry) =>
      entry.kind === "announcement" && entry.entityId === firstId && entry.action === "created"));
  });

  test("arşivdeki duyurular görünür ve yorum almaya devam eder; yöneticiler arşivden çıkarabilir", async () => {
    const created = await api("POST", "/api/announcements", adminId, {
      title: "Arşivlenebilir duyuru",
      body: "Arşivde de yorum yazılabilir.",
      endsOn: futureDate,
      isPinned: false,
    });
    const { id } = await created.json() as { id: string };
    assert.equal((await api("POST", `/api/announcements/${id}/archive`, adminId)).status, 204);
    assert.equal((await api("POST", `/api/announcements/${id}/comments`, memberId, { body: "Arşiv yorumu" })).status, 201);

    const archivedList = await api("GET", "/api/announcements/archive", otherId);
    assert.ok((await archivedList.json() as { announcements: Array<{ id: string }> }).announcements.some((item) => item.id === id));
    const detail = await api("GET", `/api/announcements/${id}`, otherId);
    const announcement = (await detail.json() as { announcement: {
      isArchived: boolean;
      comments: Array<{ body: string }>;
    } }).announcement;
    assert.equal(announcement.isArchived, true);
    assert.deepEqual(announcement.comments.map((comment) => comment.body), ["Arşiv yorumu"]);

    assert.equal((await api("DELETE", `/api/announcements/${id}/archive`, adminId)).status, 204);
    const activeList = await api("GET", "/api/announcements", otherId);
    assert.ok((await activeList.json() as { announcements: Array<{ id: string }> }).announcements.some((item) => item.id === id));
    const feed = await api("GET", "/api/feed?limit=100", otherId);
    const serializedFeed = JSON.stringify(await feed.json());
    assert.ok(serializedFeed.includes('"kind":"announcement_comment"'));
    assert.equal(serializedFeed.includes("Arşiv yorumu"), false);
    assert.ok(serializedFeed.includes('"action":"archived"'));
    assert.ok(serializedFeed.includes('"action":"unarchived"'));
  });

  test("bitiş tarihi duyuruyu otomatik arşivler ve yorumlar soft delete edilir", async () => {
    const created = await api("POST", "/api/announcements", adminId, {
      title: "Süresi geçen duyuru",
      body: "Bitiş tarihi geçmiş.",
      endsOn: pastDate,
      isPinned: false,
    });
    const { id } = await created.json() as { id: string };
    const active = await api("GET", "/api/announcements", memberId);
    assert.equal((await active.json() as { announcements: Array<{ id: string }> }).announcements.some((item) => item.id === id), false);
    const archived = await api("GET", "/api/announcements/archive", memberId);
    assert.ok((await archived.json() as { announcements: Array<{ id: string; isExpired: boolean }> })
      .announcements.some((item) => item.id === id && item.isExpired));

    const comment = await api("POST", `/api/announcements/${id}/comments`, memberId, { body: "Geçmişe dönük yorum" });
    const { id: commentId } = await comment.json() as { id: string };
    assert.equal((await api("PATCH", `/api/announcements/comments/${commentId}`, otherId, {
      body: "Yetkisiz düzenleme",
    })).status, 404);
    assert.equal((await api("DELETE", `/api/announcements/comments/${commentId}`, adminId)).status, 204);
    const savedComment = await query<{ deleted_at: Date | null }>(
      "SELECT deleted_at FROM announcement_comments WHERE id = $1",
      [commentId],
    );
    assert.ok(savedComment.rows[0].deleted_at);

    assert.equal((await api("DELETE", `/api/announcements/${id}`, adminId)).status, 204);
    assert.equal((await api("GET", `/api/announcements/${id}`, memberId)).status, 404);
    const savedAnnouncement = await query<{ deleted_at: Date | null }>(
      "SELECT deleted_at FROM announcements WHERE id = $1",
      [id],
    );
    assert.ok(savedAnnouncement.rows[0].deleted_at);
  });
});
