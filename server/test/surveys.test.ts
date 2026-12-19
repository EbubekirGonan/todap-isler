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
process.env.PORT = "3999";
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

before(async () => {
  execFileSync("npx", ["node-pg-migrate", "up", "-m", "migrations", "--database-url-var", "DATABASE_URL"], {
    cwd: serverDir,
    env: process.env,
    stdio: "inherit",
  });
  await query("TRUNCATE surveys, sessions, login_tokens, users RESTART IDENTITY CASCADE");
  const users = await query<{ id: string }>(
    `INSERT INTO users (name, email, is_admin)
     VALUES ('Oluşturan', 'survey-creator@example.com', false),
            ('Üye', 'survey-member@example.com', false),
            ('Diğer üye', 'survey-other@example.com', false)
     RETURNING id`,
  );
  [creatorId, memberId, otherId] = users.rows.map((row) => row.id);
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

describe("anketler", () => {
  test("isimli bireysel yanıtları yalnızca oluşturan ve yöneticiler görebilir", async () => {
    const created = await api("POST", "/api/surveys", creatorId, {
      title: "İsimli anket",
      isAnonymous: false,
      questions: [{ prompt: "Öneriniz?", type: "short_text", options: [] }],
    });
    assert.equal(created.status, 201);
    const { id } = await created.json() as { id: string };
    const detail = (await (await api("GET", `/api/surveys/${id}`, memberId)).json() as {
      survey: { questions: Array<{ id: string }> };
    }).survey;
    assert.equal((await api("POST", `/api/surveys/${id}/responses`, memberId, {
      answers: [{ questionId: detail.questions[0].id, selectedOptionIds: [], textValue: "Önerim", ratingValue: null }],
    })).status, 204);

    const managerResults = await api("GET", `/api/surveys/${id}/results`, creatorId);
    const managerPayload = (await managerResults.json() as { results: {
      individualResponses: Array<{ respondentName: string | null }>;
    } }).results;
    assert.equal(managerPayload.individualResponses[0].respondentName, "Üye");
    assert.equal((await api("GET", `/api/surveys/${id}/results`, otherId)).status, 403);

    assert.equal((await api("POST", `/api/surveys/${id}/close`, creatorId)).status, 204);
    const publicResults = await api("GET", `/api/surveys/${id}/results`, otherId);
    const publicPayload = (await publicResults.json() as { results: {
      questions: Array<{ textResponses: string[] }>;
      individualResponses: unknown[];
    } }).results;
    assert.deepEqual(publicPayload.individualResponses, []);
    assert.deepEqual(publicPayload.questions[0].textResponses, []);
    const feed = await api("GET", "/api/feed?limit=100", memberId);
    const entries = (await feed.json()) as {
      entries: Array<{ kind: string; entityId: string; action: string | null }>;
    };
    const surveyEntries = entries.entries.filter((entry) => entry.kind === "survey" && entry.entityId === id);
    assert.deepEqual(surveyEntries.map((entry) => entry.action).sort(), ["closed", "created"]);
  });

  test("üyeler yanıtı güncelleyebilir; anonim bireysel yanıtlarda kimlik paylaşılmaz", async () => {
    const created = await api("POST", "/api/surveys", creatorId, {
      title: "Gönüllü buluşması",
      description: "Tarih ve öneriler",
      isAnonymous: true,
      closesAt: null,
      questions: [
        { prompt: "Hangi gün?", type: "single_choice", options: ["Cumartesi", "Pazar"] },
        { prompt: "Öneriniz?", type: "short_text", options: [] },
        { prompt: "Katılım olasılığı", type: "rating", options: [] },
      ],
    });
    assert.equal(created.status, 201);
    const { id } = await created.json() as { id: string };

    const hiddenResults = await api("GET", `/api/surveys/${id}/results`, otherId);
    assert.equal(hiddenResults.status, 403);

    const detailResponse = await api("GET", `/api/surveys/${id}`, memberId);
    assert.equal(detailResponse.status, 200);
    const detail = (await detailResponse.json() as { survey: {
      questions: Array<{ id: string; options: Array<{ id: string }> }>;
      canViewResults: boolean;
    } }).survey;
    assert.equal(detail.canViewResults, false);

    const [choice, text, rating] = detail.questions;
    const submit = (optionId: string, textValue: string, ratingValue: number) => api(
      "POST",
      `/api/surveys/${id}/responses`,
      memberId,
      {
        answers: [
          { questionId: choice.id, selectedOptionIds: [optionId], textValue: null, ratingValue: null },
          { questionId: text.id, selectedOptionIds: [], textValue, ratingValue: null },
          { questionId: rating.id, selectedOptionIds: [], textValue: null, ratingValue },
        ],
      },
    );

    assert.equal((await submit(choice.options[0].id, "İlk öneri", 3)).status, 204);
    const ownDetail = await api("GET", `/api/surveys/${id}`, memberId);
    assert.equal((await ownDetail.json() as { survey: { canViewResults: boolean } }).survey.canViewResults, true);
    const ownResults = await api("GET", `/api/surveys/${id}/results`, memberId);
    const ownResultPayload = (await ownResults.json() as { results: {
      questions: Array<{ textResponses: string[] }>;
      individualResponses: unknown[];
    } }).results;
    assert.deepEqual(ownResultPayload.questions[1].textResponses, []);
    assert.deepEqual(ownResultPayload.individualResponses, []);

    const managerResultsResponse = await api("GET", `/api/surveys/${id}/results`, creatorId);
    assert.equal(managerResultsResponse.status, 200);
    const managerResults = (await managerResultsResponse.json() as { results: {
      responseCount: number;
      questions: Array<{ textResponses: string[] }>;
      individualResponses: Array<{ respondentName: string | null; answers: Array<{ textValue: string | null }> }>;
    } }).results;
    assert.equal(managerResults.responseCount, 1);
    assert.equal(managerResults.questions[1].textResponses[0], "İlk öneri");
    assert.equal(managerResults.individualResponses[0].respondentName, null);
    assert.equal(managerResults.individualResponses[0].answers[1].textValue, "İlk öneri");
    assert.equal("userId" in managerResults.individualResponses[0], false);
    const feed = await api("GET", "/api/feed?limit=100", memberId);
    const serializedFeed = await feed.text();
    assert.equal(serializedFeed.includes("İlk öneri"), false);
    assert.equal(serializedFeed.includes("Güncel öneri"), false);

    assert.equal((await submit(choice.options[1].id, "Güncel öneri", 4)).status, 204);
    const responseCount = await query<{ count: number }>(
      "SELECT count(*)::integer AS count FROM survey_responses WHERE survey_id = $1 AND user_id = $2",
      [id, memberId],
    );
    assert.equal(responseCount.rows[0].count, 1);
    const activeChoices = await query<{ option_id: string }>(
      `SELECT option_id::text FROM survey_answer_options sao
        JOIN survey_answers a ON a.id = sao.answer_id
        JOIN survey_responses r ON r.id = a.response_id
       WHERE r.survey_id = $1 AND r.user_id = $2 AND sao.ended_at IS NULL`,
      [id, memberId],
    );
    assert.deepEqual(activeChoices.rows.map((row) => row.option_id), [choice.options[1].id]);

    assert.equal((await api("POST", `/api/surveys/${id}/close`, otherId)).status, 404);
    assert.equal((await api("POST", `/api/surveys/${id}/close`, creatorId)).status, 204);
    const afterClose = await api("GET", `/api/surveys/${id}/results`, otherId);
    assert.equal(afterClose.status, 200);
    const publicResults = (await afterClose.json() as { results: {
      responseCount: number;
      individualResponses: unknown[];
      questions: Array<{ textResponses: string[]; options: Array<{ id: string; count: number }> }>;
    } }).results;
    assert.equal(publicResults.responseCount, 1);
    assert.deepEqual(publicResults.individualResponses, []);
    assert.deepEqual(publicResults.questions[1].textResponses, []);
    assert.equal(publicResults.questions[0].options.find((option) => option.id === choice.options[1].id)?.count, 1);
    assert.equal((await submit(choice.options[1].id, "Kapanmış anket", 5)).status, 409);
  });

  test("gönderim türü ve seçenek kimlikleri doğrulanır", async () => {
    const created = await api("POST", "/api/surveys", creatorId, {
      title: "Seçim anketi",
      isAnonymous: false,
      questions: [{ prompt: "Seçim", type: "single_choice", options: ["A", "B"] }],
    });
    const { id } = await created.json() as { id: string };
    const detail = (await (await api("GET", `/api/surveys/${id}`, memberId)).json() as {
      survey: { questions: Array<{ id: string }> };
    }).survey;
    assert.equal((await api("POST", `/api/surveys/${id}/responses`, memberId, {
      answers: [{ questionId: detail.questions[0].id, selectedOptionIds: ["999999"], textValue: null, ratingValue: null }],
    })).status, 400);
    assert.equal((await api("POST", `/api/surveys/${id}/responses`, memberId, {
      answers: [],
    })).status, 400);
  });

  test("giriş ve anket alanları doğrulanır", async () => {
    assert.equal((await api("GET", "/api/surveys", null)).status, 401);
    const invalid = await api("POST", "/api/surveys", creatorId, {
      title: "Hatalı anket",
      questions: [{ prompt: "Soru", type: "single_choice", options: ["Yalnız bir"] }],
    });
    assert.equal(invalid.status, 400);
  });
});
