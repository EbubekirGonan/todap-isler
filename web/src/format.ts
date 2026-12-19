import type { TaskStatus } from './api';

export const STATUS_LABELS: Record<TaskStatus, string> = {
  planning: 'Planlama aşamasında',
  in_progress: 'İşlemde',
  nearly_done: 'Bitmek üzere',
  done: 'Bitti',
};

// Görev geçmişindeki alan adlarının Türkçe karşılıkları. Bilinmeyen alanlar olduğu gibi gösterilir.
const HISTORY_LABELS: Record<string, string> = {
  created: 'Görevi oluşturdu',
  deleted: 'Görevi sildi',
  owner: 'Katkı sağlayanları değiştirdi',
  support: 'Destek oldu',
  title: 'Başlığı değiştirdi',
  status: 'Durumu değiştirdi',
  team_only: 'Görünürlüğü değiştirdi',
  city: 'Şehir kısıtını değiştirdi',
  estimated_people: 'Tahmini kişi sayısını değiştirdi',
  description: 'Açıklamayı değiştirdi',
  comment: 'Yorum ekledi',
  due_date: 'Son tarihi değiştirdi',
  target_date: 'Ara hedef tarihini değiştirdi',
  project_id: 'Faaliyeti değiştirdi',
};

export function historyLabel(field: string): string {
  return HISTORY_LABELS[field] ?? field;
}

// Tarih alanı (YYYY-MM-DD) saat dilimi kaymadan gün.ay.yıl olarak gösterilir.
export function formatDateOnly(value: string): string {
  const [year, month, day] = value.split('-');
  return `${day}.${month}.${year}`;
}

// Kartta gösterilecek son tarih etiketi; tarih yoksa null döner.
export function dueDateLabel(task: { dueDate: string | null }): string | null {
  return task.dueDate ? `Son tarih: ${formatDateOnly(task.dueDate)}` : null;
}

const dateTimeFormatter = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const dateFormatter = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const timeFormatter = new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatDateTime(value: string): string {
  return dateTimeFormatter.format(new Date(value));
}

export function formatDate(value: string): string {
  return dateFormatter.format(new Date(value));
}

export function formatTime(value: string): string {
  return timeFormatter.format(new Date(value));
}
