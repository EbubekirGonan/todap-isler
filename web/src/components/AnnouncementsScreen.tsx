import { useState, type FormEvent } from 'react';
import {
  archiveAnnouncement,
  createAnnouncement,
  createAnnouncementComment,
  deleteAnnouncement,
  deleteAnnouncementComment,
  getAnnouncement,
  listAnnouncements,
  restoreAnnouncement,
  updateAnnouncement,
  updateAnnouncementComment,
  type Announcement,
  type AnnouncementComment,
  type AnnouncementInput,
  type AnnouncementSummary,
} from '../api';
import { useLoad } from '../useLoad';
import { Sheet } from './Sheet';
import { Spinner } from './Spinner';

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Istanbul',
  }).format(new Date(value));
}

function formatDateOnly(value: string): string {
  return new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`));
}

export function AnnouncementsScreen({ isAdmin }: { isAdmin: boolean }) {
  const [version, setVersion] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [archive, setArchive] = useState(false);
  const [creating, setCreating] = useState(false);
  const { data, error, loading } = useLoad(
    () => listAnnouncements(archive),
    `announcements:${archive}:${version}`,
  );

  if (selectedId) {
    return (
      <AnnouncementDetailScreen
        key={selectedId}
        id={selectedId}
        isAdmin={isAdmin}
        onBack={() => setSelectedId(null)}
        onChanged={() => setVersion((current) => current + 1)}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Duyurular</h1>
          <p className="mt-1 text-sm text-slate-600">Dernekten haberleri ve önemli bilgilendirmeleri takip edin.</p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="shrink-0 rounded-lg bg-rose-700 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-800"
          >
            + Duyuru ekle
          </button>
        )}
      </div>

      <div className="flex gap-2" role="tablist" aria-label="Duyuru listesi">
        <button
          type="button"
          role="tab"
          aria-selected={!archive}
          onClick={() => setArchive(false)}
          className={`rounded-full px-3 py-1.5 text-sm font-medium ${!archive ? 'bg-rose-700 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-300'}`}
        >
          Güncel
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={archive}
          onClick={() => setArchive(true)}
          className={`rounded-full px-3 py-1.5 text-sm font-medium ${archive ? 'bg-rose-700 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-300'}`}
        >
          Arşiv
        </button>
      </div>

      {loading ? <Spinner /> : error ? (
        <p role="alert" className="text-red-700">{error}</p>
      ) : !data || data.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
          {archive ? 'Arşivde duyuru yok.' : 'Henüz duyuru yok.'}
        </p>
      ) : (
        <ul className="space-y-3">
          {data.map((announcement) => (
            <li key={announcement.id}>
              <AnnouncementCard announcement={announcement} onOpen={() => setSelectedId(announcement.id)} />
            </li>
          ))}
        </ul>
      )}

      {creating && (
        <AnnouncementForm
          onClose={() => setCreating(false)}
          onSaved={(id) => {
            setCreating(false);
            setArchive(false);
            setSelectedId(id);
            setVersion((current) => current + 1);
          }}
        />
      )}
    </div>
  );
}

function AnnouncementCard({
  announcement,
  onOpen,
}: {
  announcement: AnnouncementSummary;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-rose-300 hover:shadow"
    >
      <span className="flex items-start justify-between gap-3">
        <span className="font-semibold text-slate-900">{announcement.title}</span>
        {announcement.isPinned && (
          <span className="shrink-0 rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-900">Sabitlendi</span>
        )}
      </span>
      <span className="mt-2 block line-clamp-3 whitespace-pre-wrap text-sm text-slate-700">{announcement.body}</span>
      <span className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
        <span>{announcement.createdBy}</span>
        <span>{announcement.commentCount} yorum</span>
        {announcement.endsOn && <span>Yayın sonu: {formatDateOnly(announcement.endsOn)}</span>}
        {announcement.isExpired && <span>Süresi doldu</span>}
        {announcement.archivedAt && <span>Arşivlendi</span>}
      </span>
    </button>
  );
}

function AnnouncementForm({
  announcement,
  onClose,
  onSaved,
}: {
  announcement?: Announcement;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [title, setTitle] = useState(announcement?.title ?? '');
  const [body, setBody] = useState(announcement?.body ?? '');
  const [endsOn, setEndsOn] = useState(announcement?.endsOn ?? '');
  const [isPinned, setIsPinned] = useState(announcement?.isPinned ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = title !== (announcement?.title ?? '')
    || body !== (announcement?.body ?? '')
    || endsOn !== (announcement?.endsOn ?? '')
    || isPinned !== (announcement?.isPinned ?? false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input: AnnouncementInput = {
      title: title.trim(),
      body: body.trim(),
      endsOn: endsOn || null,
      isPinned,
    };
    setBusy(true);
    setError(null);
    try {
      if (announcement) {
        await updateAnnouncement(announcement.id, input);
        onSaved(announcement.id);
      } else {
        const created = await createAnnouncement(input);
        onSaved(created.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Duyuru kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title={announcement ? 'Duyuruyu düzenle' : 'Yeni duyuru'} onClose={onClose} dirty={dirty}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block text-sm font-medium text-slate-800">
          Başlık
          <input
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            required
            autoFocus
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
          />
        </label>
        <label className="block text-sm font-medium text-slate-800">
          Duyuru metni
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={10000}
            rows={7}
            required
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
          />
        </label>
        <label className="block text-sm font-medium text-slate-800">
          Yayın bitiş tarihi (isteğe bağlı)
          <input
            type="date"
            value={endsOn}
            onChange={(event) => setEndsOn(event.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
          />
        </label>
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={isPinned}
            onChange={(event) => setIsPinned(event.target.checked)}
            className="mt-0.5 size-4 accent-rose-700"
          />
          <span>Duyuruyu güncel listede sabitle</span>
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-md bg-rose-700 px-4 py-3 font-medium text-white disabled:opacity-50"
        >
          {busy ? 'Kaydediliyor…' : 'Duyuruyu kaydet'}
        </button>
      </form>
    </Sheet>
  );
}

function AnnouncementDetailScreen({
  id,
  isAdmin,
  onBack,
  onChanged,
}: {
  id: string;
  isAdmin: boolean;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [version, setVersion] = useState(0);
  const [body, setBody] = useState('');
  const [creatingComment, setCreatingComment] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editingComment, setEditingComment] = useState<AnnouncementComment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data: announcement, error: loadError, loading } = useLoad(
    () => getAnnouncement(id),
    `announcement:${id}:${version}`,
  );

  async function handleCommentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!body.trim()) return;
    setCreatingComment(true);
    setError(null);
    try {
      await createAnnouncementComment(id, body.trim());
      setBody('');
      setVersion((current) => current + 1);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Yorum eklenemedi.');
    } finally {
      setCreatingComment(false);
    }
  }

  async function handleArchive() {
    if (!announcement || !window.confirm('Duyuru arşive taşınacak. Devam etmek istiyor musunuz?')) return;
    try {
      await archiveAnnouncement(id);
      onChanged();
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Duyuru arşivlenemedi.');
    }
  }

  async function handleRestore() {
    if (!announcement) return;
    try {
      await restoreAnnouncement(id);
      setVersion((current) => current + 1);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Duyuru arşivden çıkarılamadı.');
    }
  }

  async function handleDelete() {
    if (!announcement || !window.confirm('Duyuru kaldırılacak. Devam etmek istiyor musunuz?')) return;
    try {
      await deleteAnnouncement(id);
      onChanged();
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Duyuru kaldırılamadı.');
    }
  }

  async function handleDeleteComment(comment: AnnouncementComment) {
    if (!window.confirm('Yorum kaldırılacak. Devam etmek istiyor musunuz?')) return;
    try {
      await deleteAnnouncementComment(comment.id);
      setVersion((current) => current + 1);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Yorum kaldırılamadı.');
    }
  }

  if (loading) return <Spinner />;
  if (loadError && !announcement) {
    return (
      <div className="space-y-3">
        <button type="button" onClick={onBack} className="text-sm font-medium text-rose-800">‹ Duyurulara dön</button>
        <p role="alert" className="text-red-700">{loadError}</p>
      </div>
    );
  }
  if (!announcement) return null;

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="text-sm font-medium text-rose-800 hover:underline">‹ Duyurulara dön</button>
      <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="break-words text-xl font-semibold text-slate-900">{announcement.title}</h1>
            <p className="mt-1 text-xs text-slate-500">
              {announcement.createdBy} · {formatDate(announcement.createdAt)}
            </p>
            {announcement.endsOn && (
              <p className="mt-1 text-xs text-slate-500">Yayın sonu: {formatDateOnly(announcement.endsOn)}</p>
            )}
          </div>
          {announcement.isPinned && (
            <span className="shrink-0 rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-900">Sabitlendi</span>
          )}
        </div>
        <p className="mt-4 whitespace-pre-wrap break-words text-sm text-slate-800">{announcement.body}</p>
        {isAdmin && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            <button type="button" onClick={() => setEditing(true)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
              Düzenle
            </button>
            <button
              type="button"
              onClick={() => {
                void updateAnnouncement(id, {
                  title: announcement.title,
                  body: announcement.body,
                  endsOn: announcement.endsOn,
                  isPinned: !announcement.isPinned,
                }).then(() => setVersion((current) => current + 1)).catch((err: unknown) => {
                  setError(err instanceof Error ? err.message : 'Duyuru güncellenemedi.');
                });
              }}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
            >
              {announcement.isPinned ? 'Sabitlemeyi kaldır' : 'Sabitle'}
            </button>
            {announcement.isArchived ? (
              announcement.archivedAt && !announcement.isExpired && (
                <button type="button" onClick={() => void handleRestore()} className="rounded-md border border-emerald-300 px-3 py-1.5 text-sm text-emerald-800 hover:bg-emerald-50">
                  Arşivden çıkar
                </button>
              )
            ) : (
              <button type="button" onClick={() => void handleArchive()} className="rounded-md border border-amber-300 px-3 py-1.5 text-sm text-amber-900 hover:bg-amber-50">
                Arşivle
              </button>
            )}
            <button type="button" onClick={() => void handleDelete()} className="rounded-md border border-red-200 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50">
              Kaldır
            </button>
          </div>
        )}
      </article>

      <section className="space-y-3">
        <h2 className="font-semibold text-slate-900">Yorumlar ({announcement.comments.length})</h2>
        {announcement.comments.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-center text-sm text-slate-600">
            Henüz yorum yok.
          </p>
        ) : (
          <ul className="space-y-3">
            {announcement.comments.map((comment) => (
              <li key={comment.id}>
                <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{comment.authorName}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{formatDate(comment.createdAt)}</p>
                    </div>
                    <div className="flex gap-1">
                      {comment.canEdit && (
                        <button type="button" onClick={() => setEditingComment(comment)} className="rounded-md px-2 py-1 text-sm text-slate-600 hover:bg-slate-100">
                          Düzenle
                        </button>
                      )}
                      {comment.canDelete && (
                        <button type="button" onClick={() => void handleDeleteComment(comment)} className="rounded-md px-2 py-1 text-sm text-red-700 hover:bg-red-50">
                          Kaldır
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap break-words text-sm text-slate-800">{comment.body}</p>
                </article>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={handleCommentSubmit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="block text-sm font-semibold text-slate-800">
          Yorum yaz
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={2000}
            rows={3}
            required
            placeholder="Yorumunuzu yazın"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base font-normal"
          />
        </label>
        <div className="flex justify-end">
          <button type="submit" disabled={creatingComment || !body.trim()} className="rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {creatingComment ? 'Ekleniyor…' : 'Yorum ekle'}
          </button>
        </div>
      </form>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      {editing && (
        <AnnouncementForm
          announcement={announcement}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            setVersion((current) => current + 1);
            onChanged();
          }}
        />
      )}
      {editingComment && (
        <AnnouncementCommentForm
          comment={editingComment}
          onClose={() => setEditingComment(null)}
          onSaved={() => {
            setEditingComment(null);
            setVersion((current) => current + 1);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function AnnouncementCommentForm({
  comment,
  onClose,
  onSaved,
}: {
  comment: AnnouncementComment;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [body, setBody] = useState(comment.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await updateAnnouncementComment(comment.id, body.trim());
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Yorum güncellenemedi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title="Yorumu düzenle" onClose={onClose} dirty={body !== comment.body}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block text-sm font-medium text-slate-800">
          Yorum
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={2000}
            rows={5}
            required
            autoFocus
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
          />
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={busy} className="w-full rounded-md bg-rose-700 px-4 py-3 font-medium text-white disabled:opacity-50">
          {busy ? 'Kaydediliyor…' : 'Yorumu kaydet'}
        </button>
      </form>
    </Sheet>
  );
}
