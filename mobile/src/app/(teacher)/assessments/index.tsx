import { useRouter } from 'expo-router';
import { ClipboardEdit, Plus } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { AppButton } from '@/components/ui/AppButton';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTeacherAssessments, useTeacherHome } from '@/hooks/useTeacherData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import { formatDateShort } from '@/utils/format';

export default function TeacherAssessmentsListScreen() {
  const router = useRouter();
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>('ALL');

  const homeQuery = useTeacherHome();
  const assignments = useMemo(() => homeQuery.data?.assignments ?? [], [homeQuery.data?.assignments]);
  const selected = assignments.find((a) => a.id === selectedAssignmentId);

  const assessmentsQuery = useTeacherAssessments({
    classBatchId: selected?.classBatchId ?? 'ALL',
    subjectId: selected?.subjectId ?? 'ALL'
  });

  const items = assessmentsQuery.data?.items ?? [];

  return (
    <View style={styles.flex}>
      <View style={styles.topRow}>
        <Text style={styles.subtitle}>Tap a test to enter or update student marks</Text>
        <AppButton
          label="New Test"
          variant="primary"
          icon={<Plus size={15} color={Palette.white} />}
          onPress={() => router.push('/(teacher)/assessments/new')}
          style={styles.newBtn}
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipBar}
        contentContainerStyle={styles.chipContent}
      >
        <TouchableOpacity
          onPress={() => setSelectedAssignmentId('ALL')}
          style={[styles.chip, selectedAssignmentId === 'ALL' && styles.chipActive]}
        >
          <Text style={[styles.chipText, selectedAssignmentId === 'ALL' && styles.chipTextActive]}>
            All Classes & Subjects
          </Text>
        </TouchableOpacity>
        {assignments.map((a) => {
          const active = a.id === selectedAssignmentId;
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

      {assessmentsQuery.isLoading ? (
        <View style={styles.pad}>
          <LoadingSkeleton count={4} />
        </View>
      ) : assessmentsQuery.isError ? (
        <View style={styles.pad}>
          <ErrorState
            message={getErrorMessage(assessmentsQuery.error)}
            onRetry={() => void assessmentsQuery.refetch()}
          />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={assessmentsQuery.isRefetching}
              onRefresh={() => void assessmentsQuery.refetch()}
              tintColor={Palette.primaryBlue}
            />
          }
          renderItem={({ item }) => (
            <AnimatedPressable onPress={() => router.push(`/(teacher)/assessments/${item.id}`)}>
              <SurfaceCard style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.infoCol}>
                    <Text style={styles.title}>{item.title}</Text>
                    <Text style={styles.meta}>
                      {item.subjectName} • {item.classBatchName} • {item.examType}
                    </Text>
                    <Text style={styles.meta}>
                      Date: {formatDateShort(item.examDate)} • Max {item.maxMarks}
                      {item.averagePercent !== null ? ` • Avg ${item.averagePercent}%` : ''}
                    </Text>
                  </View>
                  <StatusBadge
                    label={item.status}
                    tone={item.status === 'PUBLISHED' ? 'success' : 'warning'}
                  />
                </View>

                <View style={styles.cardBottom}>
                  <Text style={styles.gradedText}>
                    Graded: {item.gradedCount}/{item.totalStudentsCount} students
                  </Text>
                  <View style={styles.enterPill}>
                    <ClipboardEdit size={13} color={Palette.primaryBlue} />
                    <Text style={styles.enterText}>Enter Marks</Text>
                  </View>
                </View>
              </SurfaceCard>
            </AnimatedPressable>
          )}
          ListEmptyComponent={
            <EmptyState
              title="No assessments found"
              message="Create a class test or quiz to start entering student marks."
              actionLabel="Create Class Test"
              onAction={() => router.push('/(teacher)/assessments/new')}
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: Palette.background
  },
  pad: {
    padding: Spacing.lg
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md
  },
  subtitle: {
    ...Typography.caption,
    color: Palette.textSecondary,
    flex: 1
  },
  newBtn: {
    minHeight: 38,
    paddingHorizontal: Spacing.md
  },
  chipBar: {
    flexGrow: 0,
    paddingVertical: Spacing.sm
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
  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxxl
  },
  card: {
    gap: Spacing.sm
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm
  },
  infoCol: {
    flex: 1,
    gap: 2
  },
  title: {
    ...Typography.section,
    color: Palette.textPrimary
  },
  meta: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  cardBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Palette.border
  },
  gradedText: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  enterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  enterText: {
    ...Typography.caption,
    color: Palette.primaryBlue,
    fontWeight: '700'
  }
});
