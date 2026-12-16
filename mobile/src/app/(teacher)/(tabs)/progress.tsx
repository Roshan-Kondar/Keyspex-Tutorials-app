import { useRouter } from 'expo-router';
import {
  ChevronRight,
  ClipboardList,
  FileSpreadsheet,
  Plus,
  Search,
  TrendingDown,
  TrendingUp,
  X
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TeacherHeader } from '@/components/teacher/TeacherHeader';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { AppButton } from '@/components/ui/AppButton';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTeacherHome, useTeacherProgress } from '@/hooks/useTeacherData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';

export default function TeacherProgressScreen() {
  const router = useRouter();
  const homeQuery = useTeacherHome();
  const assignments = useMemo(() => homeQuery.data?.assignments ?? [], [homeQuery.data?.assignments]);

  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>('');
  const [search, setSearch] = useState('');

  const activeAssignment =
    assignments.find((a) => a.id === selectedAssignmentId) ?? assignments[0] ?? null;

  const progressQuery = useTeacherProgress({
    classBatchId: activeAssignment?.classBatchId ?? '',
    subjectId: activeAssignment?.subjectId ?? '',
    search: search.trim() || undefined
  });

  const students = progressQuery.data?.students ?? [];
  const summary = progressQuery.data?.summary;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <TeacherHeader title="Student Progress" subtitle="Subject-wise marks & performance" />

      {homeQuery.isLoading ? (
        <View style={styles.pad}>
          <LoadingSkeleton count={4} />
        </View>
      ) : assignments.length === 0 ? (
        <View style={styles.pad}>
          <EmptyState
            title="No assigned subjects yet"
            message="Ask your institute owner to assign you to a class/batch and subject."
          />
        </View>
      ) : (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipBar}
            contentContainerStyle={styles.chipContent}
          >
            {assignments.map((a) => {
              const active = a.id === activeAssignment?.id;
              return (
                <TouchableOpacity
                  key={a.id}
                  onPress={() => setSelectedAssignmentId(a.id)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {a.classBatchName} • {a.subjectCode || a.subjectName}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.searchWrap}>
            <View style={styles.searchBox}>
              <Search size={16} color={Palette.textSecondary} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search student name or code..."
                placeholderTextColor={Palette.textMuted}
                style={styles.searchInput}
              />
              {search.length > 0 ? (
                <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
                  <X size={16} color={Palette.textSecondary} />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          {progressQuery.isLoading ? (
            <View style={styles.pad}>
              <LoadingSkeleton count={4} />
            </View>
          ) : progressQuery.isError ? (
            <View style={styles.pad}>
              <ErrorState
                message={getErrorMessage(progressQuery.error)}
                onRetry={() => void progressQuery.refetch()}
              />
            </View>
          ) : (
            <FlatList
              data={students}
              keyExtractor={(item) => item.studentId}
              contentContainerStyle={styles.listContent}
              refreshControl={
                <RefreshControl
                  refreshing={progressQuery.isRefetching}
                  onRefresh={() => void progressQuery.refetch()}
                  tintColor={Palette.primaryBlue}
                />
              }
              ListHeaderComponent={
                <View style={styles.headerBlock}>
                  <GlassCard variant="blue" style={styles.heroCard}>
                    <View style={styles.heroTop}>
                      <View style={styles.heroLeft}>
                        <Text style={styles.heroKicker}>
                          {progressQuery.data?.subject.name.toUpperCase()} •{' '}
                          {progressQuery.data?.classBatch.name.toUpperCase()}
                        </Text>
                        <Text style={styles.heroVal}>
                          {summary?.classAveragePercent ?? 0}% Class Avg
                        </Text>
                      </View>
                    </View>
                    <View style={styles.heroMetaRow}>
                      <Text style={styles.heroMetaText}>
                        {summary?.studentsCount ?? 0} students •{' '}
                        {summary?.publishedAssessmentsCount ?? 0} published tests •{' '}
                        {summary?.lecturesConducted ?? 0} lectures
                      </Text>
                    </View>
                  </GlassCard>

                  <View style={styles.ctaRow}>
                    <AppButton
                      label="New Class Test"
                      variant="primary"
                      icon={<Plus size={15} color={Palette.white} />}
                      onPress={() => router.push('/(teacher)/assessments/new')}
                      style={styles.flexBtn}
                    />
                    <AppButton
                      label="Enter Marks"
                      variant="secondary"
                      icon={<ClipboardList size={15} color={Palette.primaryBlue} />}
                      onPress={() => router.push('/(teacher)/assessments')}
                      style={styles.flexBtn}
                    />
                  </View>
                  <AppButton
                    label="Import Students (Excel / CSV)"
                    variant="secondary"
                    icon={<FileSpreadsheet size={15} color={Palette.primaryBlue} />}
                    onPress={() => router.push('/(teacher)/students/import')}
                  />
                </View>
              }
              renderItem={({ item }) => (
                <AnimatedPressable
                  onPress={() =>
                    router.push({
                      pathname: '/(teacher)/students/[studentId]',
                      params: {
                        studentId: item.studentId,
                        subjectId: activeAssignment?.subjectId ?? 'ALL'
                      }
                    })
                  }
                >
                  <SurfaceCard style={styles.studentCard}>
                    <View style={styles.cardTop}>
                      <View style={styles.nameCol}>
                        <Text style={styles.studentName}>{item.fullName}</Text>
                        <Text style={styles.studentMeta}>
                          {item.studentCode} • {item.testsAttempted} tests
                          {item.latestScore ? ` • Latest: ${item.latestScore}` : ''}
                        </Text>
                      </View>

                      <View style={styles.rightCol}>
                        <StatusBadge
                          label={
                            item.averagePercent !== null ? `${item.averagePercent}%` : 'NO MARKS'
                          }
                          tone={
                            item.averagePercent === null
                              ? 'neutral'
                              : item.averagePercent >= 75
                                ? 'success'
                                : item.averagePercent >= 45
                                  ? 'info'
                                  : 'warning'
                          }
                        />
                        {item.trendDirection === 'UP' ? (
                          <TrendingUp size={15} color={Palette.success} />
                        ) : item.trendDirection === 'DOWN' ? (
                          <TrendingDown size={15} color={Palette.error} />
                        ) : null}
                        <ChevronRight size={16} color={Palette.textMuted} />
                      </View>
                    </View>
                    {item.attendancePct !== null ? (
                      <Text style={styles.attLine}>Batch Attendance: {item.attendancePct}%</Text>
                    ) : null}
                  </SurfaceCard>
                </AnimatedPressable>
              )}
              ListEmptyComponent={
                <EmptyState
                  title="No students found"
                  message="No active students match your search in this class/batch."
                />
              }
            />
          )}
        </>
      )}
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
  chipBar: {
    flexGrow: 0,
    paddingVertical: Spacing.xs
  },
  chipContent: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg
  },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border
  },
  chipActive: {
    backgroundColor: Palette.primaryBlue,
    borderColor: Palette.deepBlue
  },
  chipText: {
    ...Typography.caption,
    color: Palette.textPrimary,
    fontWeight: '600'
  },
  chipTextActive: {
    color: Palette.white
  },
  searchWrap: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.xs
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    minHeight: 42
  },
  searchInput: {
    flex: 1,
    ...Typography.body,
    color: Palette.textPrimary
  },
  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: 108
  },
  headerBlock: {
    gap: Spacing.md
  },
  heroCard: {
    gap: Spacing.xs
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  heroLeft: {
    gap: 2
  },
  heroKicker: {
    ...Typography.micro,
    color: 'rgba(255,255,255,0.85)'
  },
  heroVal: {
    fontSize: 28,
    fontWeight: '800',
    color: Palette.white
  },
  heroMetaRow: {
    marginTop: 4
  },
  heroMetaText: {
    ...Typography.caption,
    color: 'rgba(255,255,255,0.9)'
  },
  ctaRow: {
    flexDirection: 'row',
    gap: Spacing.sm
  },
  flexBtn: {
    flex: 1
  },
  studentCard: {
    gap: 4
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm
  },
  nameCol: {
    flex: 1,
    gap: 3
  },
  studentName: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary
  },
  studentMeta: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  rightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  attLine: {
    ...Typography.micro,
    color: Palette.textMuted
  }
});
