/**
 * All financial values are stored and computed strictly in integer minor units
 * (e.g. paise for INR, where 100 paise = 1 INR) to eliminate floating-point drift.
 */

export function assertSafeMinorUnits(amountPaise: number, label = 'amountPaise'): void {
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 0) {
    throw new Error(`${label} must be a non-negative safe integer in minor units`);
  }
}

export function assertPositiveMinorUnits(amountPaise: number, label = 'amountPaise'): void {
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw new Error(`${label} must be a positive safe integer in minor units`);
  }
}

export function sumMinorUnits(values: readonly number[]): number {
  let total = 0;
  for (const val of values) {
    assertSafeMinorUnits(val, 'lineItemPaise');
    total += val;
    if (!Number.isSafeInteger(total)) {
      throw new Error('Financial sum exceeded safe integer bounds');
    }
  }
  return total;
}

export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees) || rupees < 0) {
    throw new Error('Rupee amount must be a finite non-negative number');
  }
  return Math.round(rupees * 100);
}

export function formatCurrencyFromPaise(amountPaise: number, currency = 'INR'): string {
  const major = amountPaise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: amountPaise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  }).format(major);
}
