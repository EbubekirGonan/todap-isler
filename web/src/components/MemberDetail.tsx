import { useState, type FormEvent } from 'react';
import { getMember, updateMember, type Member, type MemberTeam } from '../api';
import { formatDate } from '../format';
import { useLoad } from '../useLoad';
import { PersonalInfoFields } from './PersonalInfoFields';
import { Sheet } from './Sheet';
import { Spinner } from './Spinner';

type Props = {
  memberId: string;
  onClose: () => void;
  onSaved: () => void;
};

export function MemberDetail({ memberId, onClose, onSaved }: Props) {
  const [version, setVersion] = useState(0);
  const { data, error, loading } = useLoad(() => getMember(memberId), `member:${memberId}:${version}`);

  return (
    <Sheet title={data?.name ?? 'Üye'} onClose={onClose}>
      {loading && <Spinner />}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {data && (
        <MemberBody
          key={version}
          member={data}
          onSaved={() => {
            setVersion((value) => value + 1);
            onSaved();
          }}
        />
      )}
    </Sheet>
  );
}

function MemberBody({ member, onSaved }: { member: Member & { teams: MemberTeam[] }; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState({ name: member.name, email: member.email, phone: member.phone ?? '', city: member.city ?? '' });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const activeTeams = member.teams.filter((team) => team.endedAt === null);
  const pastTeams = member.teams.filter((team) => team.endedAt !== null);

  function cancel() {
    setValues({ name: member.name, email: member.email, phone: member.phone ?? '', city: member.city ?? '' });
    setSaveError(null);
    setEditing(false);
  }

  async function save(isAdmin: boolean, active: boolean) {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await updateMember(member.id, { ...values, isAdmin, active });
      onSaved();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Kaydedilemedi. Tekrar deneyin.');
      setSaving(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(member.isAdmin, member.active);
  }

  function toggleActive(next: boolean) {
    if (!next && !window.confirm(`${member.name} pasife alınsın mı? Uygulamaya giriş yapamaz.`)) return;
    void save(member.isAdmin, next);
  }

  return (
    <div className="space-y-6">
      {editing ? (
        <form onSubmit={handleSubmit} className="space-y-3">
          <PersonalInfoFields value={values} onChange={setValues} emailEditable />
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50">
              {saving ? 'Kaydediliyor…' : 'Kaydet'}
            </button>
            <button type="button" onClick={cancel} disabled={saving} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50">
              Vazgeç
            </button>
          </div>
        </form>
      ) : (
        <section>
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-800">Bilgiler</h3>
            <button type="button" onClick={() => setEditing(true)} className="rounded-lg border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:bg-slate-50">
              Düzenle
            </button>
          </div>
          <dl className="mt-2 space-y-1 text-sm">
            <Info label="E-posta" value={member.email} />
            <Info label="Telefon" value={member.phone} />
            <Info label="Şehir" value={member.city} />
          </dl>
        </section>
      )}

      <section>
        <h3 className="font-semibold text-slate-800">Ekipler</h3>
        {member.teams.length === 0 && <p className="mt-2 text-sm text-slate-600">Hiçbir ekipte değil.</p>}
        <ul className="mt-2 space-y-1 text-sm">
          {activeTeams.map((team) => (
            <li key={`${team.id}:${team.startedAt}`} className="text-slate-800">
              {team.name}
              {team.roleTitle && <span className="text-slate-600"> · {team.roleTitle}</span>}
              <span className="text-slate-600"> · {formatDate(team.startedAt)} tarihinden beri</span>
            </li>
          ))}
          {pastTeams.map((team) => (
            <li key={`${team.id}:${team.startedAt}`} className="text-slate-600">
              {team.name} · bitti ({team.endedAt && formatDate(team.endedAt)})
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h3 className="font-semibold text-slate-800">Durum</h3>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={member.isAdmin} disabled={saving || editing} onChange={(event) => void save(event.target.checked, member.active)} className="h-4 w-4 accent-teal-700" />
          Yönetici
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={member.active} disabled={saving || editing} onChange={(event) => toggleActive(event.target.checked)} className="h-4 w-4 accent-teal-700" />
          Aktif
        </label>
        {editing && <p className="text-xs text-slate-500">Durumu değiştirmek için önce düzenlemeyi bitirin.</p>}
      </section>

      {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex gap-2">
      <dt className="w-20 shrink-0 text-slate-600">{label}</dt>
      <dd className="text-slate-900">{value ?? '—'}</dd>
    </div>
  );
}
