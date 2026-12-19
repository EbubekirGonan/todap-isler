import { Router } from "express";
import { requireAuth } from "../auth/session.js";
import { query, withTransaction } from "../db.js";
import { HttpError } from "../http-error.js";
import { canManageSurvey, canViewSurveyResults } from "../policy/visibility.js";
import { asObject, parseBoolean, parseId, parseOptionalDate, parseOptionalText, parseRequiredText } from "../validation.js";
import { recordActivity } from "../activity/service.js";

export const surveysRouter = Router();

surveysRouter.use(requireAuth);

const QUESTION_TYPES = ["single_choice", "multiple_choice", "short_text", "long_text", "rating"] as const;
type QuestionType = typeof QUESTION_TYPES[number];

type SurveyQuestionInput = {
  prompt: string;
  type: QuestionType;
  options: string[];
};

type SurveyInput = {
  title: string;
  description: string | null;
  isAnonymous: boolean;
  closesAt: string | null;
  questions: SurveyQuestionInput[];
};

type SurveyQuestionRow = {
  id: string;
  prompt: string;
  type: QuestionType;
};

type AnswerInput = {
  questionId: string;
  selectedOptionIds: string[];
  textValue: string | null;
  ratingValue: number | null;
};

function assertOnlyKeys(body: Record<string, unknown>, allowed: readonly string[], label: string): void {
  if (Object.keys(body).some((key) => !allowed.includes(key))) {
    throw new HttpError(400, `${label} içinde desteklenmeyen bir alan var.`);
  }
}

function parseQuestion(value: unknown): SurveyQuestionInput {
  const question = asObject(value);
  assertOnlyKeys(question, ["prompt", "type", "options"], "Soruda");
  if (typeof question.type !== "string" || !QUESTION_TYPES.includes(question.type as QuestionType)) {
    throw new HttpError(400, "Geçerli bir soru türü seçin.");
  }
  const type = question.type as QuestionType;
  if (!Array.isArray(question.options)) {
    throw new HttpError(400, "Soru seçenekleri geçersiz.");
  }
  const options = question.options.map((option) => parseRequiredText(option, "Seçenek", 100));
  if (type === "single_choice" || type === "multiple_choice") {
    if (options.length < 2 || options.length > 10) {
      throw new HttpError(400, "Seçimli sorularda 2 ile 10 arasında seçenek olmalıdır.");
    }
  } else if (options.length > 0) {
    throw new HttpError(400, "Bu soru türünde seçenek bulunamaz.");
  }
  return {
    prompt: parseRequiredText(question.prompt, "Soru", 300),
    type,
    options,
  };
}

function parseLocalDateTime(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new HttpError(400, "Kapanış tarihi geçerli bir tarih ve saat olmalıdır.");
  }
  parseOptionalDate(value.slice(0, 10), "Kapanış tarihi");
  return value;
}

function parseSurveyInput(value: unknown): SurveyInput {
  const body = asObject(value);
  assertOnlyKeys(body, ["title", "description", "isAnonymous", "closesAt", "questions"], "Ankette");
  if (!Array.isArray(body.questions) || body.questions.length < 1 || body.questions.length > 30) {
    throw new HttpError(400, "Ankette 1 ile 30 arasında soru olmalıdır.");
  }
  return {
    title: parseRequiredText(body.title, "Anket başlığı", 200),
    description: parseOptionalText(body.description, "Açıklama", 2000),
    isAnonymous: body.isAnonymous === undefined ? false : parseBoolean(body.isAnonymous, "Anonim anket"),
    closesAt: parseLocalDateTime(body.closesAt),
    questions: body.questions.map(parseQuestion),
  };
}

function parseAnswers(value: unknown): AnswerInput[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 30) {
    throw new HttpError(400, "Yanıtlar geçersiz.");
  }
  return value.map((item) => {
    const answer = asObject(item);
    assertOnlyKeys(answer, ["questionId", "selectedOptionIds", "textValue", "ratingValue"], "Yanıtta");
    const questionId = parseId(answer.questionId, "Geçersiz soru kimliği.");
    let selectedOptionIds: string[] = [];
    if (answer.selectedOptionIds !== undefined) {
      if (!Array.isArray(answer.selectedOptionIds)) throw new HttpError(400, "Soru seçenekleri geçersiz.");
      selectedOptionIds = answer.selectedOptionIds.map((id) => parseId(id, "Geçersiz seçenek kimliği."));
      if (new Set(selectedOptionIds).size !== selectedOptionIds.length) {
        throw new HttpError(400, "Aynı seçenek birden fazla kez işaretlenemez.");
      }
    }
    const textValue = answer.textValue === undefined || answer.textValue === null
      ? null
      : parseOptionalText(answer.textValue, "Yanıt", 5000);
    const ratingValue = answer.ratingValue === undefined || answer.ratingValue === null
      ? null
      : answer.ratingValue;
    if (ratingValue !== null && (typeof ratingValue !== "number" || !Number.isInteger(ratingValue) || ratingValue < 1 || ratingValue > 5)) {
      throw new HttpError(400, "Puan 1 ile 5 arasında bir tam sayı olmalıdır.");
    }
    return { questionId, selectedOptionIds, textValue, ratingValue };
  });
}

