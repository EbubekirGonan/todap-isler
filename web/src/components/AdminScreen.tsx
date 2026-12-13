import { useState, type FormEvent } from 'react';
import { createUser, listMemberCities } from '../api';
import { useLoad } from '../useLoad';
import { CitySelect } from './CitySelect';
import { useConfirm } from './useConfirm';
import { MembersScreen } from './MembersScreen';

export function AdminScreen() {
  const [view, setView] = useState<'menu' | 'add' | 'members'>('menu');

  if (view === 'members') return <MembersScreen onBack={() => setView('menu')} onAdd={() => setView('add')} />;
  if (view === 'add') return <AddUserForm onBack={() => setView('menu')} />;

  const cardClass = 'flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white p-4 text-left hover:bg-slate-50';
  return (
    <section className="space-y-4">
      <h1 className="text-lg font-semibold text-slate-900">Yönetim</h1>
      <button type="button" onClick={() => setView('members')} className={cardClass}>
        <span>
          <span className="block font-semibold text-slate-800">Üye tam liste</span>
          <span className="block text-sm text-slate-600">Tüm üyeleri gör, bilgilerini düzenle</span>
        </span>
        <span aria-hidden="true" className="text-xl text-slate-400">›</span>
      </button>
      <button type="button" onClick={() => setView('add')} className={cardClass}>
        <span>
          <span className="block font-semibold text-slate-800">Kişi ekle</span>
          <span className="block text-sm text-slate-600">Uygulamaya erişebilecek yeni kişi ekle</span>
        </span>
        <span aria-hidden="true" className="text-xl text-slate-400">›</span>
      </button>
    </section>
  );
}

function AddUserForm({ onBack }: { onBack: () => void }) {
  const { data: cities, error: citiesError, loading: citiesLoading } = useLoad(listMemberCities, 'member-cities');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const { confirm, confirmDialog } = useConfirm();
  const dirty = name !== '' || email !== '' || phone !== '' || city !== '' || isAdmin;

  async function handleBack() {
    if (
      dirty &&
      !(await confirm({
        title: 'Değişiklikler kaybolacak',
        message: 'Kişi bilgileri kaydedilmedi. Bu ekrandan çıkmak istediğinize emin misiniz?',
        confirmLabel: 'Ekrandan çık',
        danger: true,
      }))
    ) {
      return;
    }
    onBack();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (
      isAdmin &&
      !(await confirm({
        title: 'Yönetici yetkisi ver',
        message: `${name.trim() || 'Bu kişi'} uygulamaya yönetici olarak eklenecek ve tüm yönetim işlemlerine erişebilecek.`,
        confirmLabel: 'Yetki verip ekle',
      }))
    ) {
      return;
    }
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await createUser({ name, email, phone, city, isAdmin });
      setName('');
      setEmail('');
      setPhone('');
      setCity('');
      setIsAdmin(false);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kişi eklenemedi. Tekrar deneyin.');
    } finally {
      setSaving(false);
    }
  }

  const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900';

  return (
    <section className="space-y-4">
      <div>
        <button type="button" onClick={() => void handleBack()} className="text-sm text-teal-700 hover:underline">‹ Yönetim</button>
        <h1 className="mt-1 text-lg font-semibold text-slate-900">Kişi ekle</h1>
        <p className="mt-1 text-sm text-slate-600">Uygulamaya erişebilecek kişileri buradan ekleyebilirsiniz.</p>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
        <label className="block text-sm font-medium text-slate-700">
          Ad soyad
          <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={100} required />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          E-posta
          <input className={inputClass} value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" maxLength={254} required />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Telefon (isteğe bağlı)
          <input className={inputClass} value={phone} onChange={(event) => setPhone(event.target.value)} type="tel" autoComplete="tel" maxLength={50} />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Şehir (isteğe bağlı)
          <CitySelect className={inputClass} value={city} onChange={setCity} cities={cities ?? []} disabled={citiesLoading || Boolean(citiesError)} />
        </label>
        {citiesError && <p role="alert" className="text-sm text-red-700">Şehirler yüklenemedi: {citiesError}</p>}
        {!citiesLoading && !citiesError && cities?.length === 0 && (
          <p className="text-sm text-slate-600">Henüz üye şehri yok. Kişiyi ekledikten sonra bilgilerini düzenleyerek şehir seçebilirsiniz.</p>
        )}
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={isAdmin} onChange={(event) => setIsAdmin(event.target.checked)} className="h-4 w-4 accent-teal-700" />
          Yönetici yetkisi ver
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {saved && <p role="status" className="text-sm text-teal-700">Kişi eklendi.</p>}
        <button type="submit" disabled={saving} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50">
          {saving ? 'Ekleniyor…' : 'Kişi ekle'}
        </button>
      </form>
      {confirmDialog}
    </section>
  );
}
