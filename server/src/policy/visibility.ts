import type { NextFunction, Request, Response } from "express";
import type pg from "pg";
import { query } from "../db.js";

// Görünürlük ve yetki kuralları burada tanımlanır; rotalar ve servisler bu dosyadaki yardımcıları kullanır.

export type TaskScope = "public" | "mine-team" | "all";

function activeTeamIdsSql(userParam: string): string {
  return `SELECT m.team_id FROM team_members m WHERE m.user_id = ${userParam} AND m.ended_at IS NULL`;
}

// Tüm görevler herkese görünür; ekip ve şehir kısıtları yalnızca katılımı sınırlar.
export function visibleToUserSql(alias = "t"): string {
  return `${alias}.deleted_at IS NULL`;
}

// Bana özel kapsamı, en az bir kısıtı olan ve tüm kısıtları karşılanan işleri getirir.
export function scopeSql(scope: TaskScope, userParam: string, alias = "t"): string {
  switch (scope) {
    case "public":
      return `(${alias}.team_only = false AND ${alias}.city IS NULL)`;
    case "mine-team":
      return `((${alias}.team_only = true OR ${alias}.city IS NOT NULL)
        AND (NOT ${alias}.team_only OR ${alias}.team_id IN (${activeTeamIdsSql(userParam)}))
        AND (${alias}.city IS NULL OR ${alias}.city = (SELECT u.city FROM users u WHERE u.id = ${userParam})))`;
    case "all":
      return "TRUE";
  }
}

export function poolSql(alias = "t"): string {
  return `(${alias}.team_only = false AND ${alias}.city IS NULL)`;
}

export function canManageEvent(user: { id: string; isAdmin: boolean }, creatorId: string): boolean {
  return user.isAdmin || user.id === creatorId;
}

export function canManageSurvey(user: { id: string; isAdmin: boolean }, creatorId: string): boolean {
  return user.isAdmin || user.id === creatorId;
}

export function canEditAnnouncementComment(user: { id: string }, authorId: string): boolean {
  return user.id === authorId;
}

export function canDeleteAnnouncementComment(user: { id: string; isAdmin: boolean }, authorId: string): boolean {
  return user.isAdmin || user.id === authorId;
}

export function canViewSurveyResults(
  user: { id: string; isAdmin: boolean },
  creatorId: string,
  isClosed: boolean,
  hasResponded: boolean,
): boolean {
  return canManageSurvey(user, creatorId) || isClosed || hasResponded;
}

export function canManageForumTopic(user: { id: string; isAdmin: boolean }, creatorId: string): boolean {
  return user.isAdmin || user.id === creatorId;
}

export function canEditForumEntry(user: { id: string }, authorId: string): boolean {
  return user.id === authorId;
}

export function canDeleteForumEntry(user: { id: string; isAdmin: boolean }, authorId: string): boolean {
  return user.isAdmin || user.id === authorId;
}

export async function taskJoinContext(userId: string): Promise<{ teamIds: Set<string>; city: string | null }> {
  const [teams, user] = await Promise.all([
    query<{ team_id: string }>(activeTeamIdsSql("$1"), [userId]),
    query<{ city: string | null }>("SELECT city FROM users WHERE id = $1", [userId]),
  ]);
  if (!user.rows[0]) throw new Error("Görev katılımı için kullanıcı bulunamadı.");
  return { teamIds: new Set(teams.rows.map((row) => row.team_id)), city: user.rows[0].city };
}

type TaskRestrictions = { team_only: boolean; team_id: string | null; city: string | null };

export function canJoinTask(task: TaskRestrictions, context: { teamIds: Set<string>; city: string | null }): boolean {
  return (!task.team_only || (task.team_id !== null && context.teamIds.has(task.team_id)))
    && (task.city === null || task.city === context.city);
}

export async function taskJoinViolation(
  client: pg.PoolClient,
  task: TaskRestrictions,
  userId: string,
): Promise<"team" | "city" | null> {
  if (task.team_only && (!task.team_id || !(await isActiveTeamMember(client, task.team_id, userId)))) {
    return "team";
  }
  if (task.city !== null) {
    const user = await client.query<{ city: string | null }>("SELECT city FROM users WHERE id = $1", [userId]);
    if (!user.rows[0] || user.rows[0].city !== task.city) return "city";
  }
  return null;
}

// Şehir kısıtı değişirken hem katkı hem destek kayıtları korunur; uyumsuzluk varsa değişiklik reddedilir.
export async function hasCityIneligibleAssignments(
  client: pg.PoolClient,
  taskId: string,
  city: string,
  descendants: boolean,
): Promise<boolean> {
  const result = await client.query(
    `WITH RECURSIVE subtree AS (
       SELECT id FROM tasks WHERE id = $1 AND deleted_at IS NULL
       UNION
       SELECT t.id FROM tasks t JOIN subtree s ON t.parent_task_id = s.id
        WHERE $3::boolean AND t.deleted_at IS NULL
     )
     SELECT 1 FROM task_assignments a
       JOIN subtree s ON s.id = a.task_id
       JOIN users u ON u.id = a.user_id
      WHERE a.ended_at IS NULL AND u.city IS DISTINCT FROM $2
      LIMIT 1`,
    [taskId, city, descendants],
  );
  return (result.rowCount ?? 0) > 0;
}

// Faaliyete ekip bağlamak: ekip üyeleri ve yönetici yapabilir.
export async function canLinkTeamToProject(
  client: pg.PoolClient,
  user: { id: string; isAdmin: boolean },
  teamId: string,
): Promise<boolean> {
  return user.isAdmin || (await isActiveTeamMember(client, teamId, user.id));
}

// Ekibe özel görevlere yalnızca o ekibin aktif üyeleri atanabilir.
export async function isActiveTeamMember(
  client: pg.PoolClient,
  teamId: string,
  userId: string,
): Promise<boolean> {
  const result = await client.query(
    "SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2 AND ended_at IS NULL",
    [teamId, userId],
  );
  return result.rowCount === 1;
}

// Ekip sekmesi ve ekip görevleri yalnızca aktif üyelere açıktır.
export async function isTeamMember(userId: string, teamId: string): Promise<boolean> {
  const result = await query(
    "SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2 AND ended_at IS NULL",
    [teamId, userId],
  );
  return result.rowCount === 1;
}

// Ekip sayfası (görevler ve sohbet) okunabilir: aktif üyeler ve yönetici (salt okuma).
export async function canReadTeamPage(user: { id: string; isAdmin: boolean }, teamId: string): Promise<boolean> {
  return user.isAdmin || (await isTeamMember(user.id, teamId));
}

// Ekip sohbetine yalnızca o ekibin aktif üyeleri yazabilir. Yönetici yalnızca okur.
export async function canPostTeamMessage(userId: string, teamId: string): Promise<boolean> {
  return isTeamMember(userId, teamId);
}

// Mesajı düzenleme ve silme yalnızca yazarına açıktır; yazar ekipten ayrıldıysa yapamaz.
export async function canChangeTeamMessage(userId: string, teamId: string, authorId: string): Promise<boolean> {
  return authorId === userId && (await isTeamMember(userId, teamId));
}

// Yönetici uçları yalnızca admin kullanıcıya açıktır. requireAuth'tan sonra kullanılmalıdır.
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user?.isAdmin) {
    res.status(403).json({ error: "Bu işlem için yönetici yetkisi gerekiyor." });
    return;
  }
  next();
}
