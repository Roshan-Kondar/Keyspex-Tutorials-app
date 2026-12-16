import { Award, Clock, MapPin, MessageSquareText, Star, UserCheck } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { PortalHeader } from '@/components/portal/PortalHeader';
import { PortalScreenState } from '@/components/portal/PortalScreenState';
import { MarksTrendChart } from '@/components/portal/MarksTrendChart';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { usePortalMarks, usePortalReviews, usePortalTimetable } from '@/hooks/usePortalData';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type {
  DayOfWeek,
  ExamType,
  FeedbackCategory,
  StudentSubjectOption
} from '@/types/api';
import { formatDateShort } from '@/utils/format';
import {
  classifyTimeSlot,
  DAY_FULL_LABELS,
  DAY_ORDER,
  DAY_SHORT_LABELS,
  formatScoreLabel,
  getNowMinutes,
  getTodayDayEnum,
  groupTimetableByDay
} from '@/utils/studentHelpers';

type AcademicsSegment = 'EXAMS' | 'REVIEWS' | 'TIMETABLE';

const EXAM_FILTERS: { key: ExamType | 'ALL'; label: string }[] = [
  { key: 'ALL', label: 'All Types' },
  { key: 'CLASS_TEST', label: 'Class Test' },
  { key: 'QUIZ', label: 'Quiz' },
  { key: 'MIDTERM', label: 'Midterm' },
  { key: 'FINAL', label: 'Final' },
  { key: 'ASSIGNMENT', label: 'Assignment' }
];

const REVIEW_FILTERS: { key: FeedbackCategory | 'ALL'; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'ACADEMIC', label: 'Academic' },
  { key: 'BEHAVIOR', label: 'Behavior' },
  { key: 'ATTENDANCE', label: 'Attendance' },
  { key: 'GENERAL', label: 'General' }
];

