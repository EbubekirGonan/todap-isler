import { useEffect, useState, type FormEvent } from 'react';
import { getProfile, updateProfile, type Profile as ProfileData } from '../api';
import { useLoad } from '../useLoad';
import { PersonalInfoFields, type PersonalInfoValues } from './PersonalInfoFields';
import { Sheet } from './Sheet';
import { Spinner } from './Spinner';

type Props = {
  onClose: () => void;
  onSaved: (profile: ProfileData) => void;
};

function formValues(profile: ProfileData): PersonalInfoValues {
  return { ...profile, phone: profile.phone ?? '', city: profile.city ?? '' };
}

export function Profile({ onClose, onSaved }: Props) {
  const { data, error, loading } = useLoad(getProfile, 'profile');
  const [dirty, setDirty] = useState(false);
  return (
    <Sheet title="Profil" onClose={onClose} dirty={dirty}>
      {loading && <Spinner />}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {data && <ProfileBody initialProfile={data} onSaved={onSaved} onDirtyChange={setDirty} />}
    </Sheet>
  );
}

function ProfileBody({
  initialProfile,
  onSaved,
  onDirtyChange,
}: {
  initialProfile: ProfileData;
  onSaved: (profile: ProfileData) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [profile, setProfile] = useState(initialProfile);
  const [values, setValues] = useState(() => formValues(initialProfile));
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty =
    editing &&
    (values.name !== profile.name ||
      values.phone !== (profile.phone ?? '') ||
      values.city !== (profile.city ?? ''));

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  function cancel() {
    setValues(formValues(profile));
    setError(null);
    setEditing(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await updateProfile({ name: values.name, phone: values.phone, city: values.city });
      setProfile(saved);
      setValues(formValues(saved));
      setEditing(false);
      onDirtyChange(false);
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kaydedilemedi. Tekrar deneyin.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {editing ? (
        <form onSubmit={handleSubmit} className="space-y-3">
          <PersonalInfoFields value={values} onChange={setValues} emailEditable={false} />
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50">
              {saving ? 'Kaydediliyor…' : 'Kaydet'}
            </button>
            <button type="button" onClick={cancel} disabled={saving} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              Vazgeç
            </button>
          </div>
        </form>
      ) : (
        <section>
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-800">Kişisel bilgiler</h3>
            <button type="button" onClick={() => setEditing(true)} className="rounded-lg border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:bg-slate-50">
              Düzenle
            </button>
          </div>
          <dl className="mt-3 space-y-2 text-sm">
            {([
              ['Ad soyad', profile.name],
              ['E-posta', profile.email],
              ['Telefon', profile.phone],
              ['Şehir', profile.city],
            ] as const).map(([label, value]) => (
              <div key={label} className="flex gap-2">
                <dt className="w-20 shrink-0 text-slate-600">{label}</dt>
                <dd className="break-words text-slate-900">{value ?? '—'}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
