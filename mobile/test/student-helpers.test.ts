import { describe, expect, it } from 'vitest';
import { useAuthStore } from '../src/store/authStore';
import type { StudentTimetableItem } from '../src/types/api';
import {
  buildCalendarMonthCells,
  classifyTimeSlot,
  formatFileSize,
  formatMonthTitle,
  formatScoreLabel,
  getDayOfWeekFromDateKey,
  groupTimetableByDay,
  pickCurrentOrNextSlot,
  shiftMonthKey
} from '../src/utils/studentHelpers';

describe('Student Portal Helpers & Session Routing State', () => {
  it('groups and sorts timetable slots by day and startMinute', () => {
    const sample: StudentTimetableItem[] = [
      {
        id: 't2',
        dayOfWeek: 'MONDAY',
        startTime: '10:15',
        endTime: '11:45',
        startMinute: 615,
        endMinute: 705,
        periodLabel: 'Batch A',
        subjectId: 's2',
        subjectName: 'Math',
        subjectCode: 'MATH',
        teacherName: 'Prof. Joshi'
      },
      {
        id: 't1',
        dayOfWeek: 'MONDAY',
        startTime: '08:30',
        endTime: '10:00',
        startMinute: 510,
        endMinute: 600,
        periodLabel: 'Batch A',
        subjectId: 's1',
        subjectName: 'Physics',
        subjectCode: 'PHY',
        teacherName: 'Dr. Kulkarni'
      }
    ];

    const grouped = groupTimetableByDay(sample);
    expect(grouped.MONDAY.map((x) => x.id)).toEqual(['t1', 't2']);
    expect(grouped.SUNDAY).toHaveLength(0);

    expect(classifyTimeSlot(510, 600, true, 540)).toBe('LIVE');
    expect(classifyTimeSlot(510, 600, true, 480)).toBe('UPCOMING');
    expect(classifyTimeSlot(510, 600, true, 605)).toBe('DONE');
    expect(classifyTimeSlot(510, 600, false, 540)).toBe('SCHEDULED');

    expect(pickCurrentOrNextSlot(sample, 540)?.slot.id).toBe('t1');
    expect(pickCurrentOrNextSlot(sample, 605)?.slot.id).toBe('t2');
    expect(pickCurrentOrNextSlot(sample, 800)).toBeNull();
  });

  it('formats file sizes and exam score labels cleanly', () => {
    expect(formatFileSize(undefined)).toBe('');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(4096)).toBe('4 KB');
    expect(formatFileSize(1572864)).toBe('1.5 MB');

    expect(formatScoreLabel(42, 50, false)).toBe('42 / 50');
    expect(formatScoreLabel(null, 50, true)).toBe('Absent / 50');
  });

  it('stores Student session with loginId and mustChangePassword flag', () => {
    const store = useAuthStore.getState();
    store.clearSession();
    store.setSession({
      id: 'stu-u1',
      name: 'Aarav Sharma',
      loginId: 'KSPX-0001',
      role: 'STUDENT',
      instituteId: 'inst-1',
      instituteName: 'Keyspex Tutorials',
      currency: 'INR',
      mustChangePassword: true
    });

    const state = useAuthStore.getState();
    expect(state.isAuthenticated).toBe(true);
    expect(state.user?.role).toBe('STUDENT');
    expect(state.user?.loginId).toBe('KSPX-0001');
    expect(state.user?.mustChangePassword).toBe(true);
  });

  it('builds Monday-first calendar month cells, shifts months, and resolves weekdays', () => {
    // December 2026 starts on Tuesday (1 leading blank in Monday-first grid) and has 31 days
    const cells = buildCalendarMonthCells('2026-12');
    expect(cells.length % 7).toBe(0);
    expect(cells[0]).toEqual({ dateKey: null, day: null });
    expect(cells[1]).toEqual({ dateKey: '2026-12-01', day: 1 });
    expect(getDayOfWeekFromDateKey('2026-12-13')).toBe('SUNDAY');
    expect(getDayOfWeekFromDateKey('2026-12-14')).toBe('MONDAY');

    expect(shiftMonthKey('2026-12', 1)).toBe('2027-01');
    expect(shiftMonthKey('2026-01', -1)).toBe('2025-12');
    expect(formatMonthTitle('2026-12')).toContain('2026');
  });
});