export default function PortalAcademicsScreen() {
  const insets = useSafeAreaInsets();
  const today = getTodayDayEnum();
  const [segment, setSegment] = useState<AcademicsSegment>('EXAMS');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('ALL');
  const [selectedExamType, setSelectedExamType] = useState<ExamType | 'ALL'>('ALL');
  const [cachedSubjects, setCachedSubjects] = useState<StudentSubjectOption[]>([]);
  const [reviewCategory, setReviewCategory] = useState<FeedbackCategory | 'ALL'>('ALL');
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(today);

  const marksQuery = usePortalMarks({
    subjectId: selectedSubjectId === 'ALL' ? undefined : selectedSubjectId,
    examType: selectedExamType,
    limit: 50
  });
  const reviewsQuery = usePortalReviews({
    category: reviewCategory,
    limit: 30
  });
  const timetableQuery = usePortalTimetable('ALL');

  const subjects =
    marksQuery.data?.subjects && marksQuery.data.subjects.length >= cachedSubjects.length
      ? marksQuery.data.subjects
      : cachedSubjects;

  if (marksQuery.data?.subjects && marksQuery.data.subjects.length > cachedSubjects.length) {
    setCachedSubjects(marksQuery.data.subjects);
  }

  const groupedTimetable = useMemo(
    () => groupTimetableByDay(timetableQuery.data ?? []),
    [timetableQuery.data]
  );

  const activeQuery =
    segment === 'EXAMS' ? marksQuery : segment === 'REVIEWS' ? reviewsQuery : timetableQuery;

  const daySlots = groupedTimetable[selectedDay];
  const isTodaySelected = selectedDay === today;
  const nowMinutes = getNowMinutes();

  return (
    <PortalScreenState
      title="Academics"
      isLoading={activeQuery.isLoading}
      isError={activeQuery.isError}
      error={activeQuery.error}
      onRetry={() => void activeQuery.refetch()}
    >
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View pointerEvents="none" style={styles.orbOrange} />
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: 108 + insets.bottom }
          ]}
          refreshControl={
            <RefreshControl
              refreshing={activeQuery.isRefetching}
              onRefresh={() => void activeQuery.refetch()}
              tintColor={Palette.primaryBlue}
            />
          }
        >
          <PortalHeader title="Academics" />

          <View style={styles.segmentBar}>
            {(
              [
                { key: 'EXAMS', label: 'Exams & Marks' },
                { key: 'REVIEWS', label: 'Reviews' },
                { key: 'TIMETABLE', label: 'Timetable' }
              ] as const
            ).map((item) => {
              const active = segment === item.key;
              return (
                <AnimatedPressable
                  key={item.key}
                  onPress={() => setSegment(item.key)}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                >
                  <Text
                    style={[styles.segmentText, active && styles.segmentTextActive]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {item.label}
                  </Text>
                </AnimatedPressable>
              );
            })}
          </View>

          {segment === 'EXAMS' && marksQuery.data ? (
            <>
              <GlassCard variant="blue">
                <View style={styles.heroPill}>
                  <Award size={14} color={Palette.white} />
                  <Text style={styles.heroPillText}>Exam Performance</Text>
                </View>
                <View style={styles.heroStats}>
                  <View style={styles.heroCell}>
                    <Text style={styles.heroLabel}>Average</Text>
                    <Text style={styles.heroVal}>{marksQuery.data.summary.averagePercent}%</Text>
                  </View>
                  <View style={styles.heroCell}>
                    <Text style={styles.heroLabel}>Highest</Text>
                    <Text style={[styles.heroVal, { color: '#FFE0B8' }]}>
                      {marksQuery.data.summary.highestPercent}%
                    </Text>
                  </View>
                  <View style={styles.heroCell}>
                    <Text style={styles.heroLabel}>Tests</Text>
                    <Text style={styles.heroVal}>{marksQuery.data.summary.totalTests}</Text>
                  </View>
                </View>
              </GlassCard>

              <SurfaceCard style={styles.chartCard}>
                <Text style={styles.sectionTitle}>Score Trend</Text>
                <MarksTrendChart data={marksQuery.data.summary.trend} />
              </SurfaceCard>

              {selectedSubjectId === 'ALL' && marksQuery.data.summary.subjectAverages.length > 0 ? (
                <SurfaceCard style={styles.chartCard}>
                  <Text style={styles.sectionTitle}>Subject Averages</Text>
                  <View style={styles.subjGrid}>
                    {marksQuery.data.summary.subjectAverages.map((subj) => (
                      <View key={subj.subjectId} style={styles.subjRow}>
                        <Text style={styles.subjName}>
                          {subj.subjectName} ({subj.testsCount})
                        </Text>
                        <Text style={styles.subjPct}>{subj.averagePercent}%</Text>
                      </View>
                    ))}
                  </View>
                </SurfaceCard>
              ) : null}

              {subjects.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipRow}
                >
                  <AnimatedPressable
                    onPress={() => setSelectedSubjectId('ALL')}
                    style={[styles.chip, selectedSubjectId === 'ALL' && styles.chipActive]}
                  >
                    <Text
                      style={[styles.chipText, selectedSubjectId === 'ALL' && styles.chipTextActive]}
                    >
                      All Subjects
                    </Text>
                  </AnimatedPressable>
                  {subjects.map((sub) => {
                    const active = selectedSubjectId === sub.id;
                    return (
                      <AnimatedPressable
                        key={sub.id}
                        onPress={() => setSelectedSubjectId(sub.id)}
                        style={[styles.chip, active && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {sub.name}
                        </Text>
                      </AnimatedPressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {EXAM_FILTERS.map((opt) => {
                  const active = selectedExamType === opt.key;
                  return (
                    <AnimatedPressable
                      key={opt.key}
                      onPress={() => setSelectedExamType(opt.key)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {opt.label}
                      </Text>
                    </AnimatedPressable>
                  );
                })}
              </ScrollView>

              {marksQuery.data.items.length === 0 ? (
                <EmptyState
                  title="No exam marks found"
                  message="Published test and exam results will appear here."
                />
              ) : (
                <View style={styles.stackSm}>
                  {marksQuery.data.items.map((item) => {
                    const tone = item.isAbsent
                      ? 'neutral'
                      : (item.percent ?? 0) >= 75
                        ? 'success'
                        : (item.percent ?? 0) >= 40
                          ? 'info'
                          : 'warning';

                    return (
                      <SurfaceCard key={item.id} style={styles.card}>
                        <View style={styles.cardTop}>
                          <View style={styles.titleCol}>
                            <Text style={styles.cardTitle}>{item.title}</Text>
                            <Text style={styles.cardSub}>
                              {item.subjectName} • {item.examType.replace('_', ' ')} •{' '}
                              {formatDateShort(item.examDate)}
                            </Text>
                          </View>
                          <StatusBadge
                            label={item.isAbsent ? 'ABSENT' : `${item.percent ?? 0}%`}
                            tone={tone}
                          />
                        </View>
                        <View style={styles.scoreRow}>
                          <Text style={styles.scoreLabel}>Score</Text>
                          <Text style={styles.scoreValue}>
                            {formatScoreLabel(item.obtainedMarks, item.maxMarks, item.isAbsent)}
                          </Text>
                        </View>
                        {item.remarks ? <Text style={styles.remarksText}>{item.remarks}</Text> : null}
                      </SurfaceCard>
                    );
                  })}
                </View>
              )}
            </>
          ) : null}

          {segment === 'REVIEWS' && reviewsQuery.data ? (
            <>
              <GlassCard variant="blue">
                <View style={styles.heroPill}>
                  <MessageSquareText size={14} color={Palette.white} />
                  <Text style={styles.heroPillText}>Teacher Reviews & Feedback</Text>
                </View>
                <View style={styles.heroStats}>
                  <View style={styles.heroCell}>
                    <Text style={styles.heroLabel}>Total</Text>
                    <Text style={styles.heroVal}>{reviewsQuery.data.summary.totalReviews}</Text>
                  </View>
                  <View style={styles.heroCell}>
                    <Text style={styles.heroLabel}>Positive</Text>
                    <Text style={[styles.heroVal, { color: '#C8F7E2' }]}>
                      {reviewsQuery.data.summary.positiveCount}
                    </Text>
                  </View>
                  <View style={styles.heroCell}>
                    <Text style={styles.heroLabel}>Attention</Text>
                    <Text style={[styles.heroVal, { color: '#FFE0B8' }]}>
                      {reviewsQuery.data.summary.needsAttentionCount}
                    </Text>
                  </View>
                </View>
              </GlassCard>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {REVIEW_FILTERS.map((opt) => {
                  const active = reviewCategory === opt.key;
                  return (
                    <AnimatedPressable
                      key={opt.key}
                      onPress={() => setReviewCategory(opt.key)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {opt.label}
                      </Text>
                    </AnimatedPressable>
                  );
                })}
              </ScrollView>

              {reviewsQuery.data.items.length === 0 ? (
                <EmptyState
                  title="No reviews yet"
                  message="Periodic teacher feedback and behavioral remarks will appear here."
                />
              ) : (
                <View style={styles.stackSm}>
                  {reviewsQuery.data.items.map((rev) => (
                    <SurfaceCard key={rev.id} style={styles.card}>
                      <View style={styles.cardTop}>
                        <View style={styles.titleCol}>
                          <Text style={styles.cardTitle}>{rev.title}</Text>
                          <Text style={styles.cardSub}>
                            {rev.authorName}
                            {rev.subjectName ? ` • ${rev.subjectName}` : ''}
                            {rev.periodLabel ? ` • ${rev.periodLabel}` : ''}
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

                      <Text style={styles.reviewComment}>{rev.comment}</Text>

                      {rev.ratings ? (
                        <View style={styles.ratingsRow}>
                          {rev.ratings.discipline ? (
                            <View style={styles.ratingPill}>
                              <Star size={12} color={Palette.deepOrange} />
                              <Text style={styles.ratingText}>
                                Discipline {rev.ratings.discipline}/5
                              </Text>
                            </View>
                          ) : null}
                          {rev.ratings.participation ? (
                            <View style={styles.ratingPill}>
                              <Star size={12} color={Palette.deepOrange} />
                              <Text style={styles.ratingText}>
                                Participation {rev.ratings.participation}/5
                              </Text>
                            </View>
                          ) : null}
                          {rev.ratings.homework ? (
                            <View style={styles.ratingPill}>
                              <Star size={12} color={Palette.deepOrange} />
                              <Text style={styles.ratingText}>
                                Homework {rev.ratings.homework}/5
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      ) : null}

                      <Text style={styles.dateFooter}>
                        {rev.category} • {formatDateShort(rev.publishedAt)}
                      </Text>
                    </SurfaceCard>
                  ))}
                </View>
              )}
            </>
          ) : null}

          {segment === 'TIMETABLE' ? (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipRow}
              >
                {DAY_ORDER.map((day) => {
                  const active = day === selectedDay;
                  const hasClasses = groupedTimetable[day].length > 0;
                  const isToday = day === today;
                  return (
                    <AnimatedPressable
                      key={day}
                      onPress={() => setSelectedDay(day)}
                      style={[styles.dayPill, active && styles.dayPillActive]}
                    >
                      <Text style={[styles.dayPillText, active && styles.dayPillTextActive]}>
                        {DAY_SHORT_LABELS[day]}
                        {isToday ? ' •' : ''}
                      </Text>
                      <View
                        style={[
                          styles.dayDot,
                          {
                            backgroundColor: active
                              ? Palette.white
                              : hasClasses
                                ? Palette.primaryBlue
                                : 'transparent'
                          }
                        ]}
                      />
                    </AnimatedPressable>
                  );
                })}
              </ScrollView>

              <GlassCard variant="blue">
                <Text style={styles.ttBannerLabel}>{DAY_FULL_LABELS[selectedDay]}</Text>
                <Text style={styles.ttBannerVal}>
                  {daySlots.length} {daySlots.length === 1 ? 'Class Scheduled' : 'Classes Scheduled'}
                </Text>
              </GlassCard>

              {daySlots.length === 0 ? (
                <EmptyState
                  title="No classes scheduled"
                  message={`There are no active timetable entries on ${DAY_FULL_LABELS[selectedDay]}.`}
                />
              ) : (
                <View style={styles.stackSm}>
                  {daySlots.map((slot) => {
                    const state = classifyTimeSlot(
                      slot.startMinute,
                      slot.endMinute,
                      isTodaySelected,
                      nowMinutes
                    );
                    return (
                      <SurfaceCard key={slot.id} style={styles.card}>
                        <View style={styles.cardTop}>
                          <View style={styles.titleCol}>
                            <Text style={styles.cardTitle}>{slot.subjectName}</Text>
                            <Text style={styles.cardSub}>{slot.periodLabel}</Text>
                          </View>
                          <StatusBadge
                            label={state === 'SCHEDULED' ? slot.subjectCode || 'CLASS' : state}
                            tone={
                              state === 'LIVE'
                                ? 'warning'
                                : state === 'DONE'
                                  ? 'neutral'
                                  : state === 'UPCOMING'
                                    ? 'success'
                                    : 'info'
                            }
                          />
                        </View>
                        <View style={styles.slotMetaRow}>
                          <View style={styles.metaItem}>
                            <Clock size={14} color={Palette.primaryBlue} />
                            <Text style={styles.metaText}>
                              {slot.startTime} – {slot.endTime}
                            </Text>
                          </View>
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
            </>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </PortalScreenState>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.background },
  content: { padding: Spacing.lg, paddingBottom: 108, gap: Spacing.md },
  orbOrange: {
    position: 'absolute',
    top: -40,
    right: -40,
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(255, 150, 56, 0.08)'
  },
  segmentBar: {
    flexDirection: 'row',
    backgroundColor: Palette.white,
    borderRadius: Radii.pill,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 4,
    gap: 4
  },
  segmentBtn: {
    flex: 1,
    minWidth: 0,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.xs,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center'
  },
  segmentBtnActive: { backgroundColor: Palette.primaryBlue },
  segmentText: { ...Typography.bodyStrong, fontSize: 13, color: Palette.textSecondary },
  segmentTextActive: { color: Palette.white, fontWeight: '700' },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.18)'
  },
  heroPillText: { ...Typography.caption, fontWeight: '700', color: Palette.white },
  heroStats: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.md },
  heroCell: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2 },
  heroLabel: { ...Typography.caption, color: 'rgba(255,255,255,0.82)' },
  heroVal: { ...Typography.hero, color: Palette.white },
  chartCard: { gap: Spacing.sm },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  subjGrid: { gap: Spacing.xs },
  subjRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 4
  },
  subjName: { flex: 1, minWidth: 0, ...Typography.body, color: Palette.textPrimary },
  subjPct: { flexShrink: 0, ...Typography.bodyStrong, color: Palette.primaryBlue },
  chipRow: { gap: Spacing.sm, paddingVertical: 2 },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border
  },
  chipActive: { backgroundColor: Palette.primaryBlue, borderColor: Palette.primaryBlue },
  chipText: { ...Typography.bodyStrong, fontSize: 13, color: Palette.textSecondary },
  chipTextActive: { color: Palette.white, fontWeight: '700' },
  stackSm: { gap: Spacing.sm },
  card: { gap: Spacing.sm },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.sm },
  titleCol: { flex: 1, minWidth: 0, gap: 2 },
  cardTitle: { ...Typography.bodyStrong, color: Palette.textPrimary },
  cardSub: { ...Typography.caption, color: Palette.textSecondary },
  scoreRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  scoreLabel: { ...Typography.caption, color: Palette.textSecondary },
  scoreValue: { ...Typography.bodyStrong, color: Palette.deepBlue },
  remarksText: {
    ...Typography.caption,
    color: Palette.textSecondary,
    backgroundColor: Palette.surfaceMuted,
    padding: Spacing.sm,
    borderRadius: Radii.sm
  },
  reviewComment: { ...Typography.body, color: Palette.textPrimary },
  ratingsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Palette.softOrange,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radii.pill
  },
  ratingText: { ...Typography.micro, color: Palette.deepOrange },
  dateFooter: { ...Typography.micro, color: Palette.textMuted },
  dayPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    minWidth: 56,
    gap: 3
  },
  dayPillActive: { backgroundColor: Palette.primaryBlue, borderColor: Palette.primaryBlue },
  dayPillText: { ...Typography.caption, color: Palette.textSecondary, fontWeight: '700' },
  dayPillTextActive: { color: Palette.white },
  dayDot: { width: 5, height: 5, borderRadius: 2.5 },
  ttBannerLabel: { ...Typography.caption, color: 'rgba(255,255,255,0.8)' },
  ttBannerVal: { ...Typography.title, color: Palette.white, marginTop: 2 },
  slotMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { ...Typography.caption, color: Palette.textSecondary }
});
