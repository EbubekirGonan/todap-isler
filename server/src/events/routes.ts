import { Router } from "express";
import { requireAuth } from "../auth/session.js";
import { query, withTransaction } from "../db.js";
import { HttpError } from "../http-error.js";
import { canManageEvent } from "../policy/visibility.js";
import { asObject, parseId, parseOptionalDate, parseOptionalText, parseRequiredText, parseBoolean } from "../validation.js";
import { recordActivity } from "../activity/service.js";

export const eventsRouter = Router();

eventsRouter.use(requireAuth);

const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const MAX_RANGE_DAYS = 370;
const EVENT_FIELDS = ["title", "description", "date", "startTime", "endTime", "allDay", "repeatWeekly", "city", "location"];

type EventInput = {
  title: string;
  description: string | null;
  date: string;
  startTime: string | null;
  endTime: string | null;
  allDay: boolean;
  repeatWeekly: boolean;
  city: string | null;
  location: string | null;
};

function parseTime(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !TIME_PATTERN.test(value)) {
    throw new HttpError(400, `${field} SS:DD biçiminde olmalıdır.`);
  }
  return value;
}

function parseEventInput(body: Record<string, unknown>): EventInput {
  if (Object.keys(body).some((key) => !EVENT_FIELDS.includes(key))) {
    throw new HttpError(400, "Etkinlikte desteklenmeyen bir alan var.");
  }
  const date = parseOptionalDate(body.date, "Tarih");
  if (!date) throw new HttpError(400, "Tarih zorunludur.");
  const allDay = body.allDay === undefined ? false : parseBoolean(body.allDay, "Tüm gün");
  const startTime = parseTime(body.startTime, "Başlangıç saati");
  const endTime = parseTime(body.endTime, "Bitiş saati");
  if (!allDay && !startTime) throw new HttpError(400, "Başlangıç saati zorunludur.");
  if (allDay && (startTime || endTime)) {
    throw new HttpError(400, "Tüm gün etkinliğinde saat girilemez.");
  }
  if (startTime && endTime && endTime <= startTime) {
    throw new HttpError(400, "Bitiş saati başlangıç saatinden sonra olmalıdır.");
  }

  return {
    title: parseRequiredText(body.title, "Başlık", 200),
    description: parseOptionalText(body.description, "Açıklama", 2000),
    date,
    startTime,
    endTime,
    allDay,
    repeatWeekly: body.repeatWeekly === undefined ? false : parseBoolean(body.repeatWeekly, "Her hafta tekrarla"),
    city: parseOptionalText(body.city, "Şehir", 100),
    location: parseOptionalText(body.location, "Yer", 200),
  };
}

async function validateCity(city: string | null, existingCity: string | null = null): Promise<void> {
  if (!city || city === existingCity) return;
  const result = await query("SELECT 1 FROM users WHERE active AND city = $1 LIMIT 1", [city]);
  if (!result.rowCount) throw new HttpError(400, "Şehir, aktif üyelerin şehirlerinden biri olmalıdır.");
}

function dateRange(queryValues: Record<string, unknown>): { from: string; to: string } {
  const from = parseOptionalDate(queryValues.from, "Başlangıç tarihi");
  const to = parseOptionalDate(queryValues.to, "Bitiş tarihi");
  if (!from || !to || to <= from) {
    throw new HttpError(400, "Geçerli bir tarih aralığı girin.");
  }
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (days > MAX_RANGE_DAYS) throw new HttpError(400, "Takvim aralığı en fazla 370 gün olabilir.");
  return { from, to };
}

eventsRouter.get("/cities", async (_req, res) => {
  const result = await query<{ city: string }>(
    `SELECT DISTINCT city FROM users
      WHERE active AND city IS NOT NULL
      ORDER BY city`,
  );
  res.json({ cities: result.rows.map((row) => row.city).sort((a, b) => a.localeCompare(b, "tr-TR")) });
});

eventsRouter.get("/", async (req, res) => {
  const { from, to } = dateRange(req.query);
  const result = await query(
    `WITH bounds AS (
       SELECT $1::date::timestamp AS from_local, $2::date::timestamp AS to_local
     ),
     occurrences AS (
       SELECT e.id, e.title, e.description, e.city, e.location, e.all_day, e.repeat_weekly,
              e.created_by, e.start_at AS series_start_at, e.end_at AS series_end_at,
              e.start_at AS occurrence_start_at
         FROM events e CROSS JOIN bounds b
        WHERE e.deleted_at IS NULL AND NOT e.repeat_weekly
          AND e.start_at >= (b.from_local AT TIME ZONE 'Europe/Istanbul')
          AND e.start_at < (b.to_local AT TIME ZONE 'Europe/Istanbul')
       UNION ALL
       SELECT e.id, e.title, e.description, e.city, e.location, e.all_day, e.repeat_weekly,
              e.created_by, e.start_at AS series_start_at, e.end_at AS series_end_at,
              occurrence.local_start AT TIME ZONE 'Europe/Istanbul' AS occurrence_start_at
         FROM events e CROSS JOIN bounds b
         CROSS JOIN LATERAL generate_series(
           (e.start_at AT TIME ZONE 'Europe/Istanbul')
             + GREATEST(
                 0,
                 CEIL(EXTRACT(EPOCH FROM (
                   b.from_local - (e.start_at AT TIME ZONE 'Europe/Istanbul')
                 )) / 604800)::integer
               ) * interval '7 days',
           b.to_local - interval '1 microsecond',
           interval '7 days'
         ) AS occurrence(local_start)
        WHERE e.deleted_at IS NULL AND e.repeat_weekly
          AND e.start_at < (b.to_local AT TIME ZONE 'Europe/Istanbul')
     )
     SELECT id::text AS id, title, description, city, location,
            all_day AS "allDay", repeat_weekly AS "repeatWeekly",
            occurrence_start_at AS "startAt",
            occurrence_start_at + (series_end_at - series_start_at) AS "endAt",
            series_start_at AS "seriesStartAt",
            series_end_at AS "seriesEndAt",
            created_by::text AS "createdBy", (created_by = $3) AS "isMine"
       FROM occurrences
      ORDER BY occurrence_start_at, title`,
    [from, to, req.user!.id],
  );
  res.json({ events: result.rows });
});

