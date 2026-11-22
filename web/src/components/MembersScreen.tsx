import { useMemo, useState } from 'react';
import { listMembers, type MemberListItem } from '../api';
import { useLoad } from '../useLoad';
import { CitySelect } from './CitySelect';
import { MemberDetail } from './MemberDetail';
import { Spinner } from './Spinner';

type Props = {
  onBack: () => void;
  onAdd: () => void;
};

const selectClass = 'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900';

// Türkçe büyük/küçük harf farkını (İ/ı) gözetmeden arama için.
function normalize(text: string): string {
  return text.toLocaleLowerCase('tr-TR');
}

export function MembersScreen({ onBack, onAdd }: Props) {
  const [version, setVersion] = useState(0);
  const { data, error, loading } = useLoad(listMembers, `members:${version}`);
  const [search, setSearch] = useState('');
  const [city, setCity] = useState('');
  const [teamId, setTeamId] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const teams = useMemo(() => {
    const byId = new Map<string, string>();
    for (const member of data ?? []) for (const team of member.teams) byId.set(team.id, team.name);
    return [...byId].sort((a, b) => a[1].localeCompare(b[1], 'tr-TR'));
  }, [data]);

  const cities = useMemo(
    () => [...new Set((data ?? []).flatMap((member) => member.city ? [member.city] : []))]
      .sort((a, b) => a.localeCompare(b, 'tr-TR')),
    [data],
  );
  const selectedCity = cities.includes(city) ? city : '';

  const filtered = useMemo(() => {
    const term = normalize(search.trim());
    return (data ?? []).filter(
      (member) =>
        (term === '' || [member.name, member.email, member.phone ?? '', member.city ?? ''].some((v) => normalize(v).includes(term))) &&
        (selectedCity === '' || member.city === selectedCity) &&
        (teamId === '' || member.teams.some((team) => team.id === teamId)) &&
        (status === 'all' || member.active === (status === 'active')),
    );
  }, [data, search, selectedCity, teamId, status]);

  return (
    <section className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <button type="button" onClick={onBack} className="text-sm text-teal-700 hover:underline">‹ Yönetim</button>
          <h1 className="mt-1 text-lg font-semibold text-slate-900">Üye tam liste</h1>
        </div>
        <button type="button" onClick={onAdd} className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-medium text-white hover:bg-teal-800">
          + Ekle
        </button>
      </div>

      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Ara (ad, e-posta, telefon, şehir)"
        aria-label="Üye ara"
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900"
      />
      <div className="flex flex-wrap gap-2">
        <CitySelect className={selectClass} value={selectedCity} onChange={setCity} cities={cities} emptyLabel="Tüm şehirler" />
        <select className={selectClass} value={teamId} onChange={(event) => setTeamId(event.target.value)} aria-label="Ekip">
          <option value="">Tüm ekipler</option>
          {teams.map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
        <select className={selectClass} value={status} onChange={(event) => setStatus(event.target.value as typeof status)} aria-label="Durum">
          <option value="all">Tüm durumlar</option>
          <option value="active">Aktif</option>
          <option value="inactive">Pasif</option>
        </select>
      </div>

      {loading && <Spinner />}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {data && (
        <>
          <p className="text-sm text-slate-600">{filtered.length} üye</p>
          {filtered.length === 0 ? (
            <p className="text-sm text-slate-600">Bu ölçütlere uyan üye yok.</p>
          ) : (
            <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
              {filtered.map((member) => (
                <MemberRow key={member.id} member={member} onOpen={() => setSelectedId(member.id)} />
              ))}
            </ul>
          )}
        </>
      )}

      {selectedId && (
        <MemberDetail
          memberId={selectedId}
          onClose={() => setSelectedId(null)}
          onSaved={() => setVersion((value) => value + 1)}
        />
      )}
    </section>
  );
}

function MemberRow({ member, onOpen }: { member: MemberListItem; onOpen: () => void }) {
  const details = [member.city, `${member.teams.length} ekip`].filter(Boolean).join(' · ');
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-slate-50">
        <span className="min-w-0">
          <span className="block truncate font-medium text-slate-900">
            {member.name}
            {member.isAdmin && <span className="ml-2 rounded bg-teal-100 px-1.5 py-0.5 text-xs text-teal-800">Yönetici</span>}
            {!member.active && <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-xs text-slate-700">Pasif</span>}
          </span>
          <span className="block truncate text-sm text-slate-600">{details}</span>
        </span>
        <span aria-hidden="true" className="text-xl text-slate-400">›</span>
      </button>
    </li>
  );
}
