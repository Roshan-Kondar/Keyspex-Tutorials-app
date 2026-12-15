import {
  BookCheck,
  CalendarClock,
  ClipboardList,
  Clock,
  GraduationCap,
  MapPin,
  UserCheck
} from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { CalendarGrid, type CalendarLegendItem } from '@/components/ui/CalendarGrid';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useStudentCalendar } from '@/hooks/useStudentData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import { formatDateShort } from '@/utils/format';
import {
  DAY_FULL_LABELS,
  getDayOfWeekFromDateKey,
  getLocalMonthKey,
  getLocalTodayDateKey
} from '@/utils/studentHelpers';

type CalendarFilter = 'ALL' | 'EXAMS' | 'TASKS' | 'TIMETABLE';

const CALENDAR_LEGEND: CalendarLegendItem[] = [
  { label: 'Exam', color: Palette.error },
  { label: 'Classwork / HW', color: Palette.success },
  { label: 'Timetable', color: Palette.primaryBlue }
];

const FILTER_OPTIONS: { key: CalendarFilter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'EXAMS', label: 'Exams' },
  { key: 'TASKS', label: 'Classwork / HW' },
  { key: 'TIMETABLE', label: 'Timetable' }
];

export default function StudentCalendarScreen() {
  const insets = useSafeAreaInsets();
  const todayDateKey = getLocalTodayDateKey();
  const [monthKey, setMonthKey] = useState<string>(() => getLocalMonthKey());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayDateKey);
  const [filter, setFilter] = useState<CalendarFilter>('ALL');

  const { data, isLoading, isError, error, refetch, isRefetching } = useStudentCalendar(monthKey);

  const examsByDate = useMemo(() => {
    const map = new Map<string, NonNullable<typeof data>['exams']>();
    for (const exam of data?.exams ?? []) {
      const existing = map.get(exam.dateKey) ?? [];
      existing.push(exam);
      map.set(exam.dateKey, existing);
    }
    return map;
  }, [data?.exams]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, NonNullable<typeof data>['tasks']>();
    for (const task of data?.tasks ?? []) {
      const keys = new Set<string>([task.assignedDateKey]);
      if (task.dueDateKey) {
        keys.add(task.dueDateKey);
      }
      for (const k of keys) {
        const existing = map.get(k) ?? [];
        existing.push(task);
        map.set(k, existing);
      }
    }
    return map;
  }, [data?.tasks]);

  const getDayDots = useCallback(
    (dateKey: string): string[] => {
      const dots: string[] = [];
      if ((examsByDate.get(dateKey)?.length ?? 0) > 0) {
        dots.push(Palette.error);
      }
      if ((tasksByDate.get(dateKey)?.length ?? 0) > 0) {
        dots.push(Palette.success);
      }
      const weekday = getDayOfWeekFromDateKey(dateKey);
      if ((data?.timetableByDay[weekday]?.length ?? 0) > 0) {
        dots.push(Palette.primaryBlue);
      }
      return dots;
    },
    [data?.timetableByDay, examsByDate, tasksByDate]
  );

  const handleMonthChange = (nextMonthKey: string) => {
    setMonthKey(nextMonthKey);
    if (todayDateKey.startsWith(`${nextMonthKey}-`)) {
      setSelectedDateKey(todayDateKey);
    } else {
      setSelectedDateKey(`${nextMonthKey}-01`);
    }
  };

  if (isLoading) {
    return (
      <View style={styles.pad}>
        <LoadingSkeleton count={4} />
      </View>
    );
  }

  if (isError || !data) {
    return (
      <View style={styles.pad}>
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      </View>
    );
  }

  const selectedDayOfWeek = getDayOfWeekFromDateKey(selectedDateKey);
  const selectedExams = examsByDate.get(selectedDateKey) ?? [];
  const selectedTasks = tasksByDate.get(selectedDateKey) ?? [];
  const selectedTimetable = data.timetableByDay[selectedDayOfWeek] ?? [];

  const showExams = filter === 'ALL' || filter === 'EXAMS';
  const showTasks = filter === 'ALL' || filter === 'TASKS';
  const showTimetable = filter === 'ALL' || filter === 'TIMETABLE';

  const hasVisibleItems =
    (showExams && selectedExams.length > 0) ||
    (showTasks && selectedTasks.length > 0) ||
    (showTimetable && selectedTimetable.length > 0);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: Spacing.xxxl + insets.bottom }
      ]}
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={() => void refetch()}
          tintColor={Palette.primaryBlue}
        />
      }
    >
      <GlassCard variant="blue">
        <View style={styles.summaryTop}>
          <View style={styles.pill}>
            <CalendarClock size={13} color={Palette.white} />
            <Text style={styles.pillText}>Monthly Academic Planner</Text>
          </View>
        </View>
        <View style={styles.summaryStats}>
          <View style={styles.statBox}>
            <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
              {data.summary.examsCount}
            </Text>
            <Text style={styles.statLabel} numberOfLines={1}>Exams</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statBox}>
            <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
              {data.summary.classworkCount + data.summary.homeworkCount}
            </Text>
            <Text style={styles.statLabel} numberOfLines={1}>Classwork / HW</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statBox}>
            <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
              {data.summary.scheduledDaysCount}
            </Text>
            <Text style={styles.statLabel} numberOfLines={1}>Class Days</Text>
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
        legend={CALENDAR_LEGEND}
      />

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
              <Text style={[styles.filterText, active && styles.filterTextActive]}>{opt.label}</Text>
            </AnimatedPressable>
          );
        })}
      </ScrollView>

      <View style={styles.dayHeader}>
        <Text style={styles.dayTitle}>
          {DAY_FULL_LABELS[selectedDayOfWeek]} • {formatDateShort(`${selectedDateKey}T12:00:00Z`)}
        </Text>
      </View>

      {!hasVisibleItems ? (
        <EmptyState
          title="Nothing scheduled on this day"
          message="Select another date or switch filter to view exams, classwork, homework, or classes."
        />
      ) : (
        <View style={styles.agendaStack}>
          {showExams && selectedExams.length > 0 ? (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionTitleRow}>
                <GraduationCap size={16} color={Palette.error} />
                <Text style={styles.sectionTitle}>Exams & Tests ({selectedExams.length})</Text>
              </View>
              {selectedExams.map((exam) => (
                <SurfaceCard key={exam.id} style={styles.itemCard}>
                  <View style={styles.itemTop}>
                    <View style={styles.itemMain}>
                      <Text style={styles.itemTitle}>{exam.title}</Text>
                      <Text style={styles.itemSub}>
                        {exam.subjectName} • Max {exam.maxMarks} Marks
                      </Text>
                    </View>
                    <StatusBadge label={exam.examType.replace('_', ' ')} tone="error" />
                  </View>
                  {exam.remarks ? <Text style={styles.itemDesc}>{exam.remarks}</Text> : null}
                </SurfaceCard>
              ))}
            </View>
          ) : null}

          {showTasks && selectedTasks.length > 0 ? (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionTitleRow}>
                <ClipboardList size={16} color={Palette.success} />
                <Text style={styles.sectionTitle}>
                  Classwork & Homework ({selectedTasks.length})
                </Text>
              </View>
              {selectedTasks.map((task) => {
                const isHomework = task.taskType === 'HOMEWORK';
                const isDueToday = task.dueDateKey === selectedDateKey;
                return (
                  <SurfaceCard key={task.id} style={styles.itemCard}>
                    <View style={styles.itemTop}>
                      <View style={styles.itemMain}>
                        <Text style={styles.itemTitle}>{task.title}</Text>
                        <Text style={styles.itemSub}>
                          {task.subjectName} • {task.teacherName}
                        </Text>
                      </View>
                      <StatusBadge
                        label={isHomework ? (isDueToday ? 'HW DUE' : 'HOMEWORK') : 'CLASSWORK'}
                        tone={isHomework ? (isDueToday ? 'warning' : 'success') : 'info'}
                      />
                    </View>
                    {task.description ? <Text style={styles.itemDesc}>{task.description}</Text> : null}
                    {task.dueDateKey ? (
                      <View style={styles.dueRow}>
                        <BookCheck size={13} color={Palette.textSecondary} />
                        <Text style={styles.dueText}>
                          Assigned {formatDateShort(`${task.assignedDateKey}T12:00:00Z`)} • Due{' '}
                          {formatDateShort(`${task.dueDateKey}T12:00:00Z`)}
                        </Text>
                      </View>
                    ) : null}
                  </SurfaceCard>
                );
              })}
            </View>
          ) : null}

          {showTimetable && selectedTimetable.length > 0 ? (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionTitleRow}>
                <Clock size={16} color={Palette.primaryBlue} />
                <Text style={styles.sectionTitle}>Timetable ({selectedTimetable.length})</Text>
              </View>
              {selectedTimetable.map((slot) => (
                <SurfaceCard key={slot.id} style={styles.itemCard}>
                  <View style={styles.itemTop}>
                    <View style={styles.itemMain}>
                      <Text style={styles.itemTitle}>{slot.subjectName}</Text>
                      <Text style={styles.itemSub}>
                        {slot.startTime} – {slot.endTime}
                      </Text>
                    </View>
                    <StatusBadge label={slot.subjectCode || slot.periodLabel} tone="info" />
                  </View>
                  <View style={styles.slotMetaRow}>
                    <View style={styles.metaItem}>
                      <UserCheck size={13} color={Palette.textSecondary} />
                      <Text style={styles.metaText}>{slot.teacherName}</Text>
                    </View>
                    {slot.room ? (
                      <View style={styles.metaItem}>
                        <MapPin size={13} color={Palette.textSecondary} />
                        <Text style={styles.metaText}>{slot.room}</Text>
                      </View>
                    ) : null}
                  </View>
                </SurfaceCard>
              ))}
            </View>
          ) : null}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Palette.background },
  pad: { flex: 1, padding: Spacing.lg, backgroundColor: Palette.background },
  content: { padding: Spacing.lg, paddingBottom: 40, gap: Spacing.md },
  summaryTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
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
  summaryStats: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.md
  },
  statBox: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2, paddingHorizontal: 4 },
  statValue: { ...Typography.hero, fontSize: 24, color: Palette.white },
  statLabel: { ...Typography.caption, fontWeight: '600', color: 'rgba(255,255,255,0.9)' },
  statDivider: { width: 1, height: 34, backgroundColor: 'rgba(255,255,255,0.22)' },
  filterRow: { gap: Spacing.sm, paddingVertical: 2 },
  filterChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border
  },
  filterChipActive: {
    backgroundColor: Palette.primaryBlue,
    borderColor: Palette.primaryBlue
  },
  filterText: { ...Typography.bodyStrong, fontSize: 13, color: Palette.textSecondary },
  filterTextActive: { color: Palette.white, fontWeight: '700' },
  dayHeader: { marginTop: Spacing.xs },
  dayTitle: { ...Typography.title, fontSize: 18, color: Palette.textPrimary },
  agendaStack: { gap: Spacing.lg },
  sectionBlock: { gap: Spacing.sm },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  itemCard: { gap: Spacing.xs },
  itemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm
  },
  itemMain: { flex: 1, minWidth: 0, gap: 2 },
  itemTitle: { ...Typography.bodyStrong, color: Palette.textPrimary },
  itemSub: { ...Typography.caption, color: Palette.textSecondary },
  itemDesc: { ...Typography.body, color: Palette.textSecondary, marginTop: 2 },
  dueRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  dueText: { ...Typography.caption, color: Palette.textSecondary },
  slotMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginTop: 2 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { ...Typography.caption, color: Palette.textSecondary }
});
