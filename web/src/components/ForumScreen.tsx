import { useState, type FormEvent } from 'react';
import {
  createForumEntry,
  createForumTopic,
  deleteForumEntry,
  deleteForumTopic,
  getForumTopic,
  listForumTopics,
  listStarredForumEntries,
  starForumEntry,
  unstarForumEntry,
  updateForumEntry,
  updateForumTopic,
  type ForumEntry,
  type ForumEntrySort,
  type ForumTopic,
  type StarredForumEntry,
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

export function ForumScreen() {
  const [version, setVersion] = useState(0);
  const [topicId, setTopicId] = useState<string | null>(null);
  const [showStarred, setShowStarred] = useState(false);
  const [creating, setCreating] = useState(false);
  const { data, error, loading } = useLoad(listForumTopics, `forum-topics:${version}`);

  if (topicId) {
    return (
      <ForumTopicScreen
        key={topicId}
        topicId={topicId}
        onBack={() => setTopicId(null)}
        onChanged={() => setVersion((current) => current + 1)}
      />
    );
  }

  if (showStarred) {
    return (
      <StarredEntriesScreen
        onBack={() => setShowStarred(false)}
        onOpenTopic={(id) => {
          setShowStarred(false);
          setTopicId(id);
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Forum</h1>
          <p className="mt-1 text-sm text-slate-600">Başlıklar açın, gönderi yazın ve yıldızlayın.</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowStarred(true)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            ★ Yıldızladıklarım
          </button>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-800"
          >
            + Başlık aç
          </button>
        </div>
      </div>

      {loading ? <Spinner /> : error ? (
        <p role="alert" className="text-red-700">{error}</p>
      ) : !data || data.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
          Henüz başlık yok. İlk başlığı siz açabilirsiniz.
        </p>
      ) : (
        <ul className="space-y-3">
          {data.map((topic) => (
            <li key={topic.id}>
              <button
                type="button"
                onClick={() => setTopicId(topic.id)}
                className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-indigo-300 hover:shadow"
              >
                <span className="block font-semibold text-slate-900">{topic.title}</span>
                <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span>{topic.createdBy}</span>
                  <span>{topic.entryCount} gönderi</span>
                  <span>Son hareket: {formatDate(topic.updatedAt)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {creating && (
        <ForumTopicForm
          onClose={() => setCreating(false)}
          onSaved={(id) => {
            setCreating(false);
            setTopicId(id);
            setVersion((current) => current + 1);
          }}
        />
      )}
    </div>
  );
}

function ForumTopicForm({
  topic,
  onClose,
  onSaved,
}: {
  topic?: ForumTopic;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [title, setTitle] = useState(topic?.title ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = title !== (topic?.title ?? '');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (topic) {
        await updateForumTopic(topic.id, title.trim());
        onSaved(topic.id);
      } else {
        const created = await createForumTopic(title.trim());
        onSaved(created.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Başlık kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title={topic ? 'Başlığı düzenle' : 'Yeni başlık'} onClose={onClose} dirty={dirty}>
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
        {!topic && <p className="text-sm text-slate-500">Başlığı açtıktan sonra gönderi ekleyebilirsiniz.</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={busy} className="w-full rounded-md bg-indigo-700 px-4 py-3 font-medium text-white disabled:opacity-50">
          {busy ? 'Kaydediliyor…' : topic ? 'Başlığı kaydet' : 'Başlığı aç'}
        </button>
      </form>
    </Sheet>
  );
}

function ForumTopicScreen({
  topicId,
  onBack,
  onChanged,
}: {
  topicId: string;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [sort, setSort] = useState<ForumEntrySort>('newest');
  const [version, setVersion] = useState(0);
  const [body, setBody] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ForumEntry | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [busyEntryId, setBusyEntryId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data: topic, error: loadError, loading } = useLoad(
    () => getForumTopic(topicId, sort),
    `forum-topic:${topicId}:${sort}:${version}`,
  );

  async function handleCreateEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!body.trim()) return;
    setCreating(true);
    setError(null);
    try {
      await createForumEntry(topicId, body.trim());
      setBody('');
      setVersion((current) => current + 1);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gönderi eklenemedi.');
    } finally {
      setCreating(false);
    }
  }

  async function handleStar(entry: ForumEntry) {
    setBusyEntryId(entry.id);
    setError(null);
    try {
      if (entry.isStarredByMe) await unstarForumEntry(entry.id);
      else await starForumEntry(entry.id);
      setVersion((current) => current + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Yıldız durumu değiştirilemedi.');
    } finally {
      setBusyEntryId(null);
    }
  }

  async function handleDeleteEntry(entry: ForumEntry) {
    if (!window.confirm('Gönderi kaldırılacak. Devam etmek istiyor musunuz?')) return;
    setBusyEntryId(entry.id);
    setError(null);
    try {
      await deleteForumEntry(entry.id);
      setVersion((current) => current + 1);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gönderi kaldırılamadı.');
    } finally {
      setBusyEntryId(null);
    }
  }

  async function handleDeleteTopic() {
    if (!topic || !window.confirm('Başlık ve gönderileri forumdan kaldırılacak. Devam etmek istiyor musunuz?')) return;
    setError(null);
    try {
      await deleteForumTopic(topic.id);
      onChanged();
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Başlık kaldırılamadı.');
    }
  }

  if (loading) return <Spinner />;
  if (loadError && !topic) {
    return (
      <div className="space-y-3">
        <button type="button" onClick={onBack} className="text-sm font-medium text-indigo-800">‹ Forum başlıklarına dön</button>
        <p role="alert" className="text-red-700">{loadError}</p>
      </div>
    );
  }
  if (!topic) return null;

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="text-sm font-medium text-indigo-800 hover:underline">‹ Forum başlıklarına dön</button>
      <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="break-words text-xl font-semibold text-slate-900">{topic.title}</h1>
            <p className="mt-1 text-xs text-slate-500">{topic.createdBy} · {formatDate(topic.createdAt)}</p>
          </div>
          {topic.canManage && (
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => setEditingTitle(true)}
                className="rounded-md border border-slate-300 px-2 py-1 text-sm text-slate-700 hover:bg-slate-50"
              >
                Düzenle
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteTopic()}
                className="rounded-md border border-red-200 px-2 py-1 text-sm text-red-700 hover:bg-red-50"
              >
                Kaldır
              </button>
            </div>
          )}
        </div>
      </article>

      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold text-slate-900">Gönderiler ({topic.entries.length})</h2>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          Sırala
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as ForumEntrySort)}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800"
          >
            <option value="newest">En yeni</option>
            <option value="stars">En çok yıldız</option>
          </select>
        </label>
      </div>

      {topic.entries.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-center text-sm text-slate-600">
          Henüz gönderi yok. İlk gönderiyi siz ekleyebilirsiniz.
        </p>
      ) : (
        <ul className="space-y-3">
          {topic.entries.map((entry) => (
            <li key={entry.id}>
              <ForumEntryCard
                entry={entry}
                busy={busyEntryId === entry.id}
                onStar={() => void handleStar(entry)}
                onEdit={() => setEditing(entry)}
                onDelete={() => void handleDeleteEntry(entry)}
              />
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={handleCreateEntry} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="block text-sm font-semibold text-slate-800">
          Gönderi yaz
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={5000}
            rows={4}
            required
            placeholder="Düşüncenizi yazın"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base font-normal"
          />
        </label>
        <div className="flex justify-end">
          <button type="submit" disabled={creating || !body.trim()} className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {creating ? 'Ekleniyor…' : 'Gönderi ekle'}
          </button>
        </div>
      </form>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      {editingTitle && (
        <ForumTopicForm
          topic={topic}
          onClose={() => setEditingTitle(false)}
          onSaved={() => {
            setEditingTitle(false);
            setVersion((current) => current + 1);
            onChanged();
          }}
        />
      )}
      {editing && (
        <ForumEntryForm
          entry={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setVersion((current) => current + 1);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function ForumEntryCard({
  entry,
  busy,
  onStar,
  onEdit,
  onDelete,
}: {
  entry: ForumEntry;
  busy: boolean;
  onStar: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-800">{entry.authorName}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {formatDate(entry.createdAt)}{entry.updatedAt !== entry.createdAt ? ' · düzenlendi' : ''}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {entry.canEdit && (
            <button type="button" onClick={onEdit} className="rounded-md px-2 py-1 text-sm text-slate-600 hover:bg-slate-100">
              Düzenle
            </button>
          )}
          {entry.canDelete && (
            <button type="button" onClick={onDelete} disabled={busy} className="rounded-md px-2 py-1 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50">
              Kaldır
            </button>
          )}
        </div>
      </div>
      <p className="mt-3 whitespace-pre-wrap break-words text-sm text-slate-800">{entry.body}</p>
      <div className="mt-3 flex justify-end">
        <button
          type="button"
          aria-pressed={entry.isStarredByMe}
          aria-label={`${entry.isStarredByMe ? 'Yıldızı kaldır' : 'Yıldızla'}, ${entry.starCount} yıldız`}
          disabled={busy}
          onClick={onStar}
          className={`rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${entry.isStarredByMe ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700 hover:bg-amber-50'}`}
        >
          ★ {entry.starCount}
        </button>
      </div>
    </article>
  );
}

function ForumEntryForm({
  entry,
  onClose,
  onSaved,
}: {
  entry: ForumEntry;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [body, setBody] = useState(entry.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await updateForumEntry(entry.id, body.trim());
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gönderi güncellenemedi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title="Gönderiyi düzenle" onClose={onClose} dirty={body !== entry.body}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block text-sm font-medium text-slate-800">
          Gönderi
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={5000}
            rows={6}
            required
            autoFocus
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
          />
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={busy} className="w-full rounded-md bg-indigo-700 px-4 py-3 font-medium text-white disabled:opacity-50">
          {busy ? 'Kaydediliyor…' : 'Gönderiyi kaydet'}
        </button>
      </form>
    </Sheet>
  );
}

function StarredEntriesScreen({
  onBack,
  onOpenTopic,
}: {
  onBack: () => void;
  onOpenTopic: (id: string) => void;
}) {
  const { data, error, loading } = useLoad(listStarredForumEntries, 'forum-starred');
  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="text-sm font-medium text-indigo-800 hover:underline">‹ Forum başlıklarına dön</button>
      <h1 className="text-xl font-semibold text-slate-900">Yıldızladıklarım</h1>
      {loading ? <Spinner /> : error ? (
        <p role="alert" className="text-red-700">{error}</p>
      ) : !data || data.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-center text-sm text-slate-600">
          Henüz gönderi yıldızlamadınız.
        </p>
      ) : (
        <ul className="space-y-3">
          {data.map((entry: StarredForumEntry) => (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => onOpenTopic(entry.topicId)}
                className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm hover:border-indigo-300"
              >
                <span className="block text-xs font-medium text-indigo-800">{entry.topicTitle}</span>
                <span className="mt-1 block whitespace-pre-wrap text-sm text-slate-800">{entry.body}</span>
                <span className="mt-2 flex justify-between gap-2 text-xs text-slate-500">
                  <span>{entry.authorName} · {formatDate(entry.createdAt)}</span>
                  <span>★ {entry.starCount}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
