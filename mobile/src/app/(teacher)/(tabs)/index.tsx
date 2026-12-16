import { useRouter } from 'expo-router';
import {
  BookCheck,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardEdit,
  FileSpreadsheet,
  Plus,
  Upload,
  Users
} from 'lucide-react-native';
import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LectureLogModal } from '@/components/teacher/LectureLogModal';
import { TeacherHeader } from '@/components/teacher/TeacherHeader';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { AppButton } from '@/components/ui/AppButton';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTeacherHome } from '@/hooks/useTeacherData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { TeacherTimetableSlot } from '@/types/api';
import { formatDateShort } from '@/utils/format';

export default function TeacherHomeScreen() {
  const router = useRouter();
  const { data, isLoading, isError, error, refetch, isRefetching } = useTeacherHome();
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<TeacherTimetableSlot | null>(null);

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <TeacherHeader title="Teacher Portal" />
        <View style={styles.pad}>
          <LoadingSkeleton count={4} />
        </View>
      </SafeAreaView>
    );
  }

  if (isError || !data) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <TeacherHeader title="Teacher Portal" />
        <View style={styles.pad}>
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <TeacherHeader
        title={data.teacher.name}
        subtitle={`${data.teacher.loginId ?? data.teacher.email ?? 'Teacher'} • ${data.institute.name}`}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={Palette.primaryBlue}
          />
        }
      >
        <GlassCard variant="blue" style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View>
              <Text style={styles.heroKicker}>LECTURES CONDUCTED</Text>
              <Text style={styles.heroBig}>{data.lectureStats.totalConducted}</Text>
            </View>
            <TouchableOpacity
              onPress={() => router.push('/(teacher)/lectures')}
              style={styles.heroPillBtn}
            >
              <BookCheck size={14} color={Palette.primaryBlue} />
              <Text style={styles.heroPillText}>View History</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.heroStatsRow}>
            <View style={styles.heroStatTile}>
              <Text style={styles.heroStatValue}>{data.lectureStats.thisMonthConducted}</Text>
              <Text style={styles.heroStatLabel}>This Month</Text>
            </View>
            <View style={styles.heroStatTile}>
              <Text style={styles.heroStatValue}>{data.lectureStats.thisWeekConducted}</Text>
              <Text style={styles.heroStatLabel}>This Week</Text>
            </View>
            <View style={styles.heroStatTile}>
              <Text style={styles.heroStatValue}>{data.todaySchedule.length}</Text>
              <Text style={styles.heroStatLabel}>Today&apos;s Classes</Text>
            </View>
          </View>
        </GlassCard>

        <View style={styles.metricsRow}>
          <SurfaceCard style={styles.metricCard}>
            <View style={styles.metricIconBlue}>
              <BookOpen size={17} color={Palette.primaryBlue} />
            </View>
            <Text style={styles.metricVal}>{data.metrics.assignedSubjectsCount}</Text>
            <Text style={styles.metricLabel}>Subjects</Text>
          </SurfaceCard>
          <SurfaceCard style={styles.metricCard}>
            <View style={styles.metricIconOrange}>
              <CalendarClock size={17} color={Palette.deepOrange} />
            </View>
            <Text style={styles.metricVal}>{data.metrics.assignedClassesCount}</Text>
            <Text style={styles.metricLabel}>Batches</Text>
          </SurfaceCard>
          <SurfaceCard style={styles.metricCard}>
            <View style={styles.metricIconBlue}>
              <Users size={17} color={Palette.primaryBlue} />
            </View>
            <Text style={styles.metricVal}>{data.metrics.totalStudentsCount}</Text>
            <Text style={styles.metricLabel}>Students</Text>
          </SurfaceCard>
        </View>

        <View style={styles.quickRow}>
          <AppButton
            label="Enter Test Marks"
            variant="primary"
            icon={<ClipboardEdit size={15} color={Palette.white} />}
            onPress={() => router.push('/(teacher)/assessments/new')}
            style={styles.flexBtn}
          />
          <AppButton
            label="Upload Material"
            variant="secondary"
            icon={<Upload size={15} color={Palette.primaryBlue} />}
            onPress={() => router.push('/(teacher)/(tabs)/materials')}
            style={styles.flexBtn}
          />
        </View>
        <AppButton
          label="Import Students (Excel / CSV)"
          variant="secondary"
          icon={<FileSpreadsheet size={15} color={Palette.primaryBlue} />}
          onPress={() => router.push('/(teacher)/students/import')}
        />

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Today&apos;s Schedule ({data.todayDayOfWeek})</Text>
          <TouchableOpacity
            onPress={() => {
              setSelectedSlot(null);
              setLogModalOpen(true);
            }}
            style={styles.addLinkBtn}
          >
            <Plus size={14} color={Palette.primaryBlue} />
            <Text style={styles.addLinkText}>Log Extra</Text>
          </TouchableOpacity>
        </View>

        {data.todaySchedule.length === 0 ? (
          <EmptyState
            title="No classes scheduled today"
            message="Check your full weekly timetable or tap Log Extra to record a special session."
            actionLabel="Open Timetable"
            onAction={() => router.push('/(teacher)/(tabs)/timetable')}
          />
        ) : (
          data.todaySchedule.map((slot) => (
            <SurfaceCard key={slot.id} style={styles.slotCard}>
              <View style={styles.slotTop}>
                <View style={styles.slotInfo}>
                  <Text style={styles.slotTitle}>
                    {slot.subjectName} • {slot.classBatchName}
                  </Text>
                  <Text style={styles.slotMeta}>
                    {slot.startTime} – {slot.endTime}
                    {slot.room ? ` • Room ${slot.room}` : ''} • {slot.branchName}
                  </Text>
                </View>

                {slot.isLoggedToday ? (
                  <StatusBadge label="LOGGED" tone="success" />
                ) : (
                  <TouchableOpacity
                    onPress={() => {
                      setSelectedSlot(slot);
                      setLogModalOpen(true);
                    }}
                    style={styles.logBtn}
                  >
                    <CheckCircle2 size={14} color={Palette.white} />
                    <Text style={styles.logBtnText}>Log Lecture</Text>
                  </TouchableOpacity>
                )}
              </View>
            </SurfaceCard>
          ))
        )}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent Class Tests</Text>
          <TouchableOpacity onPress={() => router.push('/(teacher)/assessments')}>
            <Text style={styles.addLinkText}>View All</Text>
          </TouchableOpacity>
        </View>

        {data.recentAssessments.length === 0 ? (
          <SurfaceCard>
            <Text style={styles.emptySmall}>
              No class tests yet. Create a test to record student marks.
            </Text>
          </SurfaceCard>
        ) : (
          data.recentAssessments.map((a) => (
            <AnimatedPressable
              key={a.id}
              onPress={() => router.push(`/(teacher)/assessments/${a.id}`)}
            >
              <SurfaceCard style={styles.itemCard}>
                <View style={styles.slotTop}>
                  <View style={styles.slotInfo}>
                    <Text style={styles.slotTitle}>{a.title}</Text>
                    <Text style={styles.slotMeta}>
                      {a.subjectName} • {a.classBatchName} • Max {a.maxMarks} •{' '}
                      {formatDateShort(a.examDate)}
                    </Text>
                  </View>
                  <StatusBadge
                    label={a.status}
                    tone={a.status === 'PUBLISHED' ? 'success' : 'warning'}
                  />
                </View>
              </SurfaceCard>
            </AnimatedPressable>
          ))
        )}
      </ScrollView>

      <LectureLogModal
        visible={logModalOpen}
        onClose={() => {
          setLogModalOpen(false);
          setSelectedSlot(null);
        }}
        assignments={data.assignments}
        prefillSlot={selectedSlot}
        defaultDateKey={data.todayDateKey}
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
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: 108
  },
  heroCard: {
    gap: Spacing.md
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between'
  },
  heroKicker: {
    ...Typography.micro,
    color: 'rgba(255,255,255,0.85)',
    letterSpacing: 0.6
  },
  heroBig: {
    fontSize: 34,
    fontWeight: '800',
    color: Palette.white,
    lineHeight: 40
  },
  heroPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Palette.white,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill
  },
  heroPillText: {
    ...Typography.caption,
    color: Palette.primaryBlue,
    fontWeight: '700'
  },
  heroStatsRow: {
    flexDirection: 'row',
    gap: Spacing.sm
  },
  heroStatTile: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: Radii.md,
    padding: Spacing.sm,
    alignItems: 'center'
  },
  heroStatValue: {
    ...Typography.section,
    color: Palette.white,
    fontWeight: '700'
  },
  heroStatLabel: {
    ...Typography.micro,
    color: 'rgba(255,255,255,0.88)'
  },
  metricsRow: {
    flexDirection: 'row',
    gap: Spacing.sm
  },
  metricCard: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: Spacing.md
  },
  metricIconBlue: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Palette.softBlue,
    alignItems: 'center',
    justifyContent: 'center'
  },
  metricIconOrange: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Palette.softOrange,
    alignItems: 'center',
    justifyContent: 'center'
  },
  metricVal: {
    ...Typography.title,
    color: Palette.textPrimary
  },
  metricLabel: {
    ...Typography.micro,
    color: Palette.textSecondary
  },
  quickRow: {
    flexDirection: 'row',
    gap: Spacing.sm
  },
  flexBtn: {
    flex: 1
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.xs
  },
  sectionTitle: {
    ...Typography.section,
    color: Palette.textPrimary
  },
  addLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  addLinkText: {
    ...Typography.caption,
    color: Palette.primaryBlue,
    fontWeight: '700'
  },
  slotCard: {
    gap: Spacing.xs
  },
  itemCard: {
    gap: Spacing.xs
  },
  slotTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm
  },
  slotInfo: {
    flex: 1,
    gap: 3
  },
  slotTitle: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary
  },
  slotMeta: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  logBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.primaryBlue,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.pill
  },
  logBtnText: {
    ...Typography.micro,
    color: Palette.white,
    fontWeight: '700'
  },
  emptySmall: {
    ...Typography.caption,
    color: Palette.textSecondary
  }
});
