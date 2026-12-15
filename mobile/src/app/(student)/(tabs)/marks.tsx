import { Award } from 'lucide-react-native';
import React, { useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MarksTrendChart } from '@/components/student/MarksTrendChart';
import { StudentHeader } from '@/components/student/StudentHeader';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useStudentMarks } from '@/hooks/useStudentData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { StudentMarkItem, StudentSubjectOption } from '@/types/api';
import { formatDateShort } from '@/utils/format';
import { formatScoreLabel } from '@/utils/studentHelpers';

export default function StudentMarksScreen() {
  const insets = useSafeAreaInsets();
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('ALL');
  const [cachedSubjects, setCachedSubjects] = useState<StudentSubjectOption[]>([]);

  const { data, isLoading, isError, error, refetch, isRefetching } = useStudentMarks({
    subjectId: selectedSubjectId === 'ALL' ? undefined : selectedSubjectId,
    limit: 50
  });

  const subjects =
    data?.subjects && data.subjects.length >= cachedSubjects.length ? data.subjects : cachedSubjects;

  if (data?.subjects && data.subjects.length > cachedSubjects.length) {
    setCachedSubjects(data.subjects);
  }

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.pad}>
          <StudentHeader title="Marks & Progress" />
          <LoadingSkeleton count={4} />
        </View>
      </SafeAreaView>
    );
  }

  if (isError || !data) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.pad}>
          <StudentHeader title="Marks & Progress" />
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        </View>
      </SafeAreaView>
    );
  }

  const renderMarkItem = ({ item }: { item: StudentMarkItem }) => {
    const tone = item.isAbsent
      ? 'neutral'
      : (item.percent ?? 0) >= 75
        ? 'success'
        : (item.percent ?? 0) >= 40
          ? 'info'
          : 'warning';

    return (
      <SurfaceCard style={styles.markCard}>
        <View style={styles.markTop}>
          <View style={styles.markTitleCol}>
            <Text style={styles.markTitle}>{item.title}</Text>
            <Text style={styles.markMeta}>
              {item.subjectName} • {item.examType.replace('_', ' ')} • {formatDateShort(item.examDate)}
            </Text>
          </View>
          <StatusBadge label={item.isAbsent ? 'ABSENT' : `${item.percent ?? 0}%`} tone={tone} />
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
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View pointerEvents="none" style={styles.orbOrange} />
      <FlatList
        data={data.items}
        keyExtractor={(item) => item.id}
        renderItem={renderMarkItem}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: 108 + insets.bottom }
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={Palette.primaryBlue}
          />
        }
        ListHeaderComponent={
          <View style={styles.headerStack}>
            <StudentHeader title="Marks & Progress" subtitle="Published class test & exam scores" />

            <GlassCard variant="blue">
              <View style={styles.heroHeader}>
                <View style={styles.heroPill}>
                  <Award size={14} color={Palette.white} />
                  <Text style={styles.heroPillText}>Performance Summary</Text>
                </View>
              </View>
              <View style={styles.heroStats}>
                <View style={styles.heroCell}>
                  <Text style={styles.heroLabel}>Average</Text>
                  <Text style={styles.heroVal}>{data.summary.averagePercent}%</Text>
                </View>
                <View style={styles.heroCell}>
                  <Text style={styles.heroLabel}>Highest</Text>
                  <Text style={[styles.heroVal, { color: '#FFE0B8' }]}>
                    {data.summary.highestPercent}%
                  </Text>
                </View>
                <View style={styles.heroCell}>
                  <Text style={styles.heroLabel}>Tests</Text>
                  <Text style={styles.heroVal}>{data.summary.totalTests}</Text>
                </View>
              </View>
            </GlassCard>

            <SurfaceCard style={styles.chartCard}>
              <Text style={styles.sectionTitle}>Score Trend</Text>
              <MarksTrendChart data={data.summary.trend} />
            </SurfaceCard>

            {selectedSubjectId === 'ALL' && data.summary.subjectAverages.length > 0 ? (
              <SurfaceCard style={styles.chartCard}>
                <Text style={styles.sectionTitle}>Subject Averages</Text>
                <View style={styles.subjGrid}>
                  {data.summary.subjectAverages.map((subj) => (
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
                  <Text style={[styles.chipText, selectedSubjectId === 'ALL' && styles.chipTextActive]}>
                    All Subjects
                  </Text>
                </AnimatedPressable>
                {subjects.map((subj) => {
                  const active = subj.id === selectedSubjectId;
                  return (
                    <AnimatedPressable
                      key={subj.id}
                      onPress={() => setSelectedSubjectId(subj.id)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {subj.name}
                      </Text>
                    </AnimatedPressable>
                  );
                })}
              </ScrollView>
            ) : null}

            <Text style={styles.sectionTitle}>Test History</Text>
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            title="No test marks found"
            message="Published marks for the selected filter will appear here."
          />
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.background },
  pad: { flex: 1, padding: Spacing.lg },
  orbOrange: {
    position: 'absolute',
    top: -30,
    left: -40,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(255, 150, 56, 0.10)'
  },
  listContent: { padding: Spacing.lg, paddingBottom: 104, gap: Spacing.md },
  headerStack: { gap: Spacing.md },
  heroHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radii.pill
  },
  heroPillText: { ...Typography.micro, color: Palette.white },
  heroStats: { flexDirection: 'row', marginTop: Spacing.md, gap: Spacing.sm },
  heroCell: { flex: 1, minWidth: 0 },
  heroLabel: { ...Typography.caption, color: 'rgba(255,255,255,0.82)' },
  heroVal: { ...Typography.hero, color: Palette.white, marginTop: 2 },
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
    paddingVertical: 8,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border
  },
  chipActive: { backgroundColor: Palette.primaryBlue, borderColor: Palette.primaryBlue },
  chipText: { ...Typography.bodyStrong, fontSize: 13, color: Palette.textPrimary },
  chipTextActive: { color: Palette.white },
  markCard: { gap: Spacing.xs },
  markTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.sm },
  markTitleCol: { flex: 1, minWidth: 0, gap: 2 },
  markTitle: { ...Typography.bodyStrong, color: Palette.textPrimary },
  markMeta: { ...Typography.caption, color: Palette.textSecondary },
  scoreRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Palette.border
  },
  scoreLabel: { ...Typography.caption, color: Palette.textSecondary },
  scoreValue: { ...Typography.bodyStrong, color: Palette.deepBlue },
  remarksText: { ...Typography.caption, color: Palette.textSecondary, fontStyle: 'italic' }
});
