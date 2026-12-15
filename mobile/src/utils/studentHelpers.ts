import type { DayOfWeek, StudentTimetableItem } from '@/types/api';

export const DAY_ORDER: DayOfWeek[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY'
];

export const DAY_SHORT_LABELS: Record<DayOfWeek, string> = {
  MONDAY: 'Mon',
  TUESDAY: 'Tue',
  WEDNESDAY: 'Wed',
  THURSDAY: 'Thu',
  FRIDAY: 'Fri',
  SATURDAY: 'Sat',
  SUNDAY: 'Sun'
};

export const DAY_FULL_LABELS: Record<DayOfWeek, string> = {
  MONDAY: 'Monday',
  TUESDAY: 'Tuesday',
  WEDNESDAY: 'Wednesday',
  THURSDAY: 'Thursday',
  FRIDAY: 'Friday',
  SATURDAY: 'Saturday',
  SUNDAY: 'Sunday'
};

const JS_DAY_TO_ENUM: DayOfWeek[] = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY'
];

export function getTodayDayEnum(date = new Date()): DayOfWeek {
  return JS_DAY_TO_ENUM[date.getDay()] ?? 'MONDAY';
}

export function getNowMinutes(date = new Date()): number {
  return date.getHours() * 60 + date.getMinutes();
}

export type SlotTimingState = 'LIVE' | 'UPCOMING' | 'DONE' | 'SCHEDULED';

export function classifyTimeSlot(
  startMinute: number,
  endMinute: number,
  isToday: boolean,
  nowMinute: number
): SlotTimingState {
  if (!isToday) return 'SCHEDULED';
  if (nowMinute >= startMinute && nowMinute < endMinute) return 'LIVE';
  if (nowMinute < startMinute) return 'UPCOMING';
  return 'DONE';
}

export function pickCurrentOrNextSlot(
  slots: StudentTimetableItem[],
  nowMinute: number
): { slot: StudentTimetableItem; state: 'LIVE' | 'UPCOMING' } | null {
  const sorted = [...slots].sort((a, b) => a.startMinute - b.startMinute);
  const live = sorted.find((s) => nowMinute >= s.startMinute && nowMinute < s.endMinute);
  if (live) {
    return { slot: live, state: 'LIVE' };
  }
  const upcoming = sorted.find((s) => s.startMinute > nowMinute);
  if (upcoming) {
    return { slot: upcoming, state: 'UPCOMING' };
  }
  return null;
}

export function groupTimetableByDay(
  entries: StudentTimetableItem[]
): Record<DayOfWeek, StudentTimetableItem[]> {
  const grouped: Record<DayOfWeek, StudentTimetableItem[]> = {
    MONDAY: [],
    TUESDAY: [],
    WEDNESDAY: [],
    THURSDAY: [],
    FRIDAY: [],
    SATURDAY: [],
    SUNDAY: []
  };

  for (const item of entries) {
    grouped[item.dayOfWeek].push(item);
  }

  for (const day of DAY_ORDER) {
    grouped[day].sort((a, b) => a.startMinute - b.startMinute);
  }

  return grouped;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatScoreLabel(
  obtainedMarks: number | null,
  maxMarks: number,
  isAbsent: boolean
): string {
  if (isAbsent || obtainedMarks === null) {
    return `Absent / ${maxMarks}`;
  }
  return `${obtainedMarks} / ${maxMarks}`;
}

export interface CalendarCell {
  dateKey: string | null;
  day: number | null;
}

export const CALENDAR_WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function getLocalTodayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalMonthKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function parseMonthKey(monthKey: string): { year: number; monthIndex: number } {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number.parseInt(yStr ?? '', 10);
  const monthNum = Number.parseInt(mStr ?? '', 10);
  if (!Number.isFinite(year) || !Number.isFinite(monthNum) || monthNum < 1 || monthNum > 12) {
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth() };
  }
  return { year, monthIndex: monthNum - 1 };
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const { year, monthIndex } = parseMonthKey(monthKey);
  const shifted = new Date(Date.UTC(year, monthIndex + deltaMonths, 1));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatMonthTitle(monthKey: string): string {
  const { year, monthIndex } = parseMonthKey(monthKey);
  const d = new Date(Date.UTC(year, monthIndex, 15));
  return d.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  });
}

export function getDayOfWeekFromDateKey(dateKey: string): DayOfWeek {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const y = Number.parseInt(yStr ?? '', 10);
  const m = Number.parseInt(mStr ?? '', 10);
  const d = Number.parseInt(dStr ?? '', 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return 'MONDAY';
  }
  const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return JS_DAY_TO_ENUM[utcDay] ?? 'MONDAY';
}

export function buildCalendarMonthCells(monthKey: string): CalendarCell[] {
  const { year, monthIndex } = parseMonthKey(monthKey);
  const firstDayUtc = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  // Convert Sunday=0..Saturday=6 into Monday-first offset 0..6
  const leadingBlanks = (firstDayUtc + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

  const cells: CalendarCell[] = [];
  for (let i = 0; i < leadingBlanks; i += 1) {
    cells.push({ dateKey: null, day: null });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    cells.push({ dateKey, day });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ dateKey: null, day: null });
  }
  return cells;
}
