import { useState } from 'react';
import {
  deleteCalendarEvent,
  listCalendarEvents,
  listEventCities,
  type CalendarEvent,
} from '../api';
import {
  addCalendarDays,
  dateFromYearMonthDay,
  dateKeyFromInstant,
  dateParts,
  daysInMonth,
  mondayIndex,
  monthLabel,
  todayInIstanbul,
} from '../calendarDate';
import { formatDate, formatTime } from '../format';
import { useLoad } from '../useLoad';
import { useConfirm } from './useConfirm';
import { EventForm } from './EventForm';

type Props = {
  isAdmin: boolean;
  cityReloadKey: number;
};

const WEEKDAYS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
const MONTHS = Array.from({ length: 12 }, (_, month) => month);

function monthRange(date: string): { from: string; to: string } {
  const { year, month } = dateParts(date);
  const first = dateFromYearMonthDay(year, month, 1);
  const from = addCalendarDays(first, -mondayIndex(first));
  const cellCount = Math.ceil((mondayIndex(first) + daysInMonth(year, month)) / 7) * 7;
  return { from, to: addCalendarDays(from, cellCount) };
}

function dateList(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let date = from; date < to; date = addCalendarDays(date, 1)) dates.push(date);
  return dates;
}

function yearRange(year: number): { from: string; to: string } {
  return {
    from: dateFromYearMonthDay(year, 0, 1),
    to: dateFromYearMonthDay(year + 1, 0, 1),
  };
}

function EventCard({
  event,
  canManage,
  onEdit,
  onDelete,
  deleting,
}: {
  event: CalendarEvent;
  canManage: boolean;
  onEdit: () => void;
  onDelete: () => void;
  deleting: boolean;
}) {
  return (
    <article className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-slate-900">{event.title}</h3>
          <p className="mt-1 text-sm text-teal-800">
            {event.allDay ? 'Tüm gün' : `${formatTime(event.startAt)} – ${formatTime(event.endAt)}`}
            {event.repeatWeekly && <span className="ml-2 text-slate-500">· Her hafta</span>}
          </p>
        </div>
        {canManage && (
          <div className="flex shrink-0 gap-1">
            <button type="button" onClick={onEdit} className="rounded px-2 py-1 text-sm text-teal-800 hover:bg-teal-50">
              Düzenle
            </button>
            <button
              type="button"
              onClick={onDelete}
              disabled={deleting}
              className="rounded px-2 py-1 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              Kaldır
            </button>
          </div>
        )}
      </div>
      {(event.city || event.location) && (
        <p className="mt-2 text-sm text-slate-600">
          {[event.city, event.location].filter(Boolean).join(' · ')}
        </p>
      )}
      {event.description && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{event.description}</p>}
    </article>
  );
}

