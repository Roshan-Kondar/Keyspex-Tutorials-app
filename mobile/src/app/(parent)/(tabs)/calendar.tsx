import { CalendarCheck2, GraduationCap } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ParentHeader } from '@/components/parent/ParentHeader';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { CalendarGrid, type CalendarLegendItem } from '@/components/ui/CalendarGrid';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge, type BadgeTone } from '@/components/ui/StatusBadge';
import { useParentChildCalendar, useParentChildren } from '@/hooks/useParentData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { AttendanceStatus } from '@/types/api';
import { formatDateShort } from '@/utils/format';
import {
  DAY_FULL_LABELS,
  getDayOfWeekFromDateKey,
  getLocalMonthKey,
  getLocalTodayDateKey
} from '@/utils/studentHelpers';

type CalendarListFilter = 'ALL' | 'EXAMS' | AttendanceStatus;

const LEGEND_ITEMS: CalendarLegendItem[] = [
  { label: 'Present', color: Palette.success },
  { label: 'Absent', color: Palette.error },
  { label: 'Late', color: Palette.warning },
  { label: 'Excused', color: Palette.primaryBlue },
  { label: 'Exam', color: Palette.orange }
];

const FILTER_OPTIONS: { key: CalendarListFilter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'EXAMS', label: 'Exams' },
  { key: 'PRESENT', label: 'Present' },
  { key: 'ABSENT', label: 'Absent' },
  { key: 'LATE', label: 'Late' },
  { key: 'EXCUSED', label: 'Excused' }
];

function getAttendanceDotColor(status: AttendanceStatus): string {
  switch (status) {
    case 'PRESENT':
      return Palette.success;
    case 'ABSENT':
      return Palette.error;
    case 'LATE':
      return Palette.warning;
    case 'EXCUSED':
      return Palette.primaryBlue;
  }
}

function getAttendanceTone(status?: AttendanceStatus | null): BadgeTone {
  switch (status) {
    case 'PRESENT':
      return 'success';
    case 'ABSENT':
      return 'error';
    case 'LATE':
      return 'warning';
    case 'EXCUSED':
      return 'info';
    default:
      return 'neutral';
  }
}