async function loadQuestions(surveyId: string): Promise<Array<SurveyQuestionRow & { options: Array<{ id: string; label: string }> }>> {
  const questions = await query<SurveyQuestionRow>(
    `SELECT id::text, prompt, question_type AS type
       FROM survey_questions
      WHERE survey_id = $1
      ORDER BY position, id`,
    [surveyId],
  );
  const ids = questions.rows.map((question) => question.id);
  const options = ids.length
    ? await query<{ id: string; question_id: string; label: string }>(
      `SELECT id::text, question_id::text, label
         FROM survey_options
        WHERE question_id = ANY($1::bigint[])
        ORDER BY position, id`,
      [ids],
    )
    : { rows: [] };
  return questions.rows.map((question) => ({
    ...question,
    options: options.rows.filter((option) => option.question_id === question.id).map(({ id, label }) => ({ id, label })),
  }));
}

surveysRouter.get("/", async (req, res) => {
  const result = await query(
    `SELECT s.id::text AS id, s.title, s.description, s.is_anonymous AS "isAnonymous",
            s.created_at AS "createdAt", s.closes_at AS "closesAt", u.name AS "createdBy",
            (s.created_by = $1) AS "isMine",
            (s.closed_at IS NOT NULL OR (s.closes_at IS NOT NULL AND s.closes_at <= now())) AS "isClosed",
            EXISTS (
              SELECT 1 FROM survey_responses r
               WHERE r.survey_id = s.id AND r.user_id = $1
            ) AS "hasResponded",
            CASE
              WHEN s.created_by = $1 OR $2::boolean OR s.closed_at IS NOT NULL
                   OR (s.closes_at IS NOT NULL AND s.closes_at <= now())
                   OR EXISTS (SELECT 1 FROM survey_responses r WHERE r.survey_id = s.id AND r.user_id = $1)
              THEN (SELECT count(*)::integer FROM survey_responses r WHERE r.survey_id = s.id)
              ELSE NULL
            END AS "responseCount"
       FROM surveys s
       JOIN users u ON u.id = s.created_by
      WHERE s.deleted_at IS NULL
      ORDER BY s.created_at DESC, s.id DESC`,
    [req.user!.id, req.user!.isAdmin],
  );
  res.json({ surveys: result.rows });
});