export function CalendarScreen({ isAdmin, cityReloadKey }: Props) {
  const today = todayInIstanbul();
  const [shownDate, setShownDate] = useState(today);
  const [selectedDate, setSelectedDate] = useState(today);
  const [view, setView] = useState<'month' | 'year'>('month');
  const [formEvent, setFormEvent] = useState<CalendarEvent | null | undefined>(undefined);
  const [reloadKey, setReloadKey] = useState(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { confirm, confirmDialog } = useConfirm();
  const { year, month } = dateParts(shownDate);
  const range = view === 'year' ? yearRange(year) : monthRange(shownDate);
  const queryKey = `${view}:${range.from}:${range.to}:${reloadKey}`;
  const { data: events, error, loading } = useLoad(
    () => listCalendarEvents(range.from, range.to),
    queryKey,
  );
  const { data: cities, error: citiesError } = useLoad(listEventCities, `event-cities:${cityReloadKey}`);
  const eventList = events ?? [];
  const eventsByDate = new Map<string, CalendarEvent[]>();
  for (const event of eventList) {
    const key = dateKeyFromInstant(event.startAt);
    eventsByDate.set(key, [...(eventsByDate.get(key) ?? []), event]);
  }
  const selectedEvents = eventsByDate.get(selectedDate) ?? [];

  function changeMonth(amount: number) {
    const next = new Date(Date.UTC(year, month + amount, 1));
    const nextDate = dateFromYearMonthDay(next.getUTCFullYear(), next.getUTCMonth(), 1);
    setShownDate(nextDate);
    setSelectedDate(nextDate);
  }

  function changeYear(amount: number) {
    const nextYear = year + amount;
    const nextDate = dateFromYearMonthDay(nextYear, month, 1);
    setShownDate(nextDate);
    setSelectedDate(nextDate);
  }

  async function handleDelete(event: CalendarEvent) {
    const accepted = await confirm({
      title: event.repeatWeekly ? 'Etkinlik serisini kaldır' : 'Etkinliği kaldır',
      message: event.repeatWeekly
        ? 'Bu etkinliğin tüm haftalık tekrarları takvimden kaldırılacak. Devam etmek istiyor musunuz?'
        : 'Etkinlik takvimden kaldırılacak. Devam etmek istiyor musunuz?',
      confirmLabel: 'Kaldır',
      danger: true,
    });
    if (!accepted) return;
    setDeletingId(event.id);
    setActionError(null);
    try {
      await deleteCalendarEvent(event.id);
      setReloadKey((value) => value + 1);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Etkinlik kaldırılamadı. Tekrar deneyin.');
    } finally {
      setDeletingId(null);
    }
  }

  function renderEvent(event: CalendarEvent) {
    return (
      <EventCard
        key={`${event.id}:${event.startAt}`}
        event={event}
        canManage={isAdmin || event.isMine}
        onEdit={() => setFormEvent(event)}
        onDelete={() => void handleDelete(event)}
        deleting={deletingId === event.id}
      />
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-slate-900">Takvim</h1>
        <div role="group" aria-label="Takvim görünümü" className="flex rounded-lg border border-slate-300 bg-white p-1">
          <button
            type="button"
            aria-pressed={view === 'month'}
            onClick={() => setView('month')}
            className={`rounded-md px-3 py-1.5 text-sm ${view === 'month' ? 'bg-teal-700 text-white' : 'text-slate-700'}`}
          >
            Ay
          </button>
          <button
            type="button"
            aria-pressed={view === 'year'}
            onClick={() => setView('year')}
            className={`rounded-md px-3 py-1.5 text-sm ${view === 'year' ? 'bg-teal-700 text-white' : 'text-slate-700'}`}
          >
            Yıl
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3">
        <button
          type="button"
          onClick={() => view === 'month' ? changeMonth(-1) : changeYear(-1)}
          aria-label={view === 'month' ? 'Önceki ay' : 'Önceki yıl'}
          className="rounded-lg px-3 py-2 text-lg text-slate-700 hover:bg-slate-100"
        >
          ‹
        </button>
        <div className="text-center">
          <h2 className="font-semibold capitalize text-slate-900">
            {view === 'month' ? monthLabel(year, month) : year}
          </h2>
          <button
            type="button"
            onClick={() => {
              const now = todayInIstanbul();
              setShownDate(now);
              setSelectedDate(now);
            }}
            className="mt-0.5 text-xs text-teal-800 underline"
          >
            Bugüne dön
          </button>
        </div>
        <button
          type="button"
          onClick={() => view === 'month' ? changeMonth(1) : changeYear(1)}
          aria-label={view === 'month' ? 'Sonraki ay' : 'Sonraki yıl'}
          className="rounded-lg px-3 py-2 text-lg text-slate-700 hover:bg-slate-100"
        >
          ›
        </button>
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {citiesError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{citiesError}</p>}
      {actionError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{actionError}</p>}
      {loading && <p role="status" className="text-sm text-slate-600">Takvim yükleniyor…</p>}

      {view === 'month' ? (
        <>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="grid grid-cols-7 border-b border-slate-200">
              {WEEKDAYS.map((day) => (
                <div key={day} className="py-2 text-center text-xs font-medium text-slate-500">{day}</div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {dateList(range.from, range.to).map((date) => {
                const isCurrentMonth = date.slice(0, 7) === shownDate.slice(0, 7);
                const count = eventsByDate.get(date)?.length ?? 0;
                const selected = date === selectedDate;
                return (
                  <button
                    key={date}
                    type="button"
                    aria-label={`${date}${count ? `, ${count} etkinlik` : ''}`}
                    aria-pressed={selected}
                    onClick={() => setSelectedDate(date)}
                    className={`relative flex min-h-12 flex-col items-center border-b border-r border-slate-100 py-1.5 text-sm ${
                      selected ? 'bg-teal-50 text-teal-900' : 'hover:bg-slate-50'
                    } ${isCurrentMonth ? 'text-slate-900' : 'text-slate-400'}`}
                  >
                    <span className={`grid size-7 place-items-center rounded-full ${date === today ? 'bg-teal-700 font-semibold text-white' : ''}`}>
                      {Number(date.slice(-2))}
                    </span>
                    {count > 0 && <span aria-hidden="true" className="mt-0.5 size-1.5 rounded-full bg-orange-500" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-slate-900">{formatDate(`${selectedDate}T12:00:00Z`)}</h2>
            <button
              type="button"
              onClick={() => setFormEvent(null)}
              className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-medium text-white hover:bg-teal-800"
            >
              + Etkinlik ekle
            </button>
          </div>
          {selectedEvents.length ? (
            <div className="space-y-2">{selectedEvents.map(renderEvent)}</div>
          ) : !loading ? (
            <p className="rounded-lg bg-white p-4 text-sm text-slate-600">Bu gün için etkinlik yok.</p>
          ) : null}
        </>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {MONTHS.map((monthIndex) => {
            const first = dateFromYearMonthDay(year, monthIndex, 1);
            const last = dateFromYearMonthDay(year, monthIndex, daysInMonth(year, monthIndex));
            const count = eventList.filter((event) => {
              const date = dateKeyFromInstant(event.startAt);
              return date >= first && date <= last;
            }).length;
            return (
              <button
                key={monthIndex}
                type="button"
                onClick={() => {
                  const date = dateFromYearMonthDay(year, monthIndex, 1);
                  setShownDate(date);
                  setSelectedDate(date);
                  setView('month');
                }}
                className="rounded-xl border border-slate-200 bg-white p-4 text-left hover:border-teal-500 hover:bg-teal-50"
              >
                <span className="font-semibold capitalize text-slate-900">{monthLabel(year, monthIndex).split(' ')[0]}</span>
                <span className="mt-2 block text-sm text-slate-600">{count} etkinlik</span>
              </button>
            );
          })}
        </div>
      )}

      {formEvent !== undefined && cities && (
        <EventForm
          event={formEvent}
          date={formEvent ? dateKeyFromInstant(formEvent.seriesStartAt) : selectedDate}
          cities={cities}
          onClose={() => setFormEvent(undefined)}
          onSaved={() => {
            setFormEvent(undefined);
            setReloadKey((value) => value + 1);
          }}
        />
      )}
      {confirmDialog}
    </section>
  );
}
