import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  addTaskComment,
  assignTask,
  claimTask,
  deleteTask,
  getTask,
  listMemberCities,
  listUsers,
  releaseTask,
  removeTaskAssignment,
  supportTask,
  updateTask,
  type Project,
  type TaskDetail as TaskDetailData,
  type TaskPatch,
  type TaskStatus,
  type Team,
} from '../api';
import { formatDateOnly, formatDateTime, historyLabel, STATUS_LABELS } from '../format';
import { useLoad } from '../useLoad';
import { CitySelect } from './CitySelect';
import { useConfirm } from './useConfirm';
import { ParentTaskSelect } from './ParentTaskSelect';
import { Sheet } from './Sheet';
import { Spinner } from './Spinner';
import { TaskBadges } from './TaskCard';
import { TaskForm } from './TaskForm';

const STATUS_OPTIONS: TaskStatus[] = ['planning', 'in_progress', 'nearly_done', 'done'];

type Props = {
  taskId: string;
  currentUserId: string;
  isAdmin: boolean;
  teams: Team[];
  projects: Project[];
  onClose: () => void;
  canGoBack: boolean;
  onBack: () => void;
  onOpenTask: (taskId: string) => void;
  onChanged: () => void;
};

export function TaskDetail({
  taskId,
  currentUserId,
  isAdmin,
  teams,
  projects,
  onClose,
  canGoBack,
  onBack,
  onOpenTask,
  onChanged,
}: Props) {
  const [version, setVersion] = useState(0);
  const [assignOpen, setAssignOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editingDirty, setEditingDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [addingSubtask, setAddingSubtask] = useState(false);
  const { data: task, error, loading } = useLoad(() => getTask(taskId), `${taskId}:${version}`);
  const { data: users, error: usersError } = useLoad(() => listUsers(), String(assignOpen));
  const menuRef = useRef<HTMLDivElement>(null);
  const { confirm, confirmDialog } = useConfirm();

  // Menü, dışarı tıklanınca veya Escape ile kapanır.
  useEffect(() => {
    if (!menuOpen) return;
    function handlePointerDown(event: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      // Yakalama aşamasında dinlenir; Escape yalnızca menüyü kapatır, detay penceresini kapatmaz.
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      event.stopPropagation();
    }
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [menuOpen]);

  // Katkı, destek, bırakma ve başkasını çıkarma işlemleri onaylandıktan sonra çalışır.
  async function confirmAndRun(message: string, action: () => Promise<unknown>, confirmLabel = 'Onayla') {
    const confirmed = await confirm({
      title: 'İşlemi onayla',
      message,
      confirmLabel,
      danger: ['Bırak', 'Çıkar', 'Görevi sil'].includes(confirmLabel),
    });
    if (confirmed) void runAction(action);
  }

  async function runAction(action: () => Promise<unknown>) {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      setVersion((value) => value + 1);
      onChanged();
      return true;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'İşlem tamamlanamadı. Tekrar deneyin.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = commentText.trim();
    if (!text) return;
    if (await runAction(() => addTaskComment(taskId, text))) {
      setCommentText('');
    }
  }

  async function confirmTaskNavigation() {
    if (!editingDirty && commentText.trim() === '') return true;
    return confirm({
        title: 'Değişiklikler kaybolacak',
        message: 'Kaydedilmemiş değişiklikleriniz var. Başka bir işe geçmek istediğinize emin misiniz?',
        confirmLabel: 'Devam et',
        danger: true,
      });
  }

  async function handleBack() {
    if (!(await confirmTaskNavigation())) return;
    onBack();
  }

  async function handleOpenTask(nextTaskId: string) {
    if (!(await confirmTaskNavigation())) return;
    onOpenTask(nextTaskId);
  }

  const isDone = task?.status === 'done';
  const owners = task?.assignments.filter((a) => a.role === 'owner') ?? [];
  const supporters = task?.assignments.filter((a) => a.role === 'support') ?? [];
  const isOwnerMine = owners.some((a) => a.userId === currentUserId);
  const isSupporterMine = supporters.some((a) => a.userId === currentUserId);

  return (
    <>
    <Sheet
      title={task?.title ?? 'Görev'}
      onClose={onClose}
      backAction={canGoBack ? () => void handleBack() : undefined}
      dirty={editingDirty || commentText.trim() !== ''}
    >
      {loading && <Spinner label="Görev yükleniyor" />}
      {!loading && error && <p role="alert" className="text-red-700">{error}</p>}

      {task && (
        <div className="space-y-5">
          {canGoBack && (
            <button
              type="button"
              onClick={() => void handleBack()}
              className="rounded-md px-2 py-1 text-sm font-medium text-teal-800 hover:bg-teal-50"
            >
              ← Önceki işe dön
            </button>
          )}
          <div className="flex items-start justify-between gap-2">
            <TaskBadges task={task} />
            {!isDone && (
              <div ref={menuRef} className="relative shrink-0">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-label="Görev işlemleri"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((open) => !open)}
                  className="rounded-md px-3 py-1 text-xl leading-none text-slate-700 hover:bg-slate-100"
                >
                  ⋮
                </button>
                {menuOpen && (
                  <ul
                    role="menu"
                    className="absolute right-0 z-10 mt-1 w-56 overflow-hidden rounded-md bg-white text-sm shadow-lg ring-1 ring-slate-200"
                  >
                    <li>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          setEditing(true);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-slate-100"
                      >
                        Düzenle
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        role="menuitem"
                        aria-expanded={assignOpen}
                        onClick={() => {
                          setMenuOpen(false);
                          setAssignOpen((open) => !open);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-slate-100"
                      >
                        Başkasına ata
                      </button>
                    </li>
                    {(isOwnerMine || isSupporterMine) && (
                      <li>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={busy}
                          onClick={() => {
                            setMenuOpen(false);
                            void confirmAndRun(
                              'Bu işten ayrılacaksınız. İşin başka bir sorumlusu varsa devam eder, yoksa kişi arayan işlere dönebilir.',
                              () => releaseTask(taskId),
                              'Bırak',
                            );
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-slate-100 disabled:opacity-50"
                        >
                          Bırakmak durumundayım
                        </button>
                      </li>
                    )}
                    {isAdmin && task.assignments.length > 0 && (
                      <li>
                        <button
                          type="button"
                          role="menuitem"
                          aria-expanded={removeOpen}
                          onClick={() => {
                            setMenuOpen(false);
                            setRemoveOpen((open) => !open);
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-slate-100"
                        >
                          Kişi çıkar
                        </button>
                      </li>
                    )}
                    {task.subtasks.length === 0 && (
                      <li>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={busy}
                          onClick={() => {
                            setMenuOpen(false);
                            void confirmAndRun(
                              `“${task.title}” listelerden gizlenecek. Geçmişi ve atama kayıtları korunacak.`,
                              async () => {
                                await deleteTask(taskId);
                                onClose();
                              },
                              'Görevi sil',
                            );
                          }}
                          className="w-full px-3 py-2 text-left text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          Görevi sil
                        </button>
                      </li>
                    )}
                  </ul>
                )}
              </div>
            )}
          </div>

          {!editing && task.description && <p className="whitespace-pre-wrap text-slate-800">{task.description}</p>}

          {editing ? (
            <TaskEditForm
              task={task}
              teams={teams}
              projects={projects}
              ownerCount={owners.length}
              disabled={busy}
              onCancel={() => {
                setEditing(false);
                setEditingDirty(false);
              }}
              onDirtyChange={setEditingDirty}
              onSave={async (patch) => {
                if (await runAction(() => updateTask(taskId, patch))) {
                  setEditing(false);
                  setEditingDirty(false);
                }
              }}
            />
          ) : (
            <div className="space-y-1 text-sm text-slate-700">
              <p className="font-medium text-slate-900">
                Katkı Sağlarım: {owners.length}/{task.estimatedPeople}
              </p>
              {owners.map((a) => (
                <p key={a.userId} className="pl-3">
                  {a.name}
                </p>
              ))}
              <p className="pt-2 font-medium text-slate-900">Destek atabilirim: {supporters.length}</p>
              {supporters.map((a) => (
                <p key={a.userId} className="pl-3">
                  {a.name}
                </p>
              ))}
              {task.dueDate && <p className="pt-2">Son tarih: {formatDateOnly(task.dueDate)}</p>}
              <p className="pt-2">Son hareket: {formatDateTime(task.lastActivityAt)}</p>
            </div>
          )}

          {!isDone && (
            <div className="flex flex-wrap gap-2">
              {!isOwnerMine && task.canJoin && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void confirmAndRun(
                      'Bu işte sorumlu kişiler arasına katılmak istediğinize emin misiniz?',
                      () => claimTask(taskId),
                    )
                  }
                  className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  Katkı sağlarım
                </button>
              )}
              {!isSupporterMine && !isOwnerMine && task.canJoin && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void confirmAndRun(
                      'Bu işin destekçileri arasına katılmak istediğinize emin misiniz?',
                      () => supportTask(taskId),
                    )
                  }
                  className="rounded-md bg-slate-100 px-4 py-2 text-sm font-medium text-slate-800 disabled:opacity-50"
                >
                  Destek atabilirim
                </button>
              )}
            </div>
          )}
          {!isDone && !task.canJoin && (
            <p className="text-sm text-slate-600">Bu işe katılmak için ekip ve şehir koşullarını sağlamalısınız.</p>
          )}

          {assignOpen && !isDone && (
            <section aria-label="Kişi seç" className="rounded-xl border border-slate-200 p-3">
              <h3 className="mb-2 text-sm font-semibold text-slate-900">Kime atansın?</h3>
              {usersError && <p role="alert" className="text-sm text-red-700">{usersError}</p>}
              <ul className="grid grid-cols-2 gap-2">
                {(users ?? []).map((user) => (
                  <li key={user.id}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const confirmed = await confirm({
                          title: 'Görevi ata',
                          message: `${user.name}, bu göreve sorumlu olarak atanacak ve işi "İşlerim" listesinde görecek.`,
                          confirmLabel: 'Ata',
                        });
                        if (confirmed) {
                          const succeeded = await runAction(() => assignTask(taskId, user.id));
                          if (succeeded) setAssignOpen(false);
                        }
                      }}
                      className="w-full rounded-md bg-white px-3 py-2 text-left text-sm ring-1 ring-slate-200 disabled:opacity-50"
                    >
                      {user.name}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {removeOpen && isAdmin && !isDone && (
            <section aria-label="Kişi çıkar" className="rounded-xl border border-slate-200 p-3">
              <h3 className="mb-2 text-sm font-semibold text-slate-900">Bu işten kim çıkarılsın?</h3>
              <ul className="space-y-2">
                {task.assignments.map((assignment) => (
                  <li key={assignment.userId} className="flex items-center justify-between gap-2 text-sm">
                    <span className="text-slate-800">
                      {assignment.name}
                      <span className="text-slate-500">
                        {' · '}
                        {assignment.role === 'owner' ? 'Sorumlu' : 'Destek'}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void confirmAndRun(
                          `${assignment.name} bu işten çıkarılacak. İşi sürdürme sorumluluğu kaldırılacak.`,
                          async () => {
                            await removeTaskAssignment(taskId, assignment.userId);
                            setRemoveOpen(false);
                          },
                          'Çıkar',
                        )
                      }
                      className="rounded-md bg-white px-3 py-1.5 text-sm ring-1 ring-slate-200 disabled:opacity-50"
                    >
                      Çıkar
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}

          <section aria-label="Alt işler" className="rounded-xl border border-slate-200 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="font-semibold text-slate-900">
                Alt işler
                {task.subtasks.length > 0 && (
                  <span className="ml-2 text-sm font-normal text-slate-600">
                    {task.subtasks.filter((subtask) => subtask.status === 'done').length}/{task.subtasks.length} bitti
                  </span>
                )}
              </h3>
              {!isDone && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setAddingSubtask(true)}
                  className="rounded-md bg-slate-100 px-3 py-1 text-sm font-medium text-slate-800 disabled:opacity-50"
                >
                  + Alt iş ekle
                </button>
              )}
            </div>
            {task.subtasks.length === 0 && <p className="text-sm text-slate-500">Henüz alt iş yok.</p>}
            <ul className="space-y-1">
              {task.subtasks.map((subtask) => (
                <li key={subtask.id}>
                  <button
                    type="button"
                    onClick={() => void handleOpenTask(subtask.id)}
                    aria-label={`Alt işi aç: ${subtask.title}`}
                    className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-sm text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-teal-700"
                  >
                    <span className="min-w-0 truncate">{subtask.title}</span>
                    <span className="shrink-0 text-xs text-slate-500">{STATUS_LABELS[subtask.status]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="Yorumlar">
            <h3 className="mb-2 font-semibold text-slate-900">Yorumlar</h3>
            {task.comments.length === 0 && <p className="text-sm text-slate-500">Henüz yorum yok.</p>}
            <ul className="space-y-3">
              {task.comments.map((comment) => (
                <li key={comment.id} className="rounded-lg bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">
                    {comment.author_name} · {formatDateTime(comment.created_at)}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{comment.body}</p>
                </li>
              ))}
            </ul>
            <form onSubmit={handleComment} className="mt-3 space-y-2">
              <textarea
                aria-label="Yorum"
                value={commentText}
                onChange={(event) => setCommentText(event.target.value)}
                maxLength={2000}
                rows={3}
                placeholder="Yorum yazın"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={busy || commentText.trim() === ''}
                className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                Yorum ekle
              </button>
            </form>
          </section>

          <details className="text-sm">
            <summary className="cursor-pointer font-semibold text-slate-900">Geçmiş</summary>
            <ul className="mt-2 space-y-1 text-slate-600">
              {task.history.map((entry, index) => (
                <li key={index}>
                  {formatDateTime(entry.created_at)} · {entry.actor_name} · {historyLabel(entry.field)}
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}
    </Sheet>
    {addingSubtask && task && (
      <TaskForm
        teams={teams}
        projects={projects}
        parentTask={{ id: task.id, title: task.title, projectId: task.projectId }}
        onCreated={() => {
          setAddingSubtask(false);
          setVersion((value) => value + 1);
          onChanged();
        }}
        onClose={() => setAddingSubtask(false)}
      />
    )}
    {confirmDialog}
    </>
  );
}

type TaskEditFormProps = {
  task: TaskDetailData;
  teams: Team[];
  projects: Project[];
  ownerCount: number;
  disabled: boolean;
  onSave: (patch: TaskPatch) => Promise<void>;
  onCancel: () => void;
  onDirtyChange: (dirty: boolean) => void;
};

// Görev alanlarını yerinde düzenler. Üst bileşen düzenleme modunu açıp kapatır; ayrı pencere açılmaz.
// Mevcut faaliyet ya da ekip kullanıcının listesinde yoksa seçeneklere eklenir; aksi halde kaydederken sessizce silinirdi.
function TaskEditForm({ task, teams, projects, ownerCount, disabled, onSave, onCancel, onDirtyChange }: TaskEditFormProps) {
  const { data: cities, error: citiesError, loading: citiesLoading } = useLoad(listMemberCities, 'member-cities');
  const { confirm, confirmDialog } = useConfirm();
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? '');
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [projectId, setProjectId] = useState(task.projectId ?? '');
  const [parentTaskId, setParentTaskId] = useState(task.parentTaskId ?? '');
  const [teamId, setTeamId] = useState(task.teamId ?? '');
  const [teamOnly, setTeamOnly] = useState(task.teamOnly);
  const [cityOnly, setCityOnly] = useState(task.city !== null);
  const [city, setCity] = useState(task.city ?? '');
  // Alt işin faaliyet ve ekibi üst işten gelir; bu alanlar düzenlenmez.
  const isSubtask = Boolean(task.parentTaskId);
  const [estimate, setEstimate] = useState(String(task.estimatedPeople));
  const [dueDate, setDueDate] = useState(task.dueDate ?? '');
  const [pendingPatch, setPendingPatch] = useState<TaskPatch | null>(null);
  const parsedEstimate = Number(estimate);
  const estimateValid =
    Number.isInteger(parsedEstimate) && parsedEstimate >= 1 && parsedEstimate <= 50 && parsedEstimate >= ownerCount;
  const valid = title.trim() !== '' && estimateValid
    && (Boolean(parentTaskId) || !cityOnly || (city !== '' && !citiesLoading && !citiesError));
  const dirty =
    title !== task.title ||
    description !== (task.description ?? '') ||
    status !== task.status ||
    projectId !== (task.projectId ?? '') ||
    parentTaskId !== (task.parentTaskId ?? '') ||
    teamId !== (task.teamId ?? '') ||
    teamOnly !== task.teamOnly ||
    cityOnly !== (task.city !== null) ||
    city !== (task.city ?? '') ||
    estimate !== String(task.estimatedPeople) ||
    dueDate !== (task.dueDate ?? '');

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const projectOptions =
    task.projectId && task.projectName && !projects.some((p) => p.id === task.projectId)
      ? [{ id: task.projectId, name: task.projectName }, ...projects]
      : projects;
  const teamOptions =
    task.teamId && task.teamName && !teams.some((t) => t.id === task.teamId)
      ? [{ id: task.teamId, name: task.teamName }, ...teams]
      : teams;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) return;
    const confirmed = await confirm({
      title: 'Değişiklikleri kaydet',
      message: 'Bu görevin bilgileri değiştirilecek ve hareket geçmişe eklenecek.',
      confirmLabel: 'Kaydet',
    });
    if (!confirmed) return;
    const patch: TaskPatch = {
      title: title.trim(),
      description: description.trim() || null,
      status,
      estimatedPeople: parsedEstimate,
      dueDate: dueDate || null,
      projectId: projectId || null,
      parentTaskId: projectId && parentTaskId ? parentTaskId : null,
      teamId: teamId || null,
      teamOnly: teamOnly && teamId !== '',
      city: cityOnly ? city || null : null,
    };
    if (task.status !== 'done' && status === 'done' && task.subtasks.length > 0) {
      setPendingPatch(patch);
    } else {
      void onSave(patch);
    }
  }

  return (
    <>
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3">
      <fieldset disabled={disabled || pendingPatch !== null} className="space-y-3">
      <label className="block text-sm font-medium text-slate-800">
        Başlık
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={200}
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
        />
      </label>
      <label className="block text-sm font-medium text-slate-800">
        Durum
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value as TaskStatus)}
          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base"
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {STATUS_LABELS[option]}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium text-slate-800">
        Açıklama (isteğe bağlı)
        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={5000}
          rows={4}
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
        />
      </label>
      {projectOptions.length > 0 && !isSubtask && (
        <label className="block text-sm font-medium text-slate-800">
          Faaliyet (isteğe bağlı)
          <select
            value={projectId}
            onChange={(event) => {
              setProjectId(event.target.value);
              // Üst iş farklı faaliyette kalamaz; faaliyet değişince seçim sıfırlanır, özgün faaliyete dönülürse geri gelir.
              setParentTaskId(event.target.value === (task.projectId ?? '') ? (task.parentTaskId ?? '') : '');
            }}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base"
          >
            <option value="">Faaliyet yok</option>
            {projectOptions.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {projectId !== '' && (
        <ParentTaskSelect
          projectId={projectId}
          value={parentTaskId}
          excludeTaskId={task.id}
          current={task.parentTaskId && task.parentTitle ? { id: task.parentTaskId, title: task.parentTitle } : null}
          onChange={setParentTaskId}
        />
      )}
      {isSubtask && (
        <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">
          Faaliyet, ekip ve şehir kısıtı üst işten otomatik alınır.
        </p>
      )}
      {!isSubtask && (
        <label className="block text-sm font-medium text-slate-800">
          Ekip
          <select
            value={teamId}
            onChange={(event) => {
              setTeamId(event.target.value);
              if (!event.target.value) setTeamOnly(false);
            }}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base"
          >
            <option value="">Ekip yok</option>
            {teamOptions.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block text-sm font-medium text-slate-800">
        Tahmini Gerekli Kişi Sayısı
        <input
          type="number"
          inputMode="numeric"
          min={Math.max(1, ownerCount)}
          max={50}
          value={estimate}
          onChange={(event) => setEstimate(event.target.value)}
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
        />
        <span className="mt-1 block text-xs font-normal text-slate-500">
          En az {Math.max(1, ownerCount)} kişi olmalı (şu an {ownerCount} katkı sağlıyor).
        </span>
      </label>
      <label className="block text-sm font-medium text-slate-800">
        Son tarih (isteğe bağlı)
        <input
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
        />
      </label>
      {!isSubtask && (
        <label className="flex items-center gap-3 rounded-md bg-slate-50 px-3 py-2 text-sm">
          <input
            type="checkbox"
            checked={teamOnly}
            disabled={teamId === ''}
            onChange={(event) => setTeamOnly(event.target.checked)}
            className="h-4 w-4 accent-teal-700"
          />
          <span>
            <span className="block font-medium text-slate-900">Ekibe özel</span>
            <span className="text-slate-500">
              {teamId === '' ? 'Bir ekip seçin' : 'Yalnızca bu ekibin üyeleri katılabilir'}
            </span>
          </span>
        </label>
      )}
      {parentTaskId ? (
        <p className="text-sm text-slate-600">Şehir kısıtı üst işten alınır.</p>
      ) : (
        <div className="space-y-2">
          <label className="flex items-center gap-3 rounded-md bg-slate-50 px-3 py-2 text-sm">
            <input type="checkbox" checked={cityOnly} onChange={(event) => setCityOnly(event.target.checked)} className="h-4 w-4 accent-teal-700" />
            <span>
              <span className="block font-medium text-slate-900">Şehre özel</span>
              <span className="text-slate-500">Herkes görür, yalnızca seçilen şehirdeki üyeler katılabilir.</span>
            </span>
          </label>
          {cityOnly && (
            <label className="block text-sm font-medium text-slate-800">
              Şehir
              <CitySelect value={city} onChange={setCity} cities={cities ?? []} showUnavailableValue disabled={citiesLoading || Boolean(citiesError)} required emptyLabel="Şehir seçin" className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base" />
            </label>
          )}
          {cityOnly && citiesError && <p role="alert" className="text-sm text-red-700">Şehirler yüklenemedi: {citiesError}</p>}
          {cityOnly && !citiesLoading && !citiesError && cities?.length === 0 && !city && (
            <p className="text-sm text-slate-600">Henüz üye şehri yok. Önce bir üyenin şehir bilgisini düzenleyin.</p>
          )}
        </div>
      )}
      </fieldset>
      {pendingPatch ? (
        <div role="group" aria-labelledby="complete-subtasks-question" className="space-y-3 rounded-md bg-slate-50 p-3">
          <p id="complete-subtasks-question" className="text-sm font-medium text-slate-900">
            Tüm alt işler ve onların alt işleri de bitti olarak işaretlensin mi?
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={disabled} onClick={() => { setPendingPatch(null); void onSave({ ...pendingPatch, completeSubtasks: true }); }} className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
              Evet, hepsini tamamla
            </button>
            <button type="button" disabled={disabled} onClick={() => { setPendingPatch(null); void onSave(pendingPatch); }} className="rounded-md bg-white px-4 py-2 text-sm font-medium text-slate-800 ring-1 ring-slate-200 disabled:opacity-50">
              Hayır, yalnızca bu işi tamamla
            </button>
            <button type="button" disabled={disabled} onClick={() => setPendingPatch(null)} className="rounded-md px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50">
              Vazgeç
            </button>
          </div>
        </div>
      ) : (
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={disabled || !valid}
          className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Kaydet
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={onCancel}
          className="rounded-md bg-slate-100 px-4 py-2 text-sm font-medium text-slate-800 disabled:opacity-50"
        >
          Vazgeç
        </button>
      </div>
      )}
    </form>
    {confirmDialog}
    </>
  );
}
