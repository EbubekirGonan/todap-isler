import { useState, type FormEvent } from 'react';
import {
  createCalendarEvent,
  updateCalendarEvent,
  type CalendarEvent,
  type CalendarEventInput,
} from '../api';
import { dateKeyFromInstant, timeInputFromInstant } from '../calendarDate';
import { CitySelect } from './CitySelect';
import { Sheet } from './Sheet';

type Props = {
  event: CalendarEvent | null;
  date: string;
  cities: string[];
  onClose: () => void;
  onSaved: () => void;
};

function initialValues(event: CalendarEvent | null, date: string): CalendarEventInput {
  return {
    title: event?.title ?? '',
    description: event?.description ?? '',
    city: event?.city ?? '',
    location: event?.location ?? '',
    date: event ? dateKeyFromInstant(event.seriesStartAt) : date,
    startTime: event?.allDay ? null : event ? timeInputFromInstant(event.seriesStartAt) : '10:00',
    endTime: event?.allDay ? null : event ? timeInputFromInstant(event.seriesEndAt) : null,
    allDay: event?.allDay ?? false,
    repeatWeekly: event?.repeatWeekly ?? false,
  };
}

export function EventForm({ event, date, cities, onClose, onSaved }: Props) {
  const [initial] = useState(() => initialValues(event, date));
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);

  function update<K extends keyof CalendarEventInput>(key: K, value: CalendarEventInput[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (busy) return;
    if (!values.allDay && !values.startTime) {
      setError('Başlangıç saati zorunludur.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (event) await updateCalendarEvent(event.id, values);
      else await createCalendarEvent(values);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Etkinlik kaydedilemedi. Tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title={event ? 'Etkinliği düzenle' : 'Etkinlik ekle'} onClose={onClose} dirty={dirty}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block text-sm font-medium text-slate-800">
          Başlık
          <input
            type="text"
            value={values.title}
            onChange={(e) => update('title', e.target.value)}
            maxLength={200}
            required
            autoFocus
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
          />
        </label>

        <label className="block text-sm font-medium text-slate-800">
          Tarih
          <input
            type="date"
            value={values.date}
            onChange={(e) => update('date', e.target.value)}
            required
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
          />
        </label>

        <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
          <input
            type="checkbox"
            checked={values.allDay}
            onChange={(e) => setValues((current) => ({
              ...current,
              allDay: e.target.checked,
              startTime: e.target.checked ? null : '10:00',
              endTime: null,
            }))}
            className="size-4 accent-teal-700"
          />
          Tüm gün
        </label>

        {!values.allDay && (
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium text-slate-800">
              Başlangıç saati
              <input
                type="time"
                value={values.startTime ?? ''}
                onChange={(e) => update('startTime', e.target.value || null)}
                required
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
              />
            </label>
            <label className="block text-sm font-medium text-slate-800">
              Bitiş saati (isteğe bağlı)
              <input
                type="time"
                value={values.endTime ?? ''}
                onChange={(e) => update('endTime', e.target.value || null)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
              />
            </label>
          </div>
        )}
        {!values.allDay && !values.endTime && (
          <p className="-mt-2 text-xs text-slate-500">Boş bırakılırsa etkinlik 2 saat sürer.</p>
        )}

        <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
          <input
            type="checkbox"
            checked={values.repeatWeekly}
            onChange={(e) => update('repeatWeekly', e.target.checked)}
            className="size-4 accent-teal-700"
          />
          Her hafta tekrarla
        </label>
        {event?.repeatWeekly && (
          <p className="-mt-2 text-xs text-slate-500">Değişiklikler ve kaldırma tüm etkinlik serisine uygulanır.</p>
        )}

        <label className="block text-sm font-medium text-slate-800">
          Şehir (isteğe bağlı)
          <CitySelect
            value={values.city ?? ''}
            onChange={(value) => update('city', value || null)}
            cities={cities}
            showUnavailableValue
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base"
          />
        </label>

        <label className="block text-sm font-medium text-slate-800">
          Yer veya adres (isteğe bağlı)
          <input
            type="text"
            value={values.location ?? ''}
            onChange={(e) => update('location', e.target.value || null)}
            maxLength={200}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
          />
        </label>

        <label className="block text-sm font-medium text-slate-800">
          Açıklama (isteğe bağlı)
          <textarea
            value={values.description ?? ''}
            onChange={(e) => update('description', e.target.value || null)}
            maxLength={2000}
            rows={3}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-base"
          />
        </label>

        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {busy ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
