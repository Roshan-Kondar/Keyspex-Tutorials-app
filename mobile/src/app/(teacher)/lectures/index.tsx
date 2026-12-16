import { BookCheck, Clock, Plus } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LectureLogModal } from '@/components/teacher/LectureLogModal';
import { AppButton } from '@/components/ui/AppButton';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTeacherHome, useTeacherLectures } from '@/hooks/useTeacherData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import { formatDateShort } from '@/utils/format';
import { formatMinutesToDuration } from '@/utils/teacherHelpers';

export default function TeacherLecturesHistoryScreen() {
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>('ALL');
  const [logModalOpen, setLogModalOpen] = useState(false);

  const homeQuery = useTeacherHome();
  const assignments = useMemo(() => homeQuery.data?.assignments ?? [], [homeQuery.data?.assignments]);
  const selectedAssignment = assignments.find((a) => a.id === selectedAssignmentId);

  const lecturesQuery = useTeacherLectures({
    classBatchId: selectedAssignment?.classBatchId ?? 'ALL',
    subjectId: selectedAssignment?.subjectId ?? 'ALL'
  });

  const summary = lecturesQuery.data?.summary;
  const items = lecturesQuery.data?.items ?? [];

  return (
    <View style={styles.flex}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterBar}
        contentContainerStyle={styles.filterContent}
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

      {lecturesQuery.isLoading ? (
        <View style={styles.pad}>
          <LoadingSkeleton count={4} />
        </View>
      ) : lecturesQuery.isError ? (
        <View style={styles.pad}>
          <ErrorState
            message={getErrorMessage(lecturesQuery.error)}
            onRetry={() => void lecturesQuery.refetch()}
          />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={lecturesQuery.isRefetching}
              onRefresh={() => void lecturesQuery.refetch()}
              tintColor={Palette.primaryBlue}
            />
          }
          ListHeaderComponent={
            <View style={styles.headerStack}>
              <GlassCard variant="blue" style={styles.heroCard}>
                <View style={styles.heroTop}>
                  <View>
                    <Text style={styles.heroKicker}>TOTAL LECTURES CONDUCTED</Text>
                    <Text style={styles.heroVal}>{summary?.totalConducted ?? 0}</Text>
                    <Text style={styles.heroSub}>
                      {summary?.thisMonthConducted ?? 0} this month •{' '}
                      {formatMinutesToDuration(summary?.totalMinutes ?? 0)} total
                    </Text>
                  </View>
                  <AppButton
                    label="Add"
                    variant="secondary"
                    icon={<Plus size={14} color={Palette.primaryBlue} />}
                    onPress={() => setLogModalOpen(true)}
                    style={styles.addBtn}
                  />
                </View>
              </GlassCard>

              {summary && summary.byBatchSubject.length > 0 ? (
                <SurfaceCard style={styles.breakdownCard}>
                  <Text style={styles.sectionTitle}>Count by Batch & Subject</Text>
                  {summary.byBatchSubject.map((row) => (
                    <View
                      key={`${row.classBatchId}:${row.subjectId}`}
                      style={styles.breakdownRow}
                    >
                      <View style={styles.breakdownLeft}>
                        <Text style={styles.breakdownName}>
                          {row.subjectName} • {row.classBatchName}
                        </Text>
                        <Text style={styles.breakdownSub}>
                          {formatMinutesToDuration(row.totalMinutes)} taught
                        </Text>
                      </View>
                      <StatusBadge label={`${row.count} lectures`} tone="info" />
                    </View>
                  ))}
                </SurfaceCard>
              ) : null}
            </View>
          }
          renderItem={({ item }) => (
            <SurfaceCard style={styles.logCard}>
              <View style={styles.logTop}>
                <View style={styles.logTitleRow}>
                  <BookCheck size={16} color={Palette.primaryBlue} />
                  <Text style={styles.logTopic}>{item.topicCovered}</Text>
                </View>
                <StatusBadge
                  label={item.status}
                  tone={item.status === 'CONDUCTED' ? 'success' : 'neutral'}
                />
              </View>
              <Text style={styles.logMeta}>
                {item.subjectName} • {item.classBatchName} • {formatDateShort(item.dateKey)}
              </Text>
              <View style={styles.durationRow}>
                <Clock size={13} color={Palette.textSecondary} />
                <Text style={styles.logMeta}>
                  {item.durationMinutes} mins
                  {item.startTime && item.endTime ? ` (${item.startTime}–${item.endTime})` : ''}
                </Text>
              </View>
              {item.notes ? <Text style={styles.logNotes}>{item.notes}</Text> : null}
            </SurfaceCard>
          )}
          ListEmptyComponent={
            <EmptyState
              title="No lectures logged yet"
              message="Log conducted lectures from Today's Schedule, Weekly Timetable, or tap Add above."
              actionLabel="Log Lecture"
              onAction={() => setLogModalOpen(true)}
            />
          }
        />
      )}

      <LectureLogModal
        visible={logModalOpen}
        onClose={() => setLogModalOpen(false)}
        assignments={assignments}
      />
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
  filterBar: {
    flexGrow: 0,
    paddingVertical: Spacing.sm
  },
  filterContent: {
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
  headerStack: {
    gap: Spacing.md
  },
  heroCard: {
    gap: Spacing.sm
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md
  },
  heroKicker: {
    ...Typography.micro,
    color: 'rgba(255,255,255,0.85)'
  },
  heroVal: {
    fontSize: 32,
    fontWeight: '800',
    color: Palette.white
  },
  heroSub: {
    ...Typography.caption,
    color: 'rgba(255,255,255,0.9)'
  },
  addBtn: {
    minHeight: 38,
    paddingHorizontal: Spacing.md
  },
  breakdownCard: {
    gap: Spacing.sm
  },
  sectionTitle: {
    ...Typography.section,
    color: Palette.textPrimary
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Palette.border
  },
  breakdownLeft: {
    flex: 1,
    gap: 2
  },
  breakdownName: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary
  },
  breakdownSub: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  logCard: {
    gap: 4
  },
  logTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm
  },
  logTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  logTopic: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary,
    flex: 1
  },
  logMeta: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  durationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5
  },
  logNotes: {
    ...Typography.caption,
    color: Palette.textPrimary,
    marginTop: 4
  }
});
