import { useRouter } from 'expo-router';
import {
  AlertCircle,
  BookOpenText,
  CalendarCheck2,
  CalendarClock,
  ChevronRight,
  Clock,
  MapPin,
  MessageSquareText,
  TrendingUp
} from 'lucide-react-native';
import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { PortalHeader } from '@/components/portal/PortalHeader';
import { PortalScreenState } from '@/components/portal/PortalScreenState';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState } from '@/components/ui/StateView';
import { StatusBadge, type BadgeTone } from '@/components/ui/StatusBadge';
import { usePortalHome, usePortalSession } from '@/hooks/usePortalData';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { AttendanceStatus } from '@/types/api';
import { formatDateShort, formatInrFromPaise } from '@/utils/format';
import {
  DAY_FULL_LABELS,
  formatScoreLabel,
  getNowMinutes,
  pickCurrentOrNextSlot
} from '@/utils/studentHelpers';

function attendanceTone(status?: AttendanceStatus | null): BadgeTone {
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

export default function PortalHomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { canPayFees, isParent, contextQuery } = usePortalSession();
  const { data, isLoading, isError, error, refetch, isRefetching } = usePortalHome();

  const headerTitle = data && !isParent ? `Hi, ${data.student.fullName.split(' ')[0] ?? data.student.fullName}` : 'Home';
  const headerSubtitle =
    data && !isParent
      ? `${data.student.studentCode} • ${data.classBatch?.name ?? data.branch.name}`
      : undefined;

  const nowMinutes = getNowMinutes();
  const nextOrLive = data ? pickCurrentOrNextSlot(data.todayTimetable, nowMinutes) : null;
  const feeSummary = canPayFees ? data?.feeSummary ?? null : null;
  const hasDue = Boolean(feeSummary && feeSummary.outstandingPaise > 0);
  const isOverdue = Boolean(feeSummary && feeSummary.overduePaise > 0);
  const todayStatusLabel = data?.todayAttendance ? data.todayAttendance.status : 'NOT MARKED YET';

  return (
    <PortalScreenState
      title={headerTitle}
      subtitle={headerSubtitle}
      isLoading={isLoading}
      isError={isError}
      error={error}
      hasData={Boolean(data)}
      onRetry={() => void refetch()}
    >
      {data ? (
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
                onRefresh={() => {
                  void contextQuery.refetch();
                  void refetch();
                }}
                tintColor={Palette.primaryBlue}
              />
            }
          >
            <PortalHeader title={headerTitle} subtitle={headerSubtitle} />

            {hasDue && feeSummary ? (
              <AnimatedPressable onPress={() => router.push('/(portal)/(tabs)/fees')}>
                <SurfaceCard
                  style={[styles.feeAlertCard, isOverdue ? styles.feeOverdue : styles.feeDue]}
                >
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
                        {formatInrFromPaise(feeSummary.outstandingPaise, feeSummary.currency)}
                      </Text>
                      {feeSummary.nextDueDate ? (
                        <Text style={styles.feeAlertSub}>
                          Due {formatDateShort(feeSummary.nextDueDate)}
                        </Text>
                      ) : null}
                    </View>
                    <View style={styles.feePayPill}>
                      <Text style={styles.feePayPillText}>Fees & Pay</Text>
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
                    {DAY_FULL_LABELS[data.todayDayOfWeek]} • Today: {todayStatusLabel}
                  </Text>
                </View>
                <AnimatedPressable onPress={() => router.push('/(portal)/(tabs)/calendar')}>
                  <Text style={styles.heroLink}>Calendar</Text>
                </AnimatedPressable>
              </View>

              {nextOrLive ? (
                <View style={styles.nextSlotBox}>
                  <Text style={styles.nextTag}>
                    {nextOrLive.state === 'LIVE' ? 'IN CLASS NOW' : 'NEXT CLASS'}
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
                      ? 'Classes completed for today'
                      : 'No classes scheduled today'}
                  </Text>
                  <Text style={styles.nextTeacher}>
                    {data.upcomingExam
                      ? `Next Exam: ${data.upcomingExam.title} (${formatDateShort(data.upcomingExam.examDate)})`
                      : 'Tap Calendar to check attendance, classwork, and exam dates.'}
                  </Text>
                </View>
              )}

              {nextOrLive && data.upcomingExam ? (
                <View style={styles.examStrip}>
                  <Text style={styles.examStripText}>
                    Upcoming Exam: {data.upcomingExam.title} •{' '}
                    {formatDateShort(data.upcomingExam.examDate)}
                  </Text>
                </View>
              ) : null}
            </GlassCard>

            <View style={styles.kpiRow}>
              <AnimatedPressable
                style={styles.kpiFlex}
                onPress={() => router.push('/(portal)/(tabs)/calendar')}
              >
                <SurfaceCard style={styles.kpiCard}>
                  <View style={[styles.kpiIcon, { backgroundColor: Palette.successSoft }]}>
                    <CalendarCheck2 size={18} color={Palette.success} />
                  </View>
                  <Text style={styles.kpiVal} numberOfLines={1} adjustsFontSizeToFit>
                    {data.attendanceSummary.attendancePct}%
                  </Text>
                  <Text style={styles.kpiLabel}>
                    Attendance ({data.attendanceSummary.present}/
                    {data.attendanceSummary.totalMarked})
                  </Text>
                </SurfaceCard>
              </AnimatedPressable>

              <AnimatedPressable
                style={styles.kpiFlex}
                onPress={() => router.push('/(portal)/(tabs)/academics')}
              >
                <SurfaceCard style={styles.kpiCard}>
                  <View style={[styles.kpiIcon, { backgroundColor: Palette.softBlue }]}>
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
                onPress={() => router.push('/(portal)/(tabs)/notes')}
              >
                <SurfaceCard style={styles.kpiCard}>
                  <View style={[styles.kpiIcon, { backgroundColor: Palette.softOrange }]}>
                    <BookOpenText size={18} color={Palette.deepOrange} />
                  </View>
                  <Text style={styles.kpiVal} numberOfLines={1} adjustsFontSizeToFit>
                    {data.totalMaterialsCount}
                  </Text>
                  <Text style={styles.kpiLabel}>Study Notes</Text>
                </SurfaceCard>
              </AnimatedPressable>
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Today&apos;s Attendance</Text>
              <AnimatedPressable onPress={() => router.push('/(portal)/(tabs)/calendar')}>
                <Text style={styles.seeAll}>Full Calendar</Text>
              </AnimatedPressable>
            </View>

            <SurfaceCard style={styles.todayAttCard}>
              <View style={styles.todayAttRow}>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle}>
                    {formatDateShort(`${data.todayDateKey}T12:00:00Z`)}
                  </Text>
                  <Text style={styles.rowSub}>
                    {data.todayAttendance?.remarks ||
                      (data.todayAttendance
                        ? `Marked for ${data.classBatch?.name ?? data.branch.name}`
                        : 'Attendance has not been marked for today yet.')}
                  </Text>
                </View>
                <StatusBadge
                  label={todayStatusLabel}
                  tone={attendanceTone(data.todayAttendance?.status)}
                />
              </View>
            </SurfaceCard>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Teacher Reviews & Feedback</Text>
              <AnimatedPressable onPress={() => router.push('/(portal)/(tabs)/academics')}>
                <Text style={styles.seeAll}>See all</Text>
              </AnimatedPressable>
            </View>

            {data.recentReviews.length === 0 ? (
              <EmptyState
                title="No teacher reviews yet"
                message="Performance and behavioral reviews from teachers will appear here."
              />
            ) : (
              <View style={styles.stackSm}>
                {data.recentReviews.map((rev) => (
                  <SurfaceCard key={rev.id} style={styles.reviewCard}>
                    <View style={styles.todayAttRow}>
                      <View style={styles.rowMain}>
                        <View style={styles.reviewTitleRow}>
                          <MessageSquareText size={14} color={Palette.primaryBlue} />
                          <Text style={styles.rowTitle}>{rev.title}</Text>
                        </View>
                        <Text style={styles.rowSub}>
                          {rev.authorName}
                          {rev.subjectName ? ` • ${rev.subjectName}` : ''} •{' '}
                          {formatDateShort(rev.publishedAt)}
                        </Text>
                      </View>
                      <StatusBadge
                        label={rev.sentiment === 'NEEDS_ATTENTION' ? 'ATTENTION' : rev.sentiment}
                        tone={
                          rev.sentiment === 'POSITIVE'
                            ? 'success'
                            : rev.sentiment === 'NEEDS_ATTENTION'
                              ? 'warning'
                              : 'info'
                        }
                      />
                    </View>
                    <Text style={styles.reviewBody} numberOfLines={2}>
                      {rev.comment}
                    </Text>
                  </SurfaceCard>
                ))}
              </View>
            )}

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Recent Exam Scores</Text>
              <AnimatedPressable onPress={() => router.push('/(portal)/(tabs)/academics')}>
                <Text style={styles.seeAll}>Academics</Text>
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
              <AnimatedPressable onPress={() => router.push('/(portal)/(tabs)/notes')}>
                <Text style={styles.seeAll}>Open Notes</Text>
              </AnimatedPressable>
            </View>

            {data.recentMaterials.length === 0 ? (
              <EmptyState
                title="No notes shared yet"
                message="Notes, links, and study files from teachers will show up here."
              />
            ) : (
              <SurfaceCard style={styles.listCard}>
                {data.recentMaterials.map((mat, idx) => (
                  <AnimatedPressable
                    key={mat.id}
                    onPress={() => router.push('/(portal)/(tabs)/notes')}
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
      ) : null}
    </PortalScreenState>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.background },
  content: { padding: Spacing.lg, paddingBottom: 108, gap: Spacing.md },
  orbBlue: {
    position: 'absolute',
    top: -60,
    right: -50,
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: 'rgba(23, 105, 210, 0.08)'
  },
  orbOrange: {
    position: 'absolute',
    top: 220,
    left: -60,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(255, 150, 56, 0.09)'
  },
  feeAlertCard: { borderWidth: 1.5 },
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
    backgroundColor: Palette.orange,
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
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radii.pill
  },
  heroPillText: { ...Typography.caption, fontWeight: '600', color: Palette.white },
  heroLink: { ...Typography.caption, color: '#FFE0B8', fontWeight: '700', flexShrink: 0 },
  nextSlotBox: { marginTop: Spacing.md, gap: 4 },
  nextTag: { ...Typography.micro, color: '#FFE0B8', letterSpacing: 0.7 },
  nextSubject: { ...Typography.title, color: Palette.white },
  nextTeacher: { ...Typography.body, color: 'rgba(255,255,255,0.88)' },
  nextMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginTop: 6 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { ...Typography.caption, color: 'rgba(255,255,255,0.9)' },
  examStrip: {
    marginTop: Spacing.md,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)'
  },
  examStripText: { ...Typography.caption, color: '#FFE0B8', fontWeight: '600' },
  kpiRow: { flexDirection: 'row', alignItems: 'stretch', gap: Spacing.sm },
  kpiFlex: { flex: 1, minWidth: 0 },
  kpiCard: { flex: 1, gap: 6, padding: Spacing.md },
  kpiIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  kpiVal: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: Palette.textPrimary, marginTop: 2 },
  kpiLabel: { ...Typography.micro, color: Palette.textSecondary },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.xs
  },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  seeAll: { ...Typography.caption, color: Palette.primaryBlue, fontWeight: '700' },
  todayAttCard: { gap: Spacing.xs },
  todayAttRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  stackSm: { gap: Spacing.sm },
  reviewCard: { gap: Spacing.xs },
  reviewTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  reviewBody: { ...Typography.body, color: Palette.textSecondary },
  listCard: { paddingVertical: Spacing.xs },
  listRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    gap: Spacing.md
  },
  rowBorder: { borderTopWidth: 1, borderTopColor: Palette.border },
  rowMain: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { ...Typography.bodyStrong, color: Palette.textPrimary },
  rowSub: { ...Typography.caption, color: Palette.textSecondary },
  rowRight: { alignItems: 'flex-end', flexShrink: 0, gap: 4 },
  scoreText: { ...Typography.bodyStrong, color: Palette.deepBlue }
});
