import { useRouter } from 'expo-router';
import {
  AlertCircle,
  BookOpenText,
  CalendarClock,
  ChevronRight,
  Clock,
  MapPin,
  TrendingUp
} from 'lucide-react-native';
import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StudentHeader } from '@/components/student/StudentHeader';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useStudentHome } from '@/hooks/useStudentData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import { formatDateShort, formatInrFromPaise } from '@/utils/format';
import {
  DAY_FULL_LABELS,
  formatScoreLabel,
  getNowMinutes,
  pickCurrentOrNextSlot
} from '@/utils/studentHelpers';

export default function StudentHomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { data, isLoading, isError, error, refetch, isRefetching } = useStudentHome();

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.pad}>
          <StudentHeader title="Home" />
          <LoadingSkeleton count={4} />
        </View>
      </SafeAreaView>
    );
  }

  if (isError || !data) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.pad}>
          <StudentHeader title="Home" />
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        </View>
      </SafeAreaView>
    );
  }

  const firstName = data.student.fullName.split(' ')[0] ?? data.student.fullName;
  const nowMinutes = getNowMinutes();
  const nextOrLive = pickCurrentOrNextSlot(data.todayTimetable, nowMinutes);
  const hasDue = data.feeSummary.outstandingPaise > 0;
  const isOverdue = data.feeSummary.overduePaise > 0;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View pointerEvents="none" style={styles.orbBlue} />
      <View pointerEvents="none" style={styles.orbOrange} />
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
        <StudentHeader
          title={`Hi, ${firstName}`}
          subtitle={`${data.student.studentCode} • ${data.classBatch?.name ?? data.branch.name}`}
        />

        {hasDue ? (
          <AnimatedPressable onPress={() => router.push('/(student)/fees')}>
            <SurfaceCard style={[styles.feeAlertCard, isOverdue ? styles.feeOverdue : styles.feeDue]}>
              <View style={styles.feeAlertTop}>
                <View style={styles.feeAlertLeft}>
                  <View style={styles.feeAlertBadgeRow}>
                    <AlertCircle
                      size={16}
                      color={isOverdue ? Palette.error : Palette.deepOrange}
                    />
                    <Text
                      style={[
                        styles.feeAlertTitle,
                        { color: isOverdue ? Palette.error : Palette.deepOrange }
                      ]}
                    >
                      {isOverdue ? 'Fee Payment Overdue' : 'Upcoming Fee Due'}
                    </Text>
                  </View>
                  <Text style={styles.feeAlertAmount}>
                    {formatInrFromPaise(data.feeSummary.outstandingPaise, data.feeSummary.currency)}
                  </Text>
                  {data.feeSummary.nextDueDate ? (
                    <Text style={styles.feeAlertSub}>
                      Due {formatDateShort(data.feeSummary.nextDueDate)}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.feePayPill}>
                  <Text style={styles.feePayPillText}>View & Pay</Text>
                  <ChevronRight size={14} color={Palette.white} />
                </View>
              </View>
            </SurfaceCard>
          </AnimatedPressable>
        ) : null}

        <GlassCard variant="blue">
          <View style={styles.heroTop}>
            <View style={styles.heroPill}>
              <CalendarClock size={13} color={Palette.white} />
              <Text style={styles.heroPillText}>
                {DAY_FULL_LABELS[data.todayDayOfWeek]} • {data.todayTimetable.length} Classes
              </Text>
            </View>
            <AnimatedPressable onPress={() => router.push('/(student)/(tabs)/timetable')}>
              <Text style={styles.heroLink}>Full Schedule</Text>
            </AnimatedPressable>
          </View>

          {nextOrLive ? (
            <View style={styles.nextSlotBox}>
              <Text style={styles.nextTag}>
                {nextOrLive.state === 'LIVE' ? 'HAPPENING NOW' : 'NEXT CLASS'}
              </Text>
              <Text style={styles.nextSubject}>{nextOrLive.slot.subjectName}</Text>
              <Text style={styles.nextTeacher}>{nextOrLive.slot.teacherName}</Text>
              <View style={styles.nextMetaRow}>
                <View style={styles.metaItem}>
                  <Clock size={13} color="rgba(255,255,255,0.85)" />
                  <Text style={styles.metaText}>
                    {nextOrLive.slot.startTime} – {nextOrLive.slot.endTime}
                  </Text>
                </View>
                {nextOrLive.slot.room ? (
                  <View style={styles.metaItem}>
                    <MapPin size={13} color="rgba(255,255,255,0.85)" />
                    <Text style={styles.metaText}>{nextOrLive.slot.room}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          ) : (
            <View style={styles.nextSlotBox}>
              <Text style={styles.nextSubject}>
                {data.todayTimetable.length > 0
                  ? 'All classes completed for today'
                  : 'No classes scheduled today'}
              </Text>
              <Text style={styles.nextTeacher}>
                Tap Full Schedule to review your weekly batch timetable.
              </Text>
            </View>
          )}
        </GlassCard>

        <View style={styles.kpiRow}>
          <AnimatedPressable
            style={styles.kpiFlex}
            onPress={() => router.push('/(student)/(tabs)/marks')}
          >
            <SurfaceCard style={styles.kpiCard}>
                <View style={styles.kpiIcon}>
                  <TrendingUp size={18} color={Palette.primaryBlue} />
                </View>
                <Text style={styles.kpiVal} numberOfLines={1} adjustsFontSizeToFit>
                  {data.marksSummary.averagePercent}%
                </Text>
                <Text style={styles.kpiLabel}>
                  Avg Marks ({data.marksSummary.totalTests} tests)
                </Text>
            </SurfaceCard>
          </AnimatedPressable>

          <AnimatedPressable
            style={styles.kpiFlex}
            onPress={() => router.push('/(student)/(tabs)/notes')}
          >
            <SurfaceCard style={styles.kpiCard}>
              <View style={[styles.kpiIcon, { backgroundColor: Palette.softOrange }]}>
                <BookOpenText size={18} color={Palette.deepOrange} />
              </View>
              <Text style={styles.kpiVal} numberOfLines={1} adjustsFontSizeToFit>
                {data.totalMaterialsCount}
              </Text>
              <Text style={styles.kpiLabel}>Study Materials</Text>
            </SurfaceCard>
          </AnimatedPressable>
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent Marks</Text>
          <AnimatedPressable onPress={() => router.push('/(student)/(tabs)/marks')}>
            <Text style={styles.seeAll}>See all</Text>
          </AnimatedPressable>
        </View>

        {data.recentMarks.length === 0 ? (
          <EmptyState
            title="No test marks yet"
            message="Published class tests and exam scores will appear here."
          />
        ) : (
          <SurfaceCard style={styles.listCard}>
            {data.recentMarks.map((mark, idx) => (
              <View key={mark.id} style={[styles.listRow, idx > 0 && styles.rowBorder]}>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle}>{mark.title}</Text>
                  <Text style={styles.rowSub}>
                    {mark.subjectName} • {formatDateShort(mark.examDate)}
                  </Text>
                </View>
                <View style={styles.rowRight}>
                  <Text style={styles.scoreText}>
                    {formatScoreLabel(mark.obtainedMarks, mark.maxMarks, mark.isAbsent)}
                  </Text>
                  <StatusBadge
                    label={mark.isAbsent ? 'ABSENT' : `${mark.percent ?? 0}%`}
                    tone={
                      mark.isAbsent
                        ? 'neutral'
                        : (mark.percent ?? 0) >= 75
                          ? 'success'
                          : (mark.percent ?? 0) >= 40
                            ? 'info'
                            : 'warning'
                    }
                  />
                </View>
              </View>
            ))}
          </SurfaceCard>
        )}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Latest Notes & Links</Text>
          <AnimatedPressable onPress={() => router.push('/(student)/(tabs)/notes')}>
            <Text style={styles.seeAll}>Open Notes</Text>
          </AnimatedPressable>
        </View>

        {data.recentMaterials.length === 0 ? (
          <EmptyState
            title="No notes shared yet"
            message="Notes, links, and study files from your teachers will show up here."
          />
        ) : (
          <SurfaceCard style={styles.listCard}>
            {data.recentMaterials.map((mat, idx) => (
              <AnimatedPressable
                key={mat.id}
                onPress={() => router.push('/(student)/(tabs)/notes')}
                style={[styles.listRow, idx > 0 && styles.rowBorder]}
              >
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle}>{mat.title}</Text>
                  <Text style={styles.rowSub}>
                    {mat.subjectName} • {mat.teacherName}
                  </Text>
                </View>
                <StatusBadge label={mat.materialType} tone="info" />
              </AnimatedPressable>
            ))}
          </SurfaceCard>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.background },
  pad: { flex: 1, padding: Spacing.lg },
  content: { padding: Spacing.lg, paddingBottom: 104, gap: Spacing.lg },
  orbBlue: {
    position: 'absolute',
    top: -40,
    right: -30,
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: 'rgba(23, 105, 210, 0.08)'
  },
  orbOrange: {
    position: 'absolute',
    top: 120,
    left: -50,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(255, 150, 56, 0.10)'
  },
  feeAlertCard: { padding: Spacing.md },
  feeDue: { backgroundColor: Palette.softOrange, borderColor: Palette.orangeBorder },
  feeOverdue: { backgroundColor: Palette.errorSoft, borderColor: '#F5B8B8' },
  feeAlertTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  feeAlertLeft: { flex: 1, minWidth: 0, gap: 2 },
  feeAlertBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  feeAlertTitle: { ...Typography.caption, fontWeight: '700' },
  feeAlertAmount: { ...Typography.title, fontSize: 22, color: Palette.textPrimary },
  feeAlertSub: { ...Typography.caption, color: Palette.textSecondary },
  feePayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 4,
    backgroundColor: Palette.primaryBlue,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.pill
  },
  feePayPillText: { ...Typography.caption, color: Palette.white, fontWeight: '700' },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radii.pill
  },
  heroPillText: { ...Typography.caption, fontWeight: '600', color: Palette.white },
  heroLink: { ...Typography.caption, color: '#FFE0B8', fontWeight: '700', flexShrink: 0 },
  nextSlotBox: { marginTop: Spacing.md, gap: 4 },
  nextTag: { ...Typography.micro, color: '#FFE0B8', letterSpacing: 0.6 },
  nextSubject: { ...Typography.title, color: Palette.white },
  nextTeacher: { ...Typography.body, color: 'rgba(255,255,255,0.86)' },
  nextMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg, marginTop: Spacing.xs },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { ...Typography.caption, color: 'rgba(255,255,255,0.9)' },
  kpiRow: { flexDirection: 'row', alignItems: 'stretch', gap: Spacing.md },
  kpiFlex: { flex: 1, minWidth: 0 },
  kpiCard: { flex: 1, gap: Spacing.xs },
  kpiIcon: {
    width: 34,
    height: 34,
    borderRadius: Radii.md,
    backgroundColor: Palette.softBlue,
    alignItems: 'center',
    justifyContent: 'center'
  },
  kpiVal: { fontSize: 24, lineHeight: 30, fontWeight: '700', color: Palette.textPrimary, marginTop: 2 },
  kpiLabel: { ...Typography.caption, color: Palette.textSecondary },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  seeAll: { ...Typography.caption, color: Palette.primaryBlue, fontWeight: '700' },
  listCard: { paddingVertical: Spacing.xs },
  listRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md
  },
  rowBorder: { borderTopWidth: 1, borderTopColor: Palette.border },
  rowMain: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { ...Typography.bodyStrong, color: Palette.textPrimary },
  rowSub: { ...Typography.caption, color: Palette.textSecondary },
  rowRight: { alignItems: 'flex-end', flexShrink: 0, gap: 4 },
  scoreText: { ...Typography.bodyStrong, fontSize: 13, color: Palette.textPrimary }
});
