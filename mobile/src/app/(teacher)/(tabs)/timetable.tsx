import { useRouter } from 'expo-router';
import { BookCheck, CheckCircle2, Clock, Plus } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LectureLogModal } from '@/components/teacher/LectureLogModal';
import { TeacherHeader } from '@/components/teacher/TeacherHeader';
import { AppButton } from '@/components/ui/AppButton';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import {
  useTeacherHome,
  useTeacherLectures,
  useTeacherTimetable
} from '@/hooks/useTeacherData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { DayOfWeek, TeacherTimetableSlot } from '@/types/api';
import { formatMinutesToDuration } from '@/utils/teacherHelpers';

const DAYS: { id: DayOfWeek; label: string }[] = [
  { id: 'MONDAY', label: 'Mon' },
  { id: 'TUESDAY', label: 'Tue' },
  { id: 'WEDNESDAY', label: 'Wed' },
  { id: 'THURSDAY', label: 'Thu' },
  { id: 'FRIDAY', label: 'Fri' },
  { id: 'SATURDAY', label: 'Sat' },
  { id: 'SUNDAY', label: 'Sun' }
];

const JS_DAY_TO_ENUM: DayOfWeek[] = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY'
];

export default function TeacherTimetableScreen() {
  const router = useRouter();
  const todayDay = JS_DAY_TO_ENUM[new Date().getDay()] ?? 'MONDAY';
  const todayDateKey = new Date().toISOString().slice(0, 10);

  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(todayDay);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<TeacherTimetableSlot | null>(null);

  const homeQuery = useTeacherHome();
  const lecturesQuery = useTeacherLectures({ page: 1 });
  const timetableQuery = useTeacherTimetable({
    dayOfWeek: selectedDay,
    dateKey: todayDateKey
  });

  const slots = useMemo(() => timetableQuery.data?.items ?? [], [timetableQuery.data?.items]);
  const summary = lecturesQuery.data?.summary;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <TeacherHeader title="Weekly Timetable" subtitle="Schedule & Conducted Lectures" />

      <View style={styles.summaryStrip}>
        <SurfaceCard style={styles.stripCard}>
          <View style={styles.stripRow}>
            <View style={styles.stripStat}>
              <Text style={styles.stripVal}>{summary?.totalConducted ?? 0}</Text>
              <Text style={styles.stripLabel}>Total Lectures</Text>
            </View>
            <View style={styles.stripDivider} />
            <View style={styles.stripStat}>
              <Text style={styles.stripVal}>{summary?.thisMonthConducted ?? 0}</Text>
              <Text style={styles.stripLabel}>This Month</Text>
            </View>
            <View style={styles.stripDivider} />
            <View style={styles.stripStat}>
              <Text style={styles.stripVal}>
                {formatMinutesToDuration(summary?.totalMinutes ?? 0)}
              </Text>
              <Text style={styles.stripLabel}>Taught</Text>
            </View>
          </View>

          <View style={styles.stripActions}>
            <AppButton
              label="Lecture History"
              variant="secondary"
              icon={<BookCheck size={14} color={Palette.primaryBlue} />}
              onPress={() => router.push('/(teacher)/lectures')}
              style={styles.stripBtn}
            />
            <AppButton
              label="Log Lecture"
              variant="primary"
              icon={<Plus size={14} color={Palette.white} />}
              onPress={() => {
                setSelectedSlot(null);
                setLogModalOpen(true);
              }}
              style={styles.stripBtn}
            />
          </View>
        </SurfaceCard>
      </View>

      <View style={styles.dayRowWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dayScroll}
        >
          {DAYS.map((d) => {
            const active = selectedDay === d.id;
            const isToday = d.id === todayDay;
            return (
              <TouchableOpacity
                key={d.id}
                onPress={() => setSelectedDay(d.id)}
                style={[styles.dayChip, active && styles.dayChipActive]}
              >
                <Text style={[styles.dayText, active && styles.dayTextActive]}>
                  {d.label}
                  {isToday ? ' •' : ''}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {timetableQuery.isLoading ? (
        <View style={styles.pad}>
          <LoadingSkeleton count={3} />
        </View>
      ) : timetableQuery.isError ? (
        <View style={styles.pad}>
          <ErrorState
            message={getErrorMessage(timetableQuery.error)}
            onRetry={() => void timetableQuery.refetch()}
          />
        </View>
      ) : (
        <FlatList
          data={slots}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={timetableQuery.isRefetching}
              onRefresh={() => {
                void timetableQuery.refetch();
                void lecturesQuery.refetch();
              }}
              tintColor={Palette.primaryBlue}
            />
          }
          renderItem={({ item }) => (
            <SurfaceCard style={styles.slotCard}>
              <View style={styles.slotHeader}>
                <View style={styles.timePill}>
                  <Clock size={13} color={Palette.primaryBlue} />
                  <Text style={styles.timeText}>
                    {item.startTime} – {item.endTime}
                  </Text>
                </View>
                <Text style={styles.periodLabel}>{item.periodLabel}</Text>
              </View>

              <Text style={styles.subjectName}>
                {item.subjectName} ({item.subjectCode})
              </Text>
              <Text style={styles.metaText}>
                {item.classBatchName} • {item.branchName}
                {item.room ? ` • Room ${item.room}` : ''}
              </Text>

              {selectedDay === todayDay ? (
                <View style={styles.slotFooter}>
                  {item.isLoggedForDate ? (
                    <StatusBadge label="LOGGED TODAY" tone="success" />
                  ) : (
                    <TouchableOpacity
                      onPress={() => {
                        setSelectedSlot(item);
                        setLogModalOpen(true);
                      }}
                      style={styles.logBtn}
                    >
                      <CheckCircle2 size={14} color={Palette.white} />
                      <Text style={styles.logBtnText}>Mark Conducted</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ) : null}
            </SurfaceCard>
          )}
          ListEmptyComponent={
            <EmptyState
              title={`No classes on ${selectedDay}`}
              message="Select another weekday or log an extra lecture manually."
            />
          }
        />
      )}

      <LectureLogModal
        visible={logModalOpen}
        onClose={() => {
          setLogModalOpen(false);
          setSelectedSlot(null);
        }}
        assignments={homeQuery.data?.assignments ?? []}
        prefillSlot={selectedSlot}
        defaultDateKey={todayDateKey}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.background
  },
  pad: {
    padding: Spacing.lg
  },
  summaryStrip: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm
  },
  stripCard: {
    gap: Spacing.md
  },
  stripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  stripStat: {
    flex: 1,
    alignItems: 'center',
    gap: 2
  },
  stripVal: {
    ...Typography.title,
    color: Palette.primaryBlue
  },
  stripLabel: {
    ...Typography.micro,
    color: Palette.textSecondary
  },
  stripDivider: {
    width: 1,
    height: 28,
    backgroundColor: Palette.border
  },
  stripActions: {
    flexDirection: 'row',
    gap: Spacing.sm
  },
  stripBtn: {
    flex: 1,
    minHeight: 38
  },
  dayRowWrap: {
    paddingVertical: Spacing.xs
  },
  dayScroll: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg
  },
  dayChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border
  },
  dayChipActive: {
    backgroundColor: Palette.primaryBlue,
    borderColor: Palette.deepBlue
  },
  dayText: {
    ...Typography.caption,
    color: Palette.textPrimary,
    fontWeight: '600'
  },
  dayTextActive: {
    color: Palette.white
  },
  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: 108
  },
  slotCard: {
    gap: 6
  },
  slotHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Palette.softBlue,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radii.pill
  },
  timeText: {
    ...Typography.micro,
    color: Palette.primaryBlue,
    fontWeight: '700'
  },
  periodLabel: {
    ...Typography.micro,
    color: Palette.textMuted
  },
  subjectName: {
    ...Typography.section,
    color: Palette.textPrimary
  },
  metaText: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  slotFooter: {
    marginTop: 4,
    flexDirection: 'row',
    justifyContent: 'flex-end'
  },
  logBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Palette.primaryBlue,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.pill
  },
  logBtnText: {
    ...Typography.micro,
    color: Palette.white,
    fontWeight: '700'
  }
});
