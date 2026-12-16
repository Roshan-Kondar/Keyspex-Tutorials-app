import { describe, expect, it } from 'vitest';
import {
  formatCompressionSavings,
  formatMinutesToDuration,
  getMaterialTypeLabel,
  isFileWithin10MbLimit,
  MAX_MATERIAL_FILE_BYTES,
  validateAssessmentMarkEntry
} from '../src/utils/teacherHelpers';

describe('Teacher Portal Helpers — Upload Limits, Compression, Lectures & Marks', () => {
  it('enforces strict 10 MB per-file limit and formats compression savings', () => {
    expect(MAX_MATERIAL_FILE_BYTES).toBe(10 * 1024 * 1024);
    expect(isFileWithin10MbLimit(10 * 1024 * 1024)).toBe(true);
    expect(isFileWithin10MbLimit(512 * 1024)).toBe(true);
    expect(isFileWithin10MbLimit(10 * 1024 * 1024 + 1)).toBe(false);
    expect(isFileWithin10MbLimit(-1)).toBe(false);
    expect(isFileWithin10MbLimit(null)).toBe(false);

    expect(formatCompressionSavings(4_000_000, 400_000)).toBe('Saved 90% space');
    expect(formatCompressionSavings(500_000, 600_000)).toBe('Optimized for upload');
    expect(formatCompressionSavings(null, 400_000)).toBe('');
  });

  it('validates class test mark entries and absent flags accurately', () => {
    expect(
      validateAssessmentMarkEntry({ obtainedMarksText: '', isAbsent: true, maxMarks: 50 })
    ).toEqual({ valid: true, obtainedMarks: null });

    expect(
      validateAssessmentMarkEntry({ obtainedMarksText: '43.5', isAbsent: false, maxMarks: 50 })
    ).toEqual({ valid: true, obtainedMarks: 43.5 });

    expect(
      validateAssessmentMarkEntry({ obtainedMarksText: '51', isAbsent: false, maxMarks: 50 }).valid
    ).toBe(false);

    expect(
      validateAssessmentMarkEntry({ obtainedMarksText: '-1', isAbsent: false, maxMarks: 50 }).valid
    ).toBe(false);

    expect(
      validateAssessmentMarkEntry({ obtainedMarksText: '', isAbsent: false, maxMarks: 50 }).valid
    ).toBe(false);
  });

  it('formats lecture durations and material type labels cleanly', () => {
    expect(formatMinutesToDuration(0)).toBe('0m');
    expect(formatMinutesToDuration(45)).toBe('45m');
    expect(formatMinutesToDuration(120)).toBe('2h');
    expect(formatMinutesToDuration(135)).toBe('2h 15m');

    expect(getMaterialTypeLabel('IMAGE')).toBe('Photo');
    expect(getMaterialTypeLabel('PDF')).toBe('PDF Document');
    expect(getMaterialTypeLabel('LINK')).toBe('Web Link');
    expect(getMaterialTypeLabel('NOTE')).toBe('Text Note');
  });
});
