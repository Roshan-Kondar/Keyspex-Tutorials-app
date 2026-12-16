import type { MaterialType } from '@/types/api';

export const MAX_MATERIAL_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export function isFileWithin10MbLimit(sizeBytes: number | null | undefined): boolean {
  if (typeof sizeBytes !== 'number' || Number.isNaN(sizeBytes) || sizeBytes < 0) {
    return false;
  }
  return sizeBytes <= MAX_MATERIAL_FILE_BYTES;
}

export function formatCompressionSavings(
  originalBytes: number | null | undefined,
  compressedBytes: number | null | undefined
): string {
  if (!originalBytes || !compressedBytes || originalBytes <= 0) {
    return '';
  }
  if (compressedBytes >= originalBytes) {
    return 'Optimized for upload';
  }
  const savedPct = Math.round(((originalBytes - compressedBytes) / originalBytes) * 100);
  return `Saved ${savedPct}% space`;
}

export function formatMinutesToDuration(totalMinutes: number): string {
  if (totalMinutes <= 0) return '0m';
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function validateAssessmentMarkEntry(params: {
  obtainedMarksText: string;
  isAbsent: boolean;
  maxMarks: number;
}): { valid: boolean; obtainedMarks: number | null; error?: string } {
  if (params.isAbsent) {
    return { valid: true, obtainedMarks: null };
  }
  const trimmed = params.obtainedMarksText.trim();
  if (!trimmed) {
    return { valid: false, obtainedMarks: null, error: 'Enter marks or mark Absent' };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { valid: false, obtainedMarks: null, error: 'Marks must be 0 or higher' };
  }
  if (parsed > params.maxMarks) {
    return { valid: false, obtainedMarks: null, error: `Cannot exceed ${params.maxMarks}` };
  }
  return { valid: true, obtainedMarks: Math.round(parsed * 100) / 100 };
}

export function getMaterialTypeLabel(type: MaterialType): string {
  switch (type) {
    case 'PDF':
      return 'PDF Document';
    case 'IMAGE':
      return 'Photo';
    case 'LINK':
      return 'Web Link';
    case 'NOTE':
      return 'Text Note';
  }
}
