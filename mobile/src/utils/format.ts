import type { DateRangePreset } from '@/store/authStore';

export function formatInrFromPaise(amountPaise: number, currency = 'INR'): string {
  const major = amountPaise / 100;
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      minimumFractionDigits: amountPaise % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2
    }).format(major);
  } catch {
    return `₹${major.toFixed(amountPaise % 100 === 0 ? 0 : 2)}`;
  }
}

export function rupeesInputToPaise(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, '');
  if (!cleaned || !/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const [wholePart = '0', decPart = ''] = cleaned.split('.');
  const whole = Number.parseInt(wholePart, 10);
  const paise = Number.parseInt(decPart.padEnd(2, '0'), 10);
  const total = whole * 100 + paise;
  return Number.isSafeInteger(total) ? total : null;
}

export function formatDateShort(isoDate?: string | null): string {
  if (!isoDate) return '—';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

export function getDateRangeFromPreset(preset: DateRangePreset): {
  fromDate: string;
  toDate: string;
  label: string;
} {
  const now = new Date();
  const to = new Date(now);
  to.setHours(23, 59, 59, 999);

  const from = new Date(now);
  from.setHours(0, 0, 0, 0);

  switch (preset) {
    case '7D':
      from.setDate(from.getDate() - 6);
      return { fromDate: from.toISOString(), toDate: to.toISOString(), label: 'Last 7 days' };
    case '30D':
      from.setDate(from.getDate() - 29);
      return { fromDate: from.toISOString(), toDate: to.toISOString(), label: 'Last 30 days' };
    case '90D':
      from.setDate(from.getDate() - 89);
      return { fromDate: from.toISOString(), toDate: to.toISOString(), label: 'Last 90 days' };
    case 'THIS_MONTH':
      from.setDate(1);
      return { fromDate: from.toISOString(), toDate: to.toISOString(), label: 'This month' };
  }
}

export function createIdempotencyKey(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${random}`;
}

export function compareNaturalLoginIds(a: string, b: string): number {
  const partsA = a.match(/\d+|[^\d]+/g) ?? [];
  const partsB = b.match(/\d+|[^\d]+/g) ?? [];
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i += 1) {
    const segA = partsA[i] ?? '';
    const segB = partsB[i] ?? '';
    if (segA === segB) continue;
    const isNumA = /^\d+$/.test(segA);
    const isNumB = /^\d+$/.test(segB);
    if (isNumA && isNumB) {
      const diff = Number(segA) - Number(segB);
      if (diff !== 0) return diff;
    }
    const upperA = segA.toUpperCase();
    const upperB = segB.toUpperCase();
    if (upperA !== upperB) return upperA < upperB ? -1 : 1;
  }
  return 0;
}

export function sortUsersByLoginId<
  T extends { id: string; name: string; loginId?: string | null }
>(users: readonly T[], sortOrder: 'asc' | 'desc' = 'asc'): T[] {
  return [...users].sort((a, b) => {
    const idA = a.loginId?.trim() ?? '';
    const idB = b.loginId?.trim() ?? '';
    if (idA && !idB) return -1;
    if (!idA && idB) return 1;
    if (idA && idB) {
      const idCmp = compareNaturalLoginIds(idA, idB);
      if (idCmp !== 0) {
        return sortOrder === 'desc' ? -idCmp : idCmp;
      }
    }
    const nameCmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    if (nameCmp !== 0) {
      return sortOrder === 'desc' ? -nameCmp : nameCmp;
    }
    return a.id.localeCompare(b.id);
  });
}
