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
process.env.PORT = "3997";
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

before(async () => {
  execFileSync("npx", ["node-pg-migrate", "up", "-m", "migrations", "--database-url-var", "DATABASE_URL"], {
    cwd: serverDir,
    env: process.env,
    stdio: "inherit",
  });
  await query("TRUNCATE users RESTART IDENTITY CASCADE");
  const users = await query<{ id: string }>(
    "INSERT INTO users (name, email, is_admin) VALUES ($1, $2, true), ($3, $4, false) RETURNING id",
    ["Yönetici", "admin-test@example.com", "Üye", "member-test@example.com"],
  );
  [adminId, memberId] = users.rows.map((row) => row.id);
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

async function postUser(userId: string | null, body: unknown): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (userId) headers.Cookie = `todap_session=${await createSession(userId)}`;
  return fetch(`${baseUrl}/api/users`, { method: "POST", headers, body: JSON.stringify(body) });
}

describe("yönetici kişi ekleme", () => {
  test("oturumsuz ve yönetici olmayan kullanıcılar kişi ekleyemez", async () => {
    const input = { name: "Kişi", email: "blocked@example.com", isAdmin: true };
    assert.equal((await postUser(null, input)).status, 401);
    assert.equal((await postUser(memberId, input)).status, 403);
    const result = await query("SELECT 1 FROM users WHERE email = $1", [input.email]);
    assert.equal(result.rowCount, 0);
  });

  test("yönetici normal kullanıcı veya başka bir yönetici ekleyebilir", async () => {
    const normal = await postUser(adminId, { name: "  Yeni Kişi  ", email: "  NEW@example.com  ", phone: "  +90 123  " });
    assert.equal(normal.status, 201);
    const { id } = (await normal.json()) as { id: string };
    const result = await query("SELECT name, email, phone, active, is_admin FROM users WHERE id = $1", [id]);
    assert.deepEqual(result.rows[0], {
      name: "Yeni Kişi", email: "new@example.com", phone: "+90 123", active: true, is_admin: false,
    });

    const admin = await postUser(adminId, { name: "Yeni yönetici", email: "new-admin@example.com", phone: "", isAdmin: true });
    assert.equal(admin.status, 201);
    const adminRecord = await query("SELECT phone, is_admin FROM users WHERE email = $1", ["new-admin@example.com"]);
    assert.deepEqual(adminRecord.rows[0], { phone: null, is_admin: true });

    const headers = { Cookie: `todap_session=${await createSession(memberId)}` };
    const listing = await fetch(`${baseUrl}/api/users`, { headers });
    assert.equal(listing.status, 200);
    const body = (await listing.json()) as { users: Array<Record<string, unknown>> };
    const added = body.users.find((user) => user.id === id);
    assert.deepEqual(added, { id, name: "Yeni Kişi" });
  });

  test("geçersiz alanlar reddedilir", async () => {
    const cases = [
      { name: "  ", email: "valid@example.com" },
      { name: "a".repeat(101), email: "valid@example.com" },
      { name: "Kişi", email: "invalid" },
      { name: "Kişi", email: "a".repeat(250) + "@example.com" },
      { name: "Kişi", email: "valid@example.com", phone: "a".repeat(51) },
      { name: "Kişi", email: "valid@example.com", isAdmin: "true" },
    ];
    for (const input of cases) assert.equal((await postUser(adminId, input)).status, 400);
  });

  test("aynı e-posta büyük/küçük harften ve kayıt durumundan bağımsız olarak reddedilir", async () => {
    await query("UPDATE users SET active = false WHERE email = $1", ["new@example.com"]);
    const response = await postUser(adminId, { name: "Başka kişi", email: " NEW@EXAMPLE.COM ", isAdmin: true });
    assert.equal(response.status, 409);
    const result = await query("SELECT name, active, is_admin FROM users WHERE email = $1", ["new@example.com"]);
    assert.deepEqual(result.rows[0], { name: "Yeni Kişi", active: false, is_admin: false });
  });

  test("eşzamanlı aynı e-posta isteklerinden yalnızca biri başarılı olur", async () => {
    const input = { name: "Eşzamanlı", email: "race@example.com" };
    const responses = await Promise.all([postUser(adminId, input), postUser(adminId, input)]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
  });
});

async function memberRequest(userId: string | null, method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (userId) headers.Cookie = `todap_session=${await createSession(userId)}`;
  return fetch(`${baseUrl}/api/users/members${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("üye tam liste", () => {
  test("liste ve detay yalnızca yöneticiye açıktır", async () => {
    assert.equal((await memberRequest(null, "GET", "")).status, 401);
    assert.equal((await memberRequest(memberId, "GET", "")).status, 403);
    assert.equal((await memberRequest(memberId, "GET", `/${memberId}`)).status, 403);
    assert.equal((await memberRequest(memberId, "PATCH", `/${memberId}`, {})).status, 403);
  });

  describe("üye şehirleri", () => {
    test("giriş yapan herkes yalnızca üyelerde bulunan farklı şehirleri güncel olarak görür", async () => {
      await query("UPDATE users SET city = NULL");
      const url = `${baseUrl}/api/users/cities`;
      assert.equal((await fetch(url)).status, 401);
      const headers = { Cookie: `todap_session=${await createSession(memberId)}` };
      const empty = await fetch(url, { headers });
      assert.equal(empty.status, 200);
      assert.deepEqual(await empty.json(), { cities: [] });

      await query("UPDATE users SET city = $1 WHERE id IN ($2, $3)", ["İstanbul", adminId, memberId]);
      await query("UPDATE users SET city = $1 WHERE email = $2", ["Ankara", "new@example.com"]);
      assert.deepEqual(await (await fetch(url, { headers })).json(), { cities: ["Ankara", "İstanbul"] });

      await query("UPDATE users SET city = NULL WHERE id = $1", [adminId]);
      await query("UPDATE users SET city = $1 WHERE id = $2", ["İzmir", memberId]);
      assert.deepEqual(await (await fetch(url, { headers })).json(), { cities: ["Ankara", "İzmir"] });
    });
  });

  describe("kişisel profil", () => {
    let profileId: string;
    let otherId: string;

    before(async () => {
      const result = await query<{ id: string }>(
        "INSERT INTO users (name, email, phone, city) VALUES ($1, $2, $3, $4), ($5, $6, $7, $8) RETURNING id",
        ["Profil üyesi", "profile@example.com", "123", "Ankara", "Başka üye", "other@example.com", null, null],
      );
      [profileId, otherId] = result.rows.map((row) => row.id);
    });

    async function profileRequest(userId: string | null, method: string, body?: unknown): Promise<Response> {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (userId) headers.Cookie = `todap_session=${await createSession(userId)}`;
      return fetch(`${baseUrl}/api/users/me`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      });
    }

    test("giriş yapan üye kendi profilini görür ve kişisel bilgilerini günceller", async () => {
      assert.equal((await profileRequest(null, "GET")).status, 401);
      assert.equal((await profileRequest(null, "PATCH", {})).status, 401);
      const before = await profileRequest(profileId, "GET");
      assert.deepEqual(await before.json(), {
        profile: { name: "Profil üyesi", email: "profile@example.com", phone: "123", city: "Ankara" },
      });
      const saved = await profileRequest(profileId, "PATCH", { name: "  Yeni ad  ", phone: "  ", city: "Artvin" });
      assert.equal(saved.status, 200);
      const expected = {
        profile: { name: "Yeni ad", email: "profile@example.com", phone: null, city: "Artvin" },
      };
      assert.deepEqual(await saved.json(), expected);
      assert.deepEqual(await (await profileRequest(profileId, "GET")).json(), expected);
      const other = await query("SELECT name, email, phone, city, is_admin, active FROM users WHERE id = $1", [otherId]);
      assert.deepEqual(other.rows[0], { name: "Başka üye", email: "other@example.com", phone: null, city: null, is_admin: false, active: true });
    });

    test("geçersiz bilgiler, e-posta ve yetki değişiklikleri reddedilir", async () => {
      const valid = { name: "Yeni ad", phone: "555", city: "İzmir" };
      for (const body of [
        { ...valid, name: " " },
        { ...valid, phone: "1".repeat(51) },
        { ...valid, city: "Atlantis" },
        { ...valid, email: "other@example.com" },
        { ...valid, isAdmin: true },
        { ...valid, active: false },
        { ...valid, id: otherId },
      ]) {
        assert.equal((await profileRequest(profileId, "PATCH", body)).status, 400);
      }
      const result = await query("SELECT name, email, phone, city, is_admin, active FROM users WHERE id = $1", [profileId]);
      assert.deepEqual(result.rows[0], { name: "Yeni ad", email: "profile@example.com", phone: null, city: "Artvin", is_admin: false, active: true });
    });
  });

  test("liste şehir ve aktif ekipleri içerir, detay biten üyelikleri de gösterir", async () => {
    const team = await query<{ id: string }>("INSERT INTO teams (name, type) VALUES ('Ekip A', 'ongoing') RETURNING id");
    const ended = await query<{ id: string }>("INSERT INTO teams (name, type) VALUES ('Ekip B', 'ongoing') RETURNING id");
    await query("INSERT INTO team_members (team_id, user_id) VALUES ($1, $2)", [team.rows[0].id, memberId]);
    await query("INSERT INTO team_members (team_id, user_id, ended_at) VALUES ($1, $2, now())", [ended.rows[0].id, memberId]);
    await query("UPDATE users SET city = 'Ankara' WHERE id = $1", [memberId]);

    const list = (await (await memberRequest(adminId, "GET", "")).json()) as { members: Array<Record<string, unknown>> };
    const row = list.members.find((member) => member.id === memberId);
    assert.equal(row?.city, "Ankara");
    assert.deepEqual(row?.teams, [{ id: team.rows[0].id, name: "Ekip A" }]);

    const detail = (await (await memberRequest(adminId, "GET", `/${memberId}`)).json()) as {
      member: { teams: Array<{ name: string; endedAt: string | null }> };
    };
    assert.deepEqual(detail.member.teams.map((t) => [t.name, t.endedAt === null]), [["Ekip A", true], ["Ekip B", false]]);
  });

  test("yönetici bilgileri günceller; geçersiz il, çakışan e-posta ve kendini pasife alma reddedilir", async () => {
    const input = { name: "Üye Yeni", email: "UYE-YENI@example.com", phone: "", city: "İzmir", isAdmin: false, active: true };
    assert.equal((await memberRequest(adminId, "PATCH", `/${memberId}`, input)).status, 204);
    const saved = await query("SELECT name, email, phone, city FROM users WHERE id = $1", [memberId]);
    assert.deepEqual(saved.rows[0], { name: "Üye Yeni", email: "uye-yeni@example.com", phone: null, city: "İzmir" });

    assert.equal((await memberRequest(adminId, "PATCH", `/${memberId}`, { ...input, city: "Atlantis" })).status, 400);
    assert.equal((await memberRequest(adminId, "PATCH", `/${memberId}`, { ...input, email: "admin-test@example.com" })).status, 409);
    assert.equal((await memberRequest(adminId, "PATCH", `/${adminId}`, { ...input, email: "admin-test@example.com", isAdmin: false })).status, 400);
    assert.equal((await memberRequest(adminId, "PATCH", `/${adminId}`, { ...input, email: "admin-test@example.com", isAdmin: true, active: false })).status, 400);
    assert.equal((await memberRequest(adminId, "PATCH", "/999999", input)).status, 404);
  });
});
