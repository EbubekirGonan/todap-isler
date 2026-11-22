import { Router, type Request } from "express";
import { requireAuth } from "../auth/session.js";
import { HttpError } from "../http-error.js";
import {
  asObject,
  parseBoolean,
  parseId,
  parseOptionalDate,
  parseOptionalId,
  parseOptionalChoice,
  parseOptionalText,
  parseRequiredText,
} from "../validation.js";
import { CITIES } from "../users/cities.js";
import { requireAdmin, type TaskScope } from "../policy/visibility.js";
import {
  addComment,
  assignTask,
  claimTask,
  createTask,
  deleteTask,
  getTask,
  listTasks,
  releaseTask,
  removeTaskAssignments,
  supportTask,
  updateTask,
  type TaskFilters,
  type TaskPatch,
  type TaskStatus,
} from "./service.js";

export const tasksRouter = Router();

tasksRouter.use(requireAuth);

const TASK_STATUSES: TaskStatus[] = ["planning", "in_progress", "nearly_done", "done"];
const SCOPES: TaskScope[] = ["all", "public", "mine-team"];
const MAX_ESTIMATED_PEOPLE = 50;

function currentUserId(req: Request): string {
  if (!req.user) {
    throw new HttpError(401, "Giriş yapmanız gerekiyor.");
  }
  return req.user.id;
}

function parseStatus(value: unknown): TaskStatus {
  if (typeof value !== "string" || !TASK_STATUSES.includes(value as TaskStatus)) {
    throw new HttpError(400, "Geçersiz durum.");
  }
  return value as TaskStatus;
}

// Boş ya da eksik değer 1 kişi anlamına gelir.
function parseEstimatedPeople(value: unknown): number {
  if (value === undefined || value === null || value === "") {
    return 1;
  }
  const count = typeof value === "string" ? Number(value.trim()) : value;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > MAX_ESTIMATED_PEOPLE) {
    throw new HttpError(400, `Tahmini gerekli kişi sayısı 1 ile ${MAX_ESTIMATED_PEOPLE} arasında bir tam sayı olmalıdır.`);
  }
  return count;
}

function parseFlag(value: unknown): boolean {
  return value === "true" || value === "1";
}

function parseSort(value: unknown): "due" | "changed" {
  if (value === undefined) return "due";
  if (value !== "due" && value !== "changed") {
    throw new HttpError(400, "Geçersiz sıralama.");
  }
  return value;
}

function parseFilters(view: TaskFilters["view"], query: Request["query"]): TaskFilters {
  // Havuz varsayılan olarak yalnızca herkese açık görevleri gösterir.
  const scope = query.scope ?? (view === "pool" ? "public" : "all");
  if (typeof scope !== "string" || !SCOPES.includes(scope as TaskScope)) {
    throw new HttpError(400, "Geçersiz kapsam.");
  }

  const filters: TaskFilters = {
    view,
    scope: scope as TaskScope,
    includeDone: parseFlag(query.includeDone),
    seeking: parseFlag(query.seeking),
    sort: parseSort(query.sort),
    overdue: parseFlag(query.overdue),
    search: parseOptionalText(query.search, "Arama", 100) ?? undefined,
  };
  if (query.status !== undefined) {
    filters.status = parseStatus(query.status);
  }
  if (query.projectId !== undefined) {
    filters.projectId = parseId(query.projectId, "Geçersiz proje.");
  }
  return filters;
}

// Sabit yollar (mine, pool) :id yolundan önce tanımlanmalıdır.
tasksRouter.get("/mine", async (req, res) => {
  const tasks = await listTasks(currentUserId(req), parseFilters("mine", req.query));
  res.json({ tasks });
});

tasksRouter.get("/pool", async (req, res) => {
  const tasks = await listTasks(currentUserId(req), parseFilters("pool", req.query));
  res.json({ tasks });
});

tasksRouter.get("/", async (req, res) => {
  const tasks = await listTasks(currentUserId(req), parseFilters("all", req.query));
  res.json({ tasks });
});

tasksRouter.post("/", async (req, res) => {
  const body = asObject(req.body);
  const id = await createTask(currentUserId(req), {
    title: parseRequiredText(body.title, "Başlık", 200),
    description: parseOptionalText(body.description, "Açıklama", 5000),
    projectId: parseOptionalId(body.projectId, "Geçersiz proje."),
    teamId: parseOptionalId(body.teamId, "Geçersiz ekip."),
    parentTaskId: parseOptionalId(body.parentTaskId, "Geçersiz üst iş."),
    dueDate: parseOptionalDate(body.dueDate, "Son tarih"),
    targetDate: parseOptionalDate(body.targetDate, "Ara hedef tarihi"),
    estimatedPeople: parseEstimatedPeople(body.estimatedPeople),
    teamOnly: body.teamOnly === undefined ? false : parseBoolean(body.teamOnly, "Ekibe özel"),
    city: parseOptionalChoice(body.city, "Şehir", CITIES),
  });
  res.status(201).json({ id });
});

