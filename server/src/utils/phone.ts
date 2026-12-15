/**
 * Normalizes phone strings for storage and cross-sibling guardian matching
 * without mutating existing student documents.
 */
export function normalizePhone(raw: string): string {
  return raw.replace(/[\s()-]/g, '').trim();
}

export function extractPhoneDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function phonesMatch(a: string, b: string): boolean {
  const normA = normalizePhone(a);
  const normB = normalizePhone(b);
  if (normA && normB && normA === normB) {
    return true;
  }
  const digitsA = extractPhoneDigits(a);
  const digitsB = extractPhoneDigits(b);
  if (!digitsA || !digitsB) {
    return false;
  }
  if (digitsA === digitsB) {
    return true;
  }
  if (digitsA.length >= 10 && digitsB.length >= 10) {
    return digitsA.slice(-10) === digitsB.slice(-10);
  }
  return false;
}

export function buildTrailingPhoneRegex(raw: string): RegExp | null {
  const digits = extractPhoneDigits(raw);
  if (digits.length < 7) {
    return null;
  }
  const suffix = digits.length >= 10 ? digits.slice(-10) : digits;
  const pattern = `${suffix.split('').join('[\\s()-]*')}$`;
  return new RegExp(pattern);
}
