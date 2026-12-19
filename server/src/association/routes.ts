import { Router } from "express";
import { requireAuth } from "../auth/session.js";
import { query, withTransaction } from "../db.js";
import { HttpError } from "../http-error.js";
import { requireAdmin } from "../policy/visibility.js";
import { asObject, parseId, parseOptionalText, parseRequiredText } from "../validation.js";
import { recordActivity } from "../activity/service.js";

export const associationRouter = Router();

associationRouter.use(requireAuth);

// Dernek kutucukları herkese açıktır. Ekip listesi Ekipler sekmesinde gösterilir.
// Kutucuklar eklenme sırasına göre listelenir.
associationRouter.get("/tiles", async (_req, res) => {
  const tiles = await query<{ id: string; title: string; description: string | null }>(
    "SELECT id, title, description FROM association_tiles WHERE deleted_at IS NULL ORDER BY id",
  );
  res.json({ tiles: tiles.rows });
});

// Yalnızca yönetici: yeni kutucuk ekler.
associationRouter.post("/tiles", requireAdmin, async (req, res) => {
  const body = asObject(req.body);
  const title = parseRequiredText(body.title, "Kutucuk başlığı", 100);
  const description = parseOptionalText(body.description, "Açıklama", 2000);
  const id = await withTransaction(async (client) => {
    const result = await client.query<{ id: string }>(
      "INSERT INTO association_tiles (title, description, created_by) VALUES ($1, $2, $3) RETURNING id::text",
      [title, description, req.user!.id],
    );
    const tileId = result.rows[0].id;
    await recordActivity(client, {
      userId: req.user!.id,
      action: "created",
      entityType: "association_tile",
      entityId: tileId,
      entityName: title,
    });
    return tileId;
  });
  res.status(201).json({ id });
});

// Yalnızca yönetici: kutucuğun başlığını ve açıklamasını günceller.
associationRouter.patch("/tiles/:id", requireAdmin, async (req, res) => {
  const id = parseId(req.params.id, "Geçersiz kutucuk kimliği.");
  const body = asObject(req.body);
  const title = parseRequiredText(body.title, "Kutucuk başlığı", 100);
  const description = parseOptionalText(body.description, "Açıklama", 2000);
  await withTransaction(async (client) => {
    const current = await client.query(
      "SELECT id FROM association_tiles WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
      [id],
    );
    if (!current.rowCount) throw new HttpError(404, "Kutucuk bulunamadı.");
    await client.query(
      `UPDATE association_tiles
          SET title = $2, description = $3, updated_at = now()
        WHERE id = $1 AND deleted_at IS NULL`,
      [id, title, description],
    );
    await recordActivity(client, {
      userId: req.user!.id,
      action: "updated",
      entityType: "association_tile",
      entityId: id,
      entityName: title,
    });
  });
  res.status(204).end();
});