tasksRouter.get("/:id", async (req, res) => {
  const task = await getTask(currentUserId(req), parseId(req.params.id, "Geçersiz görev kimliği."));
  if (!task) {
    throw new HttpError(404, "Görev bulunamadı.");
  }
  res.json({ task });
});

// Yalnızca gövdede gelen alanlar güncellenir.
function parsePatch(body: Record<string, unknown>): TaskPatch {
  const patch: TaskPatch = {};
  if ("title" in body) {
    patch.title = parseRequiredText(body.title, "Başlık", 200);
  }
  if ("description" in body) {
    patch.description = parseOptionalText(body.description, "Açıklama", 5000);
  }
  if ("status" in body) {
    patch.status = parseStatus(body.status);
  }
  if ("completeSubtasks" in body) {
    patch.completeSubtasks = parseBoolean(body.completeSubtasks, "Alt işleri tamamlama");
    if (patch.completeSubtasks && patch.status !== "done") {
      throw new HttpError(400, "Alt işleri tamamlamak için işin durumu bitti olmalıdır.");
    }
  }
  if ("dueDate" in body) {
    patch.dueDate = parseOptionalDate(body.dueDate, "Son tarih");
  }
  if ("targetDate" in body) {
    patch.targetDate = parseOptionalDate(body.targetDate, "Ara hedef tarihi");
  }
  if ("estimatedPeople" in body) {
    patch.estimatedPeople = parseEstimatedPeople(body.estimatedPeople);
  }
  if ("teamOnly" in body) {
    patch.teamOnly = parseBoolean(body.teamOnly, "Ekibe özel");
  }
  if ("city" in body) {
    patch.city = parseOptionalChoice(body.city, "Şehir", CITIES);
  }
  if ("teamId" in body) {
    patch.teamId = parseOptionalId(body.teamId, "Geçersiz ekip.");
  }
  if ("projectId" in body) {
    patch.projectId = parseOptionalId(body.projectId, "Geçersiz proje.");
  }
  if ("parentTaskId" in body) {
    patch.parentTaskId = parseOptionalId(body.parentTaskId, "Geçersiz üst iş.");
  }
  return patch;
}

tasksRouter.patch("/:id", async (req, res) => {
  const body = asObject(req.body);
  await updateTask(currentUserId(req), parseId(req.params.id, "Geçersiz görev kimliği."), parsePatch(body));
  res.json({ ok: true });
});

tasksRouter.delete("/:id", async (req, res) => {
  await deleteTask(currentUserId(req), parseId(req.params.id, "Geçersiz görev kimliği."));
  res.status(204).end();
});

tasksRouter.post("/:id/claim", async (req, res) => {
  await claimTask(currentUserId(req), parseId(req.params.id, "Geçersiz görev kimliği."));
  res.json({ ok: true });
});

tasksRouter.post("/:id/release", async (req, res) => {
  await releaseTask(currentUserId(req), parseId(req.params.id, "Geçersiz görev kimliği."));
  res.json({ ok: true });
});

// Yalnızca yönetici: görevdeki bir kişinin üstlenmesini kaldırır.
tasksRouter.delete("/:id/assignments/:userId", requireAdmin, async (req, res) => {
  await removeTaskAssignments(
    currentUserId(req),
    parseId(req.params.id, "Geçersiz görev kimliği."),
    parseId(req.params.userId, "Geçersiz kişi."),
  );
  res.status(204).end();
});

tasksRouter.post("/:id/support", async (req, res) => {
  await supportTask(currentUserId(req), parseId(req.params.id, "Geçersiz görev kimliği."));
  res.json({ ok: true });
});

tasksRouter.post("/:id/assign", async (req, res) => {
  const body = asObject(req.body);
  const targetUserId = parseId(body.userId, "Geçersiz kişi.");
  await assignTask(currentUserId(req), parseId(req.params.id, "Geçersiz görev kimliği."), targetUserId);
  res.json({ ok: true });
});

tasksRouter.post("/:id/comments", async (req, res) => {
  const body = asObject(req.body);
  const text = parseRequiredText(body.body, "Yorum", 2000);
  await addComment(currentUserId(req), parseId(req.params.id, "Geçersiz görev kimliği."), text);
  res.status(201).json({ ok: true });
});
