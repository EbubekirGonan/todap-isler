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
process.env.PORT = "4000";
process.env.SESSION_SECRET = "test-session-secret";
process.env.APP_BASE_URL = "http://localhost:5173";

const serverDir = fileURLToPath(new URL("..", import.meta.url));
const { createApp } = await import("../src/app.js");
const { pool, query } = await import("../src/db.js");
const { createSession } = await import("../src/auth/session.js");

let server: Server;
let baseUrl: string;
let creatorId: string;
let memberId: string;
let otherId: string;
let adminId: string;

before(async () => {
  execFileSync("npx", ["node-pg-migrate", "up", "-m", "migrations", "--database-url-var", "DATABASE_URL"], {
    cwd: serverDir,
    env: process.env,
    stdio: "inherit",
  });
  await query("TRUNCATE forum_entry_stars, forum_entries, forum_topics, sessions, login_tokens, users RESTART IDENTITY CASCADE");
  const users = await query<{ id: string }>(
    `INSERT INTO users (name, email, is_admin)
     VALUES ('Oluşturan', 'forum-creator@example.com', false),
            ('Üye', 'forum-member@example.com', false),
            ('Diğer üye', 'forum-other@example.com', false),
            ('Yönetici', 'forum-admin@example.com', true)
     RETURNING id`,
  );
  [creatorId, memberId, otherId, adminId] = users.rows.map((row) => row.id);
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

describe("forum", () => {
  test("üyeler boş başlık açabilir ve giriş gereklidir", async () => {
    assert.equal((await api("GET", "/api/forum/topics", null)).status, 401);
    const invalid = await api("POST", "/api/forum/topics", creatorId, { title: " " });
    assert.equal(invalid.status, 400);

    const response = await api("POST", "/api/forum/topics", creatorId, { title: "Gönüllü fikirleri" });
    assert.equal(response.status, 201);
    const { id } = await response.json() as { id: string };
    const detail = await api("GET", `/api/forum/topics/${id}`, memberId);
    assert.equal(detail.status, 200);
    assert.deepEqual((await detail.json() as { topic: { entries: unknown[] } }).topic.entries, []);
  });

  test("yıldızlar kişiye özeldir, sıralamayı etkiler ve üyeler kendi gönderilerini yıldızlayabilir", async () => {
    const created = await api("POST", "/api/forum/topics", creatorId, { title: "Yıldızlar" });
    const { id: topicId } = await created.json() as { id: string };
    const first = await api("POST", `/api/forum/topics/${topicId}/entries`, creatorId, { body: "İlk gönderi" });
    const { id: firstEntryId } = await first.json() as { id: string };
    const second = await api("POST", `/api/forum/topics/${topicId}/entries`, memberId, { body: "İkinci gönderi" });
    const { id: secondEntryId } = await second.json() as { id: string };

    assert.equal((await api("PUT", `/api/forum/entries/${firstEntryId}/star`, creatorId)).status, 204);
    assert.equal((await api("PUT", `/api/forum/entries/${firstEntryId}/star`, memberId)).status, 204);
    assert.equal((await api("PUT", `/api/forum/entries/${firstEntryId}/star`, memberId)).status, 204);
    assert.equal((await api("PUT", `/api/forum/entries/${firstEntryId}/star`, adminId)).status, 204);
    assert.equal((await api("PUT", `/api/forum/entries/${secondEntryId}/star`, memberId)).status, 204);

    const sorted = await api("GET", `/api/forum/topics/${topicId}?sort=stars`, otherId);
    const entries = (await sorted.json() as { topic: {
      entries: Array<{ id: string; starCount: number; isStarredByMe: boolean }>;
    } }).topic.entries;
    assert.deepEqual(entries.map((entry) => [entry.id, entry.starCount]), [
      [firstEntryId, 3],
      [secondEntryId, 1],
    ]);
    assert.equal(entries[0].isStarredByMe, false);

    const memberStars = await api("GET", "/api/forum/starred", memberId);
    assert.deepEqual(
      (await memberStars.json() as { entries: Array<{ id: string }> }).entries.map((entry) => entry.id).sort(),
      [firstEntryId, secondEntryId].sort(),
    );
    const otherStars = await api("GET", "/api/forum/starred", otherId);
    assert.deepEqual((await otherStars.json() as { entries: unknown[] }).entries, []);

    assert.equal((await api("DELETE", `/api/forum/entries/${secondEntryId}/star`, memberId)).status, 204);
    const afterUnstar = await api("GET", "/api/forum/starred", memberId);
    assert.deepEqual((await afterUnstar.json() as { entries: Array<{ id: string }> }).entries.map((entry) => entry.id), [firstEntryId]);
    const feed = await api("GET", "/api/feed?limit=100", memberId);
    const serializedFeed = JSON.stringify(await feed.json());
    assert.ok(serializedFeed.includes('"kind":"forum_topic"'));
    assert.ok(serializedFeed.includes('"kind":"forum_entry"'));
    assert.equal(serializedFeed.includes("İlk gönderi"), false);
    assert.equal(serializedFeed.includes("İkinci gönderi"), false);
    assert.equal(serializedFeed.includes("starred"), false);
  });

  test("gönderi ve başlık yetkileri uygulanır; kaldırma soft delete yapıp yıldızları kapatır", async () => {
    const created = await api("POST", "/api/forum/topics", creatorId, { title: "Yetki denetimi" });
    const { id: topicId } = await created.json() as { id: string };
    const entryResponse = await api("POST", `/api/forum/topics/${topicId}/entries`, memberId, { body: "Üyenin gönderisi" });
    const { id: entryId } = await entryResponse.json() as { id: string };

    assert.equal((await api("PATCH", `/api/forum/entries/${entryId}`, creatorId, { body: "Yetkisiz düzenleme" })).status, 404);
    assert.equal((await api("PATCH", `/api/forum/entries/${entryId}`, memberId, { body: "Düzenlendi" })).status, 204);
    assert.equal((await api("DELETE", `/api/forum/topics/${topicId}`, memberId)).status, 404);
    assert.equal((await api("PUT", `/api/forum/entries/${entryId}/star`, creatorId)).status, 204);
    assert.equal((await api("DELETE", `/api/forum/entries/${entryId}`, adminId)).status, 204);

    const deletedEntry = await query<{ deleted_at: Date | null; ended_at: Date | null }>(
      `SELECT e.deleted_at, s.ended_at FROM forum_entries e
       JOIN forum_entry_stars s ON s.entry_id = e.id
       WHERE e.id = $1`,
      [entryId],
    );
    assert.ok(deletedEntry.rows[0].deleted_at);
    assert.ok(deletedEntry.rows[0].ended_at);
    assert.deepEqual((await (await api("GET", `/api/forum/topics/${topicId}`, memberId)).json() as {
      topic: { entries: unknown[] };
    }).topic.entries, []);

    assert.equal((await api("DELETE", `/api/forum/topics/${topicId}`, creatorId)).status, 204);
    const deletedTopic = await query<{ deleted_at: Date | null }>(
      "SELECT deleted_at FROM forum_topics WHERE id = $1",
      [topicId],
    );
    assert.ok(deletedTopic.rows[0].deleted_at);
    const topics = await api("GET", "/api/forum/topics", memberId);
    assert.equal(topics.status, 200);
    assert.equal(((await topics.json() as {
      topics: Array<{ id: string }>;
    }).topics).some((topic) => topic.id === topicId), false);
    const feed = await api("GET", "/api/feed?limit=100", memberId);
    const entries = (await feed.json()) as {
      entries: Array<{ kind: string; entityId: string; action: string | null }>;
    };
    assert.ok(entries.entries.some((entry) =>
      entry.kind === "forum_entry" && entry.entityId === entryId && entry.action === "updated"));
    assert.ok(entries.entries.some((entry) =>
      entry.kind === "forum_entry" && entry.entityId === entryId && entry.action === "deleted"));
    assert.ok(entries.entries.some((entry) =>
      entry.kind === "forum_topic" && entry.entityId === topicId && entry.action === "deleted"));
  });
});
