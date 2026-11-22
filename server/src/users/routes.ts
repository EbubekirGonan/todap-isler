import { Router } from "express";
import { requireAuth } from "../auth/session.js";
import { query } from "../db.js";
import { HttpError } from "../http-error.js";
import { requireAdmin } from "../policy/visibility.js";
import { asObject, normalizeEmail, parseBoolean, parseId, parseOptionalChoice, parseOptionalText, parseRequiredText } from "../validation.js";
import { CITIES } from "./cities.js";

export const usersRouter = Router();

usersRouter.use(requireAuth);

// Atama seçicisi için yalnızca aktif kullanıcılar listelenir.
usersRouter.get("/", async (_req, res) => {
  const result = await query("SELECT id, name FROM users WHERE active ORDER BY name, id");
  res.json({ users: result.rows });
});

usersRouter.get("/cities", async (_req, res) => {
  const result = await query<{ city: string }>("SELECT DISTINCT city FROM users WHERE city IS NOT NULL");
  res.json({ cities: result.rows.map((row) => row.city).sort((a, b) => a.localeCompare(b, "tr-TR")) });
});

function parsePersonalDetails(body: Record<string, unknown>) {
  return {
    name: parseRequiredText(body.name, "Ad", 100),
    phone: parseOptionalText(body.phone, "Telefon", 50),
    city: parseOptionalChoice(body.city, "Şehir", CITIES),
  };
}

usersRouter.get("/me", async (req, res) => {
  const result = await query(
    "SELECT name, email, phone, city FROM users WHERE id = $1 AND active",
    [req.user!.id],
  );
  if (!result.rowCount) throw new HttpError(401, "Oturumunuzun süresi doldu. Lütfen yeniden giriş yapın.");
  res.json({ profile: result.rows[0] });
});

usersRouter.patch("/me", async (req, res) => {
  const body = asObject(req.body);
  if (Object.keys(body).some((key) => !["name", "phone", "city"].includes(key))) {
    throw new HttpError(400, "Yalnızca ad, telefon ve şehir bilgilerinizi değiştirebilirsiniz.");
  }
  const { name, phone, city } = parsePersonalDetails(body);
  const result = await query(
    `UPDATE users SET name = $2, phone = $3, city = $4
      WHERE id = $1 AND active RETURNING name, email, phone, city`,
    [req.user!.id, name, phone, city],
  );
  if (!result.rowCount) throw new HttpError(401, "Oturumunuzun süresi doldu. Lütfen yeniden giriş yapın.");
  res.json({ profile: result.rows[0] });
});

const MEMBER_COLUMNS = "u.id, u.name, u.email, u.phone, u.city, u.active, u.is_admin AS \"isAdmin\"";

// Aktif ekip üyelikleri liste ve filtre için, tüm üyelikler (biten dahil) detay için döner.
const TEAMS_SQL = `SELECT t.id, t.name, m.role_title AS "roleTitle", m.started_at AS "startedAt", m.ended_at AS "endedAt"
     FROM team_members m JOIN teams t ON t.id = m.team_id
    WHERE m.user_id = $1
    ORDER BY (m.ended_at IS NOT NULL), m.started_at DESC, m.id DESC`;

// Üye tam listesi (pasifler dahil) yalnızca yöneticiye açıktır.
usersRouter.get("/members", requireAdmin, async (_req, res) => {
  const result = await query(
    `SELECT ${MEMBER_COLUMNS},
            COALESCE((SELECT json_agg(json_build_object('id', t.id::text, 'name', t.name) ORDER BY t.name)
                        FROM team_members m JOIN teams t ON t.id = m.team_id
                       WHERE m.user_id = u.id AND m.ended_at IS NULL), '[]'::json) AS teams
       FROM users u
      ORDER BY u.name, u.id`,
  );
  res.json({ members: result.rows });
});

usersRouter.get("/members/:id", requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  const result = await query(`SELECT ${MEMBER_COLUMNS} FROM users u WHERE u.id = $1`, [id]);
  if (result.rowCount === 0) {
    throw new HttpError(404, "Üye bulunamadı.");
  }
  const teams = await query(TEAMS_SQL, [id]);
  res.json({ member: { ...result.rows[0], teams: teams.rows } });
});

usersRouter.patch("/members/:id", requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  const body = asObject(req.body);
  const { name, phone, city } = parsePersonalDetails(body);
  const email = normalizeEmail(body.email);
  if (!email) {
    throw new HttpError(400, "Geçerli bir e-posta adresi girin.");
  }
  const isAdmin = parseBoolean(body.isAdmin, "Yönetici yetkisi");
  const active = parseBoolean(body.active, "Aktiflik");
  // Yönetici kendi yetkisini kaldırıp ya da kendini pasife alıp erişimini kaybetmesin.
  if (id === req.user!.id && (!isAdmin || !active)) {
    throw new HttpError(400, "Kendi yönetici yetkinizi kaldıramaz veya kendinizi pasife alamazsınız.");
  }
  try {
    const result = await query(
      `UPDATE users SET name = $2, email = $3, phone = $4, city = $5, is_admin = $6, active = $7 WHERE id = $1`,
      [id, name, email, phone, city, isAdmin, active],
    );
    if (result.rowCount === 0) {
      throw new HttpError(404, "Üye bulunamadı.");
    }
  } catch (error) {
    if ((error as { code?: string }).code === "23505") {
      throw new HttpError(409, "Bu e-posta adresiyle kayıtlı bir kullanıcı zaten var.");
    }
    throw error;
  }
  res.status(204).end();
});

usersRouter.post("/", requireAdmin, async (req, res) => {
  const body = asObject(req.body);
  const name = parseRequiredText(body.name, "Ad", 100);
  const email = normalizeEmail(body.email);
  if (!email) {
    throw new HttpError(400, "Geçerli bir e-posta adresi girin.");
  }
  const phone = parseOptionalText(body.phone, "Telefon", 50);
  const city = parseOptionalChoice(body.city, "Şehir", CITIES);
  const isAdmin = body.isAdmin === undefined ? false : parseBoolean(body.isAdmin, "Yönetici yetkisi");
  const result = await query<{ id: string }>(
    `INSERT INTO users (name, email, phone, city, is_admin)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (lower(email)) DO NOTHING
     RETURNING id`,
    [name, email, phone, city, isAdmin],
  );
  if (result.rowCount === 0) {
    throw new HttpError(409, "Bu e-posta adresiyle kayıtlı bir kullanıcı zaten var.");
  }
  res.status(201).json({ id: result.rows[0].id });
});