surveysRouter.post("/", async (req, res) => {
  const input = parseSurveyInput(req.body);
  const id = await withTransaction(async (client) => {
    if (input.closesAt) {
      const closure = await client.query<{ future: boolean }>(
        "SELECT ($1::timestamp AT TIME ZONE 'Europe/Istanbul') > now() AS future",
        [input.closesAt],
      );
      if (!closure.rows[0]?.future) throw new HttpError(400, "Kapanış tarihi ileri bir zaman olmalıdır.");
    }
    const created = await client.query<{ id: string }>(
      `INSERT INTO surveys (title, description, is_anonymous, created_by, closes_at)
       VALUES ($1, $2, $3, $4, CASE WHEN $5::text IS NULL THEN NULL ELSE $5::timestamp AT TIME ZONE 'Europe/Istanbul' END)
       RETURNING id::text`,
      [input.title, input.description, input.isAnonymous, req.user!.id, input.closesAt],
    );
    const surveyId = created.rows[0].id;
    for (const [position, question] of input.questions.entries()) {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO survey_questions (survey_id, prompt, question_type, position)
         VALUES ($1, $2, $3, $4)
         RETURNING id::text`,
        [surveyId, question.prompt, question.type, position],
      );
      for (const [optionPosition, label] of question.options.entries()) {
        await client.query(
          "INSERT INTO survey_options (question_id, label, position) VALUES ($1, $2, $3)",
          [inserted.rows[0].id, label, optionPosition],
        );
      }
    }
    await recordActivity(client, {
      userId: req.user!.id,
      action: "created",
      entityType: "survey",
      entityId: surveyId,
      entityName: input.title,
    });
    return surveyId;
  });
  res.status(201).json({ id });
});

surveysRouter.get("/:id", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz anket kimliği.");
  const surveyResult = await query(
    `SELECT s.id::text AS id, s.title, s.description, s.is_anonymous AS "isAnonymous",
            s.created_by::text AS "createdById", u.name AS "createdBy",
            s.created_at AS "createdAt", s.closes_at AS "closesAt",
            (s.closed_at IS NOT NULL OR (s.closes_at IS NOT NULL AND s.closes_at <= now())) AS "isClosed",
            (s.created_by = $2) AS "isMine",
            EXISTS (
              SELECT 1 FROM survey_responses r
               WHERE r.survey_id = s.id AND r.user_id = $2
            ) AS "hasResponded"
       FROM surveys s
       JOIN users u ON u.id = s.created_by
      WHERE s.id = $1 AND s.deleted_at IS NULL`,
    [id, req.user!.id],
  );
  const survey = surveyResult.rows[0] as (Record<string, unknown> & {
    createdById: string;
    isClosed: boolean;
    hasResponded: boolean;
  }) | undefined;
  if (!survey) throw new HttpError(404, "Anket bulunamadı.");

  const questions = await loadQuestions(id);
  const response = await query<{
    question_id: string;
    text_value: string | null;
    rating_value: number | null;
    selected_option_ids: string[];
  }>(
    `SELECT a.question_id::text AS question_id, a.text_value, a.rating_value,
            COALESCE(array_agg(sao.option_id::text) FILTER (WHERE sao.ended_at IS NULL), ARRAY[]::text[]) AS selected_option_ids
       FROM survey_responses r
       JOIN survey_answers a ON a.response_id = r.id
       LEFT JOIN survey_answer_options sao ON sao.answer_id = a.id
      WHERE r.survey_id = $1 AND r.user_id = $2
      GROUP BY a.id`,
    [id, req.user!.id],
  );
  const isManager = canManageSurvey(req.user!, survey.createdById);
  res.json({
    survey: {
      ...survey,
      canManage: isManager,
      canViewResults: canViewSurveyResults(req.user!, survey.createdById, survey.isClosed, survey.hasResponded),
      questions,
      myAnswers: response.rows.map((answer) => ({
        questionId: answer.question_id,
        textValue: answer.text_value,
        ratingValue: answer.rating_value,
        selectedOptionIds: answer.selected_option_ids,
      })),
    },
  });
});

surveysRouter.post("/:id/responses", async (req, res) => {
  const surveyId = parseId(req.params.id, "Geçersiz anket kimliği.");
  const body = asObject(req.body);
  assertOnlyKeys(body, ["answers"], "Yanıtta");
  const answers = parseAnswers(body.answers);
  await withTransaction(async (client) => {
    const survey = await client.query<{ id: string; is_closed: boolean }>(
      `SELECT id::text,
              (closed_at IS NOT NULL OR (closes_at IS NOT NULL AND closes_at <= clock_timestamp())) AS is_closed
         FROM surveys
        WHERE id = $1 AND deleted_at IS NULL
        FOR UPDATE`,
      [surveyId],
    );
    if (!survey.rows[0]) throw new HttpError(404, "Anket bulunamadı.");
    if (survey.rows[0].is_closed) throw new HttpError(409, "Bu anket yanıt vermeye kapalı.");

    const questionResult = await client.query<SurveyQuestionRow>(
      `SELECT id::text, prompt, question_type AS type
         FROM survey_questions
        WHERE survey_id = $1
        ORDER BY position, id`,
      [surveyId],
    );
    const questionById = new Map(questionResult.rows.map((question) => [question.id, question]));
    if (
      answers.length !== questionById.size
      || new Set(answers.map((answer) => answer.questionId)).size !== answers.length
      || answers.some((answer) => !questionById.has(answer.questionId))
    ) {
      throw new HttpError(400, "Her soru için bir yanıt vermelisiniz.");
    }

    for (const answer of answers) {
      const question = questionById.get(answer.questionId)!;
      const hasText = Boolean(answer.textValue);
      if (question.type === "single_choice" || question.type === "multiple_choice") {
        const max = question.type === "single_choice" ? 1 : 10;
        if (answer.selectedOptionIds.length < 1 || answer.selectedOptionIds.length > max || hasText || answer.ratingValue !== null) {
          throw new HttpError(400, "Seçimli soruyu geçerli biçimde yanıtlayın.");
        }
        const validOptions = await client.query<{ id: string }>(
          "SELECT id::text FROM survey_options WHERE question_id = $1 AND id = ANY($2::bigint[])",
          [question.id, answer.selectedOptionIds],
        );
        if (validOptions.rowCount !== answer.selectedOptionIds.length) {
          throw new HttpError(400, "Soruya ait olmayan bir seçenek seçildi.");
        }
      } else if (question.type === "short_text" || question.type === "long_text") {
        const maxLength = question.type === "short_text" ? 500 : 5000;
        if (!answer.textValue || answer.textValue.length > maxLength || answer.selectedOptionIds.length > 0 || answer.ratingValue !== null) {
          throw new HttpError(400, "Metin sorusunu geçerli biçimde yanıtlayın.");
        }
      } else if (answer.ratingValue === null || answer.textValue !== null || answer.selectedOptionIds.length > 0) {
        throw new HttpError(400, "Puanlama sorusunu geçerli biçimde yanıtlayın.");
      }
    }

    const responseResult = await client.query<{ id: string }>(
      `INSERT INTO survey_responses (survey_id, user_id)
       VALUES ($1, $2)
       ON CONFLICT (survey_id, user_id)
       DO UPDATE SET updated_at = now()
       RETURNING id::text`,
      [surveyId, req.user!.id],
    );
    const responseId = responseResult.rows[0].id;
    for (const answer of answers) {
      const saved = await client.query<{ id: string }>(
        `INSERT INTO survey_answers (response_id, question_id, text_value, rating_value)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (response_id, question_id)
         DO UPDATE SET text_value = EXCLUDED.text_value,
                       rating_value = EXCLUDED.rating_value,
                       updated_at = now()
         RETURNING id::text`,
        [responseId, answer.questionId, answer.textValue, answer.ratingValue],
      );
      await client.query(
        `UPDATE survey_answer_options
            SET ended_at = now()
          WHERE answer_id = $1 AND ended_at IS NULL`,
        [saved.rows[0].id],
      );
      for (const optionId of answer.selectedOptionIds) {
        await client.query(
          `INSERT INTO survey_answer_options (answer_id, question_id, option_id)
           VALUES ($1, $2, $3)`,
          [saved.rows[0].id, answer.questionId, optionId],
        );
      }
    }
  });
  res.status(204).end();
});

surveysRouter.post("/:id/close", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz anket kimliği.");
  await withTransaction(async (client) => {
    const result = await client.query<{ created_by: string; title: string; closed_at: Date | null }>(
      "SELECT created_by::text, title, closed_at FROM surveys WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [id],
    );
    const survey = result.rows[0];
    if (!survey || !canManageSurvey(req.user!, survey.created_by)) {
      throw new HttpError(404, "Anket bulunamadı.");
    }
    await client.query(
      "UPDATE surveys SET closed_at = COALESCE(closed_at, now()), updated_at = now() WHERE id = $1",
      [id],
    );
    if (!survey.closed_at) {
      await recordActivity(client, {
        userId: req.user!.id,
        action: "closed",
        entityType: "survey",
        entityId: id,
        entityName: survey.title,
      });
    }
  });
  res.status(204).end();
});

surveysRouter.get("/:id/results", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz anket kimliği.");
  const surveyResult = await query<{
    created_by: string;
    is_anonymous: boolean;
    is_closed: boolean;
    has_responded: boolean;
  }>(
    `SELECT s.created_by::text, s.is_anonymous,
            (s.closed_at IS NOT NULL OR (s.closes_at IS NOT NULL AND s.closes_at <= now())) AS is_closed,
            EXISTS (
              SELECT 1 FROM survey_responses r
               WHERE r.survey_id = s.id AND r.user_id = $2
            ) AS has_responded
       FROM surveys s
      WHERE s.id = $1 AND s.deleted_at IS NULL`,
    [id, req.user!.id],
  );
  const survey = surveyResult.rows[0];
  if (!survey) throw new HttpError(404, "Anket bulunamadı.");
  if (!canViewSurveyResults(req.user!, survey.created_by, survey.is_closed, survey.has_responded)) {
    throw new HttpError(403, "Sonuçları görmek için önce ankete yanıt vermelisiniz.");
  }

  const questions = await loadQuestions(id);
  const countResult = await query<{ count: number }>(
    "SELECT count(*)::integer AS count FROM survey_responses WHERE survey_id = $1",
    [id],
  );
  const choiceCounts = await query<{
    question_id: string;
    option_id: string;
    count: number;
  }>(
    `SELECT q.id::text AS question_id, o.id::text AS option_id, count(sao.id)::integer AS count
       FROM survey_questions q
       JOIN survey_options o ON o.question_id = q.id
       LEFT JOIN survey_answer_options sao
         ON sao.option_id = o.id AND sao.question_id = q.id AND sao.ended_at IS NULL
      WHERE q.survey_id = $1
      GROUP BY q.id, q.position, o.id, o.position
      ORDER BY q.position, o.position`,
    [id],
  );
  const ratingCounts = await query<{ question_id: string; rating_value: number; count: number }>(
    `SELECT q.id::text AS question_id, a.rating_value, count(*)::integer AS count
       FROM survey_questions q
       JOIN survey_answers a ON a.question_id = q.id
       JOIN survey_responses r ON r.id = a.response_id
      WHERE q.survey_id = $1 AND a.rating_value IS NOT NULL
      GROUP BY q.id, q.position, a.rating_value
      ORDER BY q.position, a.rating_value`,
    [id],
  );
  const canSeeIndividualResponses = canManageSurvey(req.user!, survey.created_by);
  const textResponses = canSeeIndividualResponses
    ? await query<{ question_id: string; text_value: string }>(
      `SELECT a.question_id::text AS question_id, a.text_value
         FROM survey_answers a
         JOIN survey_responses r ON r.id = a.response_id
         JOIN survey_questions q ON q.id = a.question_id
        WHERE r.survey_id = $1 AND a.text_value IS NOT NULL
        ORDER BY q.position, r.submitted_at, r.id`,
      [id],
    )
    : { rows: [] };
  const individualRows = canSeeIndividualResponses
    ? await query<{
      response_id: string;
      respondent_name: string | null;
      question_id: string;
      prompt: string;
      text_value: string | null;
      rating_value: number | null;
      option_labels: string[];
    }>(
      `SELECT r.id::text AS response_id,
              CASE WHEN $2::boolean THEN NULL ELSE u.name END AS respondent_name,
              q.id::text AS question_id, q.prompt, a.text_value, a.rating_value,
              COALESCE(array_agg(o.label) FILTER (WHERE o.id IS NOT NULL), ARRAY[]::text[]) AS option_labels
         FROM survey_responses r
         JOIN users u ON u.id = r.user_id
         JOIN survey_answers a ON a.response_id = r.id
         JOIN survey_questions q ON q.id = a.question_id
         LEFT JOIN survey_answer_options sao ON sao.answer_id = a.id AND sao.ended_at IS NULL
         LEFT JOIN survey_options o ON o.id = sao.option_id
        WHERE r.survey_id = $1
        GROUP BY r.id, r.submitted_at, u.name, q.id, q.position, a.id
        ORDER BY r.submitted_at, r.id, q.position`,
      [id, survey.is_anonymous],
    )
    : { rows: [] };

  const individuals = new Map<string, { respondentName: string | null; answers: Array<Record<string, unknown>> }>();
  for (const row of individualRows.rows) {
    let individual = individuals.get(row.response_id);
    if (!individual) {
      individual = { respondentName: row.respondent_name, answers: [] };
      individuals.set(row.response_id, individual);
    }
    individual.answers.push({
      questionId: row.question_id,
      prompt: row.prompt,
      textValue: row.text_value,
      ratingValue: row.rating_value,
      optionLabels: row.option_labels,
    });
  }

  res.json({
    results: {
      responseCount: countResult.rows[0].count,
      questions: questions.map((question) => {
        const rates = ratingCounts.rows.filter((row) => row.question_id === question.id);
        const totalRatings = rates.reduce((sum, row) => sum + row.count, 0);
        const average = totalRatings
          ? rates.reduce((sum, row) => sum + row.rating_value * row.count, 0) / totalRatings
          : null;
        return {
          id: question.id,
          prompt: question.prompt,
          type: question.type,
          options: question.options.map((option) => ({
            ...option,
            count: choiceCounts.rows.find((row) => row.question_id === question.id && row.option_id === option.id)?.count ?? 0,
          })),
          ratingAverage: average,
          ratingCounts: rates.map(({ rating_value, count }) => ({ value: rating_value, count })),
          textResponses: textResponses.rows
            .filter((answer) => answer.question_id === question.id)
            .map((answer) => answer.text_value),
        };
      }),
      canSeeIndividualResponses,
      individualResponses: canSeeIndividualResponses ? [...individuals.values()] : [],
    },
  });
});