eventsRouter.post("/", async (req, res) => {
  const event = parseEventInput(asObject(req.body));
  await validateCity(event.city);
  const id = await withTransaction(async (client) => {
    const result = await client.query<{ id: string }>(
      `INSERT INTO events (
         title, description, city, location, all_day, repeat_weekly, start_at, end_at, created_by
       )
       VALUES (
         $1, $2, $3, $4, $5, $6,
         CASE WHEN $5
           THEN ($7::date::timestamp AT TIME ZONE 'Europe/Istanbul')
           ELSE (($7::date + $8::time) AT TIME ZONE 'Europe/Istanbul')
         END,
         CASE
           WHEN $5 THEN (($7::date + 1)::timestamp AT TIME ZONE 'Europe/Istanbul')
           WHEN $9::time IS NOT NULL THEN (($7::date + $9::time) AT TIME ZONE 'Europe/Istanbul')
           ELSE (($7::date + $8::time) AT TIME ZONE 'Europe/Istanbul') + interval '2 hours'
         END,
         $10
       )
       RETURNING id::text AS id`,
      [
        event.title, event.description, event.city, event.location, event.allDay, event.repeatWeekly,
        event.date, event.startTime, event.endTime, req.user!.id,
      ],
    );
    const eventId = result.rows[0].id;
    await recordActivity(client, {
      userId: req.user!.id,
      action: "created",
      entityType: "event",
      entityId: eventId,
      entityName: event.title,
    });
    return eventId;
  });
  res.status(201).json({ id });
});

eventsRouter.patch("/:id", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz etkinlik kimliği.");
  const event = parseEventInput(asObject(req.body));
  await withTransaction(async (client) => {
    const existing = await client.query<{ created_by: string; city: string | null }>(
      "SELECT created_by::text, city FROM events WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [id],
    );
    if (!existing.rows[0] || !canManageEvent(req.user!, existing.rows[0].created_by)) {
      throw new HttpError(404, "Etkinlik bulunamadı.");
    }
    await validateCity(event.city, existing.rows[0].city);
    await client.query(
      `UPDATE events
          SET title = $2, description = $3, city = $4, location = $5,
              all_day = $6, repeat_weekly = $7,
              start_at = CASE WHEN $6
                THEN ($8::date::timestamp AT TIME ZONE 'Europe/Istanbul')
                ELSE (($8::date + $9::time) AT TIME ZONE 'Europe/Istanbul')
              END,
              end_at = CASE
                WHEN $6 THEN (($8::date + 1)::timestamp AT TIME ZONE 'Europe/Istanbul')
                WHEN $10::time IS NOT NULL THEN (($8::date + $10::time) AT TIME ZONE 'Europe/Istanbul')
                ELSE (($8::date + $9::time) AT TIME ZONE 'Europe/Istanbul') + interval '2 hours'
              END,
              updated_at = now()
        WHERE id = $1 AND deleted_at IS NULL`,
      [
        id, event.title, event.description, event.city, event.location, event.allDay, event.repeatWeekly,
        event.date, event.startTime, event.endTime,
      ],
    );
    await recordActivity(client, {
      userId: req.user!.id,
      action: "updated",
      entityType: "event",
      entityId: id,
      entityName: event.title,
    });
  });
  res.status(204).end();
});

eventsRouter.delete("/:id", async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz etkinlik kimliği.");
  await withTransaction(async (client) => {
    const existing = await client.query<{ created_by: string; title: string }>(
      "SELECT created_by::text, title FROM events WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [id],
    );
    if (!existing.rows[0] || !canManageEvent(req.user!, existing.rows[0].created_by)) {
      throw new HttpError(404, "Etkinlik bulunamadı.");
    }
    await client.query("UPDATE events SET deleted_at = now(), updated_at = now() WHERE id = $1 AND deleted_at IS NULL", [id]);
    await recordActivity(client, {
      userId: req.user!.id,
      action: "deleted",
      entityType: "event",
      entityId: id,
      entityName: existing.rows[0].title,
    });
  });
  res.status(204).end();
});
