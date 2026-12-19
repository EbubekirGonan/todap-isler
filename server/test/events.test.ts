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
process.env.PORT = "3998";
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
  await query("TRUNCATE events, sessions, login_tokens, users RESTART IDENTITY CASCADE");
  const users = await query<{ id: string }>(
    `INSERT INTO users (name, email, is_admin, city)
     VALUES ('Oluşturan', 'event-creator@example.com', false, 'Ankara'),
            ('Üye', 'event-member@example.com', false, 'İstanbul'),
            ('Diğer üye', 'event-other@example.com', false, 'Ankara'),
            ('Yönetici', 'event-admin@example.com', true, 'Ankara')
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

describe("takvim etkinlikleri", () => {
  test("üyeler haftalık etkinlik ekleyip görebilir; eksik bitiş saati iki saat ekler", async () => {
    const payload = {
      title: "Haftalık toplantı",
      description: "Ortak çalışma",
      date: "2099-01-05",
      startTime: "09:30",
      endTime: null,
      allDay: false,
      repeatWeekly: true,
      city: "Ankara",
      location: "Dernek ofisi",
    };
    const created = await api("POST", "/api/events", memberId, payload);
    assert.equal(created.status, 201);
    const { id } = (await created.json()) as { id: string };

    const listed = await api("GET", "/api/events?from=2099-01-05&to=2099-02-02", creatorId);
    assert.equal(listed.status, 200);
    const events = (await listed.json() as { events: Array<{
      id: string;
      title: string;
      startAt: string;
      endAt: string;
      seriesStartAt: string;
      repeatWeekly: boolean;
      city: string;
      location: string;
      isMine: boolean;
    }> }).events;
    assert.equal(events.length, 4);
    assert.ok(events.every((event) => event.id === id));
    assert.ok(events.every((event) => event.title === payload.title && event.repeatWeekly));
    assert.ok(events.every((event) => event.city === "Ankara" && event.location === payload.location));
    assert.ok(events.every((event) => new Date(event.endAt).getTime() - new Date(event.startAt).getTime() === 7_200_000));
    assert.equal(events[0].isMine, false);
    assert.equal(events[0].seriesStartAt, events[0].startAt);

    const denied = await api("PATCH", `/api/events/${id}`, otherId, payload);
    assert.equal(denied.status, 404);
    const edited = await api("PATCH", `/api/events/${id}`, memberId, { ...payload, title: "Güncel toplantı" });
    assert.equal(edited.status, 204);
    const updatedList = await api("GET", "/api/events?from=2099-01-05&to=2099-02-02", creatorId);
    const updatedEvents = (await updatedList.json() as { events: Array<{ title: string }> }).events;
    assert.ok(updatedEvents.every((event) => event.title === "Güncel toplantı"));

    assert.equal((await api("DELETE", `/api/events/${id}`, otherId)).status, 404);
    assert.equal((await api("PATCH", `/api/events/${id}`, adminId, { ...payload, title: "Yönetici düzenlemesi" })).status, 204);
    assert.equal((await api("DELETE", `/api/events/${id}`, memberId)).status, 204);
    const afterDelete = await api("GET", "/api/events?from=2099-01-05&to=2099-02-02", creatorId);
    assert.deepEqual((await afterDelete.json() as { events: unknown[] }).events, []);
    const row = await query<{ deleted_at: Date | null }>("SELECT deleted_at FROM events WHERE id = $1", [id]);
    assert.ok(row.rows[0].deleted_at);
    const feed = await api("GET", "/api/feed?limit=100", creatorId);
    const entries = (await feed.json()) as {
      entries: Array<{ kind: string; entityId: string; action: string | null; entityName: string }>;
    };
    const eventEntries = entries.entries.filter((entry) => entry.kind === "event" && entry.entityId === id);
    assert.deepEqual(eventEntries.map((entry) => entry.action).sort(), ["created", "deleted", "updated", "updated"]);
    assert.ok(eventEntries.every((entry) => entry.entityName !== "Ortak çalışma"));
  });

  test("tüm gün etkinliği desteklenir ve şehir yalnızca etkin kullanıcıların şehirlerinden seçilir", async () => {
    await query("UPDATE users SET active = false WHERE id = $1", [memberId]);
    const cities = await api("GET", "/api/events/cities", creatorId);
    assert.deepEqual((await cities.json() as { cities: string[] }).cities, ["Ankara"]);

    const invalidCity = await api("POST", "/api/events", creatorId, {
      title: "Geçersiz şehir",
      date: "2099-03-01",
      allDay: true,
      repeatWeekly: false,
      city: "İstanbul",
    });
    assert.equal(invalidCity.status, 400);

    const created = await api("POST", "/api/events", creatorId, {
      title: "Gün boyu buluşma",
      date: "2099-03-01",
      allDay: true,
      repeatWeekly: false,
      city: "Ankara",
    });
    assert.equal(created.status, 201);
    const { id } = (await created.json()) as { id: string };
    const listed = await api("GET", "/api/events?from=2099-03-01&to=2099-03-02", memberId);
    assert.equal(listed.status, 401);
    const visible = await api("GET", "/api/events?from=2099-03-01&to=2099-03-02", creatorId);
    const event = (await visible.json() as { events: Array<{ id: string; allDay: boolean }> }).events[0];
    assert.equal(event.id, id);
    assert.equal(event.allDay, true);
  });

  test("giriş ve etkinlik alanları doğrulanır", async () => {
    assert.equal((await api("GET", "/api/events?from=2099-01-01&to=2099-01-02", null)).status, 401);
    const invalid = await api("POST", "/api/events", creatorId, {
      title: "Geçersiz saat",
      date: "2099-01-05",
      startTime: "10:00",
      endTime: "10:00",
      allDay: false,
      repeatWeekly: false,
    });
    assert.equal(invalid.status, 400);
  });
});