export default function ParentCalendarScreen() {
  const insets = useSafeAreaInsets();
  const todayDateKey = getLocalTodayDateKey();
  const [monthKey, setMonthKey] = useState<string>(() => getLocalMonthKey());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayDateKey);
  const [filter, setFilter] = useState<CalendarListFilter>('ALL');

  const {
    activeChild,
    isLoading: childrenLoading,
    isError: childrenError,
    error: childrenErrObj,
    refetch: refetchChildren
  } = useParentChildren();
  const { data, isLoading, isError, error, refetch, isRefetching } = useParentChildCalendar(
    activeChild?.id,
    { month: monthKey }
  );

  const attendanceByDate = useMemo(() => {
    const map = new Map<string, NonNullable<typeof data>['attendanceRecords'][number]>();
    for (const rec of data?.attendanceRecords ?? []) {
      map.set(rec.dateKey, rec);
    }
    return map;
  }, [data?.attendanceRecords]);

  const examsByDate = useMemo(() => {
    const map = new Map<string, NonNullable<typeof data>['exams']>();
    for (const exam of data?.exams ?? []) {
      const existing = map.get(exam.dateKey) ?? [];
      existing.push(exam);
      map.set(exam.dateKey, existing);
    }
    return map;
  }, [data?.exams]);

  const getDayDots = useCallback(
    (dateKey: string): string[] => {
      const dots: string[] = [];
      const rec = attendanceByDate.get(dateKey);
      if (rec) {
        dots.push(getAttendanceDotColor(rec.status));
      }
      if ((examsByDate.get(dateKey)?.length ?? 0) > 0) {
        dots.push(Palette.orange);
      }
      return dots;
    },
    [attendanceByDate, examsByDate]
  );

  const handleMonthChange = (nextMonthKey: string) => {
    setMonthKey(nextMonthKey);
    if (todayDateKey.startsWith(`${nextMonthKey}-`)) {
      setSelectedDateKey(todayDateKey);
    } else {
      setSelectedDateKey(`${nextMonthKey}-01`);
    }
  };

  if (childrenLoading || (activeChild && isLoading)) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.pad}>
          <ParentHeader title="Calendar" />
          <LoadingSkeleton count={4} />
        </View>
      </SafeAreaView>
    );
  }

  if (childrenError || isError) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.pad}>
          <ParentHeader title="Calendar" />
          <ErrorState
            message={getErrorMessage(childrenErrObj ?? error)}
            onRetry={() => {
              void refetchChildren();
              if (activeChild) void refetch();
            }}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (!activeChild || !data) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.pad}>
          <ParentHeader title="Calendar" />
          <EmptyState
            title="No linked child found"
            message="Ask your coaching institute owner to link your parent login to your child."
          />
        </View>
      </SafeAreaView>
    );
  }

  const selectedDayOfWeek = getDayOfWeekFromDateKey(selectedDateKey);
  const selectedAttendance = attendanceByDate.get(selectedDateKey) ?? null;
  const selectedExams = examsByDate.get(selectedDateKey) ?? [];

  const filteredRecords =
    filter === 'EXAMS'
      ? []
      : filter === 'ALL'
        ? data.attendanceRecords
        : data.attendanceRecords.filter((r) => r.status === filter);

  const showExamsSection = filter === 'ALL' || filter === 'EXAMS';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View pointerEvents="none" style={styles.orbBlue} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 108 + insets.bottom }
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={Palette.primaryBlue}
          />
        }
      >
        <ParentHeader title="Calendar" />

        <GlassCard variant="blue">
          <View style={styles.heroHeader}>
            <View style={styles.pill}>
              <CalendarCheck2 size={13} color={Palette.white} />
              <Text style={styles.pillText}>Attendance & Exam Dates</Text>
            </View>
            <Text style={styles.pctText}>{data.summary.attendancePct}%</Text>
          </View>

          <View style={styles.statsRow}>
            <View style={styles.statCell}>
              <Text style={styles.statVal} numberOfLines={1} adjustsFontSizeToFit>
                {data.summary.present}
              </Text>
              <Text style={styles.statLbl} numberOfLines={1}>Present</Text>
            </View>
            <View style={styles.statCell}>
              <Text style={[styles.statVal, { color: '#FFD6D6' }]} numberOfLines={1} adjustsFontSizeToFit>
                {data.summary.absent}
              </Text>
              <Text style={styles.statLbl} numberOfLines={1}>Absent</Text>
            </View>
            <View style={styles.statCell}>
              <Text style={[styles.statVal, { color: '#FFE0B8' }]} numberOfLines={1} adjustsFontSizeToFit>
                {data.summary.late}
              </Text>
              <Text style={styles.statLbl} numberOfLines={1}>Late</Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statVal} numberOfLines={1} adjustsFontSizeToFit>
                {data.summary.excused}
              </Text>
              <Text style={styles.statLbl} numberOfLines={1}>Excused</Text>
            </View>
            <View style={styles.statCell}>
              <Text style={[styles.statVal, { color: '#FFE0B8' }]} numberOfLines={1} adjustsFontSizeToFit>
                {data.summary.examsCount}
              </Text>
              <Text style={styles.statLbl} numberOfLines={1}>Exams</Text>
            </View>
          </View>
        </GlassCard>

        <CalendarGrid
          monthKey={monthKey}
          selectedDateKey={selectedDateKey}
          todayDateKey={todayDateKey}
          onSelectDate={setSelectedDateKey}
          onChangeMonth={handleMonthChange}
          getDayDots={getDayDots}
          legend={LEGEND_ITEMS}
        />

        <SurfaceCard style={styles.detailCard}>
          <View style={styles.detailHeader}>
            <View style={styles.detailMain}>
              <Text style={styles.detailDate}>
                {DAY_FULL_LABELS[selectedDayOfWeek]} • {formatDateShort(`${selectedDateKey}T12:00:00Z`)}
              </Text>
              <Text style={styles.detailSub}>
                {selectedAttendance
                  ? selectedAttendance.remarks ||
                    `Student was marked ${selectedAttendance.status.toLowerCase()} on this day.`
                  : 'No attendance recorded for this date.'}
              </Text>
            </View>
            <StatusBadge
              label={selectedAttendance ? selectedAttendance.status : 'NOT MARKED'}
              tone={getAttendanceTone(selectedAttendance?.status)}
            />
          </View>

          {selectedExams.length > 0 ? (
            <View style={styles.dayExamsBox}>
              <View style={styles.dayExamsHeader}>
                <GraduationCap size={14} color={Palette.deepOrange} />
                <Text style={styles.dayExamsHeading}>Exam Scheduled on This Day</Text>
              </View>
              {selectedExams.map((exam) => (
                <View key={exam.id} style={styles.dayExamRow}>
                  <Text style={styles.dayExamTitle}>{exam.title}</Text>
                  <Text style={styles.dayExamSub}>
                    {exam.subjectName} • {exam.examType.replace('_', ' ')} • Max {exam.maxMarks}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </SurfaceCard>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.key;
            return (
              <AnimatedPressable
                key={opt.key}
                onPress={() => setFilter(opt.key)}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {opt.label}
                </Text>
              </AnimatedPressable>
            );
          })}
        </ScrollView>

        {showExamsSection && data.exams.length > 0 ? (
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionTitle}>Monthly Exam Schedule ({data.exams.length})</Text>
            {data.exams.map((exam) => (
              <SurfaceCard key={exam.id} style={styles.logCard}>
                <View style={styles.logRow}>
                  <View style={styles.detailMain}>
                    <Text style={styles.logTitle}>{exam.title}</Text>
                    <Text style={styles.logSub}>
                      {exam.subjectName} • {formatDateShort(exam.examDate)} • Max {exam.maxMarks}
                    </Text>
                  </View>
                  <StatusBadge label={exam.examType.replace('_', ' ')} tone="warning" />
                </View>
              </SurfaceCard>
            ))}
          </View>
        ) : null}

        {filter !== 'EXAMS' ? (
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionTitle}>
              Attendance Log ({filteredRecords.length})
            </Text>
            {filteredRecords.length === 0 ? (
              <EmptyState
                title="No matching attendance records"
                message="Try another month or status filter."
              />
            ) : (
              <SurfaceCard style={styles.listCard}>
                {filteredRecords.map((rec, idx) => (
                  <AnimatedPressable
                    key={rec.id}
                    onPress={() => setSelectedDateKey(rec.dateKey)}
                    style={[styles.recRow, idx > 0 && styles.rowBorder]}
                  >
                    <View style={styles.detailMain}>
                      <Text style={styles.logTitle}>
                        {DAY_FULL_LABELS[getDayOfWeekFromDateKey(rec.dateKey)]} •{' '}
                        {formatDateShort(`${rec.dateKey}T12:00:00Z`)}
                      </Text>
                      {rec.remarks ? <Text style={styles.logSub}>{rec.remarks}</Text> : null}
                    </View>
                    <StatusBadge label={rec.status} tone={getAttendanceTone(rec.status)} />
                  </AnimatedPressable>
                ))}
              </SurfaceCard>
            )}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.background },
  pad: { flex: 1, padding: Spacing.lg },
  content: { padding: Spacing.lg, paddingBottom: 108, gap: Spacing.md },
  orbBlue: {
    position: 'absolute',
    top: -60,
    right: -40,
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: 'rgba(23, 105, 210, 0.08)'
  },
  heroHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.18)'
  },
  pillText: { ...Typography.caption, fontWeight: '700', color: Palette.white },
  pctText: { ...Typography.hero, fontSize: 24, color: Palette.white },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)'
  },
  statCell: {
    flexGrow: 1,
    flexBasis: '28%',
    minWidth: 84,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: Radii.md,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.xs,
    alignItems: 'center',
    gap: 2
  },
  statVal: { ...Typography.title, fontSize: 20, color: Palette.white },
  statLbl: { ...Typography.caption, fontWeight: '600', color: 'rgba(255,255,255,0.9)' },
  detailCard: { gap: Spacing.sm },
  detailHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.md },
  detailMain: { flex: 1, minWidth: 0, gap: 2 },
  detailDate: { ...Typography.section, color: Palette.textPrimary },
  detailSub: { ...Typography.body, color: Palette.textSecondary },
  dayExamsBox: {
    backgroundColor: Palette.softOrange,
    borderWidth: 1,
    borderColor: Palette.orangeBorder,
    borderRadius: Radii.md,
    padding: Spacing.md,
    gap: 6
  },
  dayExamsHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dayExamsHeading: { ...Typography.caption, color: Palette.deepOrange, fontWeight: '700' },
  dayExamRow: { gap: 2 },
  dayExamTitle: { ...Typography.bodyStrong, color: Palette.textPrimary },
  dayExamSub: { ...Typography.caption, color: Palette.textSecondary },
  filterRow: { gap: Spacing.sm, paddingVertical: 2 },
  filterChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border
  },
  filterChipActive: { backgroundColor: Palette.primaryBlue, borderColor: Palette.primaryBlue },
  filterText: { ...Typography.bodyStrong, fontSize: 13, color: Palette.textSecondary },
  filterTextActive: { color: Palette.white, fontWeight: '700' },
  sectionBlock: { gap: Spacing.sm },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  logCard: { gap: Spacing.xs },
  logRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.md },
  logTitle: { ...Typography.bodyStrong, color: Palette.textPrimary },
  logSub: { ...Typography.caption, color: Palette.textSecondary },
  listCard: { paddingVertical: Spacing.xs },
  recRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    gap: Spacing.md
  },
  rowBorder: { borderTopWidth: 1, borderTopColor: Palette.border }
});
