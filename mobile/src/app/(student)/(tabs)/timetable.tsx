import { Clock, MapPin, UserCheck } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StudentHeader } from '@/components/student/StudentHeader';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useStudentTimetable } from '@/hooks/useStudentData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { DayOfWeek } from '@/types/api';
import {
  classifyTimeSlot,
  DAY_FULL_LABELS,
  DAY_ORDER,
  DAY_SHORT_LABELS,
  getNowMinutes,
  getTodayDayEnum,
  groupTimetableByDay
} from '@/utils/studentHelpers';

export default function StudentTimetableScreen() {
  const insets = useSafeAreaInsets();
  const today = getTodayDayEnum();
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(today);
  const { data, isLoading, isError, error, refetch, isRefetching } = useStudentTimetable('ALL');

  const grouped = useMemo(() => groupTimetableByDay(data ?? []), [data]);
  const daySlots = grouped[selectedDay];
  const isTodaySelected = selectedDay === today;
  const nowMinutes = getNowMinutes();

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.pad}>
          <StudentHeader title="Timetable" subtitle="Weekly class schedule" />
          <LoadingSkeleton count={4} />
        </View>
      </SafeAreaView>
    );
  }

  if (isError) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.pad}>
          <StudentHeader title="Timetable" subtitle="Weekly class schedule" />
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        </View>
      </SafeAreaView>
    );
  }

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
        <StudentHeader title="Timetable" subtitle="Weekly batch schedule" />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dayStrip}
        >
          {DAY_ORDER.map((day) => {
            const active = day === selectedDay;
            const hasClasses = grouped[day].length > 0;
            const isToday = day === today;
            return (
              <AnimatedPressable
                key={day}
                onPress={() => setSelectedDay(day)}
                style={[styles.dayChip, active && styles.dayChipActive]}
              >
                <Text style={[styles.dayChipText, active && styles.dayChipTextActive]}>
                  {DAY_SHORT_LABELS[day]}
                </Text>
                <View style={styles.dayIndicatorRow}>
                  {isToday ? (
                    <Text style={[styles.todayTag, active && styles.todayTagActive]}>TODAY</Text>
                  ) : hasClasses ? (
                    <View style={[styles.dot, active && styles.dotActive]} />
                  ) : null}
                </View>
              </AnimatedPressable>
            );
          })}
        </ScrollView>

        <GlassCard style={styles.summaryBar}>
          <Text style={styles.summaryTitle}>{DAY_FULL_LABELS[selectedDay]}</Text>
          <Text style={styles.summarySub}>
            {daySlots.length === 0
              ? 'No active classes scheduled'
              : `${daySlots.length} ${daySlots.length === 1 ? 'lecture' : 'lectures'} scheduled`}
          </Text>
        </GlassCard>

        {daySlots.length === 0 ? (
          <EmptyState
            title={`No classes on ${DAY_FULL_LABELS[selectedDay]}`}
            message="Select another weekday above to view your scheduled classes."
          />
        ) : (
          <View style={styles.slotStack}>
            {daySlots.map((slot) => {
              const timing = classifyTimeSlot(
                slot.startMinute,
                slot.endMinute,
                isTodaySelected,
                nowMinutes
              );

              return (
                <SurfaceCard
                  key={slot.id}
                  style={[styles.slotCard, timing === 'LIVE' && styles.slotCardLive]}
                >
                  <View style={styles.slotTop}>
                    <View style={styles.timeBadge}>
                      <Clock size={13} color={Palette.primaryBlue} />
                      <Text style={styles.timeText}>
                        {slot.startTime} – {slot.endTime}
                      </Text>
                    </View>
                    {timing === 'LIVE' ? (
                      <StatusBadge label="LIVE NOW" tone="warning" />
                    ) : timing === 'UPCOMING' ? (
                      <StatusBadge label="UPCOMING" tone="info" />
                    ) : timing === 'DONE' ? (
                      <StatusBadge label="DONE" tone="neutral" />
                    ) : (
                      <StatusBadge label={slot.subjectCode || 'CLASS'} tone="info" />
                    )}
                  </View>

                  <Text style={styles.subjectTitle}>{slot.subjectName}</Text>

                  <View style={styles.metaRow}>
                    <View style={styles.metaItem}>
                      <UserCheck size={14} color={Palette.textSecondary} />
                      <Text style={styles.metaText}>{slot.teacherName}</Text>
                    </View>
                    {slot.room ? (
                      <View style={styles.metaItem}>
                        <MapPin size={14} color={Palette.textSecondary} />
                        <Text style={styles.metaText}>{slot.room}</Text>
                      </View>
                    ) : null}
                  </View>
                </SurfaceCard>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.background },
  pad: { flex: 1, padding: Spacing.lg },
  content: { padding: Spacing.lg, paddingBottom: 104, gap: Spacing.md },
  orbBlue: {
    position: 'absolute',
    top: -35,
    right: -35,
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(23, 105, 210, 0.08)'
  },
  dayStrip: { gap: Spacing.sm, paddingVertical: 2 },
  dayChip: {
    minWidth: 62,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.lg,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    gap: 3
  },
  dayChipActive: {
    backgroundColor: Palette.primaryBlue,
    borderColor: Palette.primaryBlue
  },
  dayChipText: { ...Typography.bodyStrong, color: Palette.textPrimary },
  dayChipTextActive: { color: Palette.white },
  dayIndicatorRow: { height: 12, justifyContent: 'center', alignItems: 'center' },
  dot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: Palette.orange },
  dotActive: { backgroundColor: '#FFE0B8' },
  todayTag: { fontSize: 9, fontWeight: '700', color: Palette.deepOrange },
  todayTagActive: { color: '#FFE0B8' },
  summaryBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingVertical: Spacing.md
  },
  summaryTitle: { ...Typography.section, color: Palette.textPrimary },
  summarySub: { ...Typography.caption, color: Palette.textSecondary },
  slotStack: { gap: Spacing.md },
  slotCard: { gap: Spacing.sm },
  slotCardLive: { borderColor: Palette.orange, borderWidth: 1.5 },
  slotTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm },
  timeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Palette.softBlue,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radii.pill
  },
  timeText: { ...Typography.caption, color: Palette.deepBlue, fontWeight: '700' },
  subjectTitle: { ...Typography.section, color: Palette.textPrimary },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { ...Typography.caption, color: Palette.textSecondary }
});
