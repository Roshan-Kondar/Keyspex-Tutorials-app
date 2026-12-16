import { useLocalSearchParams } from 'expo-router';
import { MessageSquarePlus, X } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { MarksTrendChart } from '@/components/portal/MarksTrendChart';
import { AppButton } from '@/components/ui/AppButton';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTeacherMutations, useTeacherStudentDetail } from '@/hooks/useTeacherData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { FeedbackSentiment, FeedbackVisibility } from '@/types/api';
import { formatDateShort } from '@/utils/format';

export default function TeacherStudentDetailScreen() {
  const { studentId, subjectId } = useLocalSearchParams<{
    studentId: string;
    subjectId?: string;
  }>();

  const [activeSubjectId, setActiveSubjectId] = useState(subjectId ?? 'ALL');
  const { data, isLoading, isError, error, refetch, isRefetching } = useTeacherStudentDetail(
    studentId ?? '',
    activeSubjectId
  );
  const { createStudentFeedback } = useTeacherMutations();

  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [fbTitle, setFbTitle] = useState('');
  const [fbComment, setFbComment] = useState('');
  const [fbSentiment, setFbSentiment] = useState<FeedbackSentiment>('POSITIVE');
  const [fbVisibility, setFbVisibility] = useState<FeedbackVisibility>('PARENT_AND_STUDENT');

  const handleSaveFeedback = async () => {
    if (!studentId || fbTitle.trim().length < 2 || fbComment.trim().length < 2) {
      Alert.alert('Required', 'Enter both a title and comment for the student review.');
      return;
    }
    try {
      await createStudentFeedback.mutateAsync({
        studentId,
        body: {
          subjectId:
            activeSubjectId !== 'ALL'
              ? activeSubjectId
              : data?.subjects[0]?.id,
          category: 'ACADEMIC',
          sentiment: fbSentiment,
          title: fbTitle.trim(),
          comment: fbComment.trim(),
          visibility: fbVisibility
        }
      });
      setFeedbackOpen(false);
      setFbTitle('');
      setFbComment('');
    } catch (err) {
      Alert.alert('Could Not Save Review', getErrorMessage(err));
    }
  };

  if (isLoading) {
    return (
      <View style={styles.pad}>
        <LoadingSkeleton count={4} />
      </View>
    );
  }

  if (isError || !data) {
    return (
      <View style={styles.pad}>
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={() => void refetch()}
          tintColor={Palette.primaryBlue}
        />
      }
    >
      <GlassCard variant="blue" style={styles.heroCard}>
        <Text style={styles.studentName}>{data.student.fullName}</Text>
        <Text style={styles.studentMeta}>
          {data.student.studentCode} • {data.student.classBatchName} • {data.student.branchName}
        </Text>
        <View style={styles.statsRow}>
          <View style={styles.statTile}>
            <Text style={styles.statVal}>{data.summary.averagePercent}%</Text>
            <Text style={styles.statLabel}>Average</Text>
          </View>
          <View style={styles.statTile}>
            <Text style={styles.statVal}>{data.summary.highestPercent}%</Text>
            <Text style={styles.statLabel}>Highest</Text>
          </View>
          <View style={styles.statTile}>
            <Text style={styles.statVal}>{data.summary.attendance.attendancePct}%</Text>
            <Text style={styles.statLabel}>Attendance</Text>
          </View>
        </View>
      </GlassCard>

      {data.subjects.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          <TouchableOpacity
            onPress={() => setActiveSubjectId('ALL')}
            style={[styles.chip, activeSubjectId === 'ALL' && styles.chipActive]}
          >
            <Text style={[styles.chipText, activeSubjectId === 'ALL' && styles.chipTextActive]}>
              All My Subjects
            </Text>
          </TouchableOpacity>
          {data.subjects.map((s) => {
            const active = activeSubjectId === s.id;
            return (
              <TouchableOpacity
                key={s.id}
                onPress={() => setActiveSubjectId(s.id)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{s.name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      <SurfaceCard style={styles.card}>
        <Text style={styles.sectionTitle}>Performance Trend</Text>
        <MarksTrendChart data={data.trend} />
      </SurfaceCard>

      <SurfaceCard style={styles.card}>
        <Text style={styles.sectionTitle}>Test Scores ({data.exams.length})</Text>
        {data.exams.length === 0 ? (
          <Text style={styles.emptyText}>No published test scores in your subject(s) yet.</Text>
        ) : (
          data.exams.map((e) => (
            <View key={e.assessmentId} style={styles.examRow}>
              <View style={styles.examInfo}>
                <Text style={styles.examTitle}>{e.title}</Text>
                <Text style={styles.examMeta}>
                  {e.subjectName} • {formatDateShort(e.examDate)}
                </Text>
                {e.remarks ? <Text style={styles.remarkText}>{e.remarks}</Text> : null}
              </View>
              <StatusBadge
                label={
                  e.isAbsent
                    ? 'ABSENT'
                    : `${e.obtainedMarks ?? 0}/${e.maxMarks} (${e.percent ?? 0}%)`
                }
                tone={
                  e.isAbsent
                    ? 'error'
                    : (e.percent ?? 0) >= 75
                      ? 'success'
                      : (e.percent ?? 0) >= 40
                        ? 'info'
                        : 'warning'
                }
              />
            </View>
          ))
        )}
      </SurfaceCard>

      <SurfaceCard style={styles.card}>
        <View style={styles.fbHeader}>
          <Text style={styles.sectionTitle}>Teacher Reviews ({data.feedback.length})</Text>
          <AppButton
            label="Add Review"
            variant="secondary"
            icon={<MessageSquarePlus size={14} color={Palette.primaryBlue} />}
            onPress={() => setFeedbackOpen(true)}
            style={styles.fbBtn}
          />
        </View>
        {data.feedback.length === 0 ? (
          <Text style={styles.emptyText}>No reviews recorded yet.</Text>
        ) : (
          data.feedback.map((f) => (
            <View key={f.id} style={styles.fbRow}>
              <View style={styles.fbTop}>
                <Text style={styles.examTitle}>{f.title}</Text>
                <StatusBadge
                  label={f.sentiment}
                  tone={
                    f.sentiment === 'POSITIVE'
                      ? 'success'
                      : f.sentiment === 'NEEDS_ATTENTION'
                        ? 'warning'
                        : 'info'
                  }
                />
              </View>
              <Text style={styles.fbComment}>{f.comment}</Text>
              <Text style={styles.examMeta}>
                {f.visibility === 'PARENT_ONLY' ? 'Parent Only' : 'Parent & Student'} •{' '}
                {formatDateShort(f.publishedAt)}
              </Text>
            </View>
          ))
        )}
      </SurfaceCard>

      <Modal
        visible={feedbackOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFeedbackOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setFeedbackOpen(false)}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <View style={styles.fbHeader}>
              <Text style={styles.sectionTitle}>Add Student Review</Text>
              <TouchableOpacity onPress={() => setFeedbackOpen(false)} hitSlop={8}>
                <X size={18} color={Palette.textSecondary} />
              </TouchableOpacity>
            </View>

            <TextInput
              value={fbTitle}
              onChangeText={setFbTitle}
              placeholder="Title (e.g. Strong Improvement in Calculus)"
              placeholderTextColor={Palette.textMuted}
              style={styles.input}
            />
            <TextInput
              value={fbComment}
              onChangeText={setFbComment}
              placeholder="Write feedback..."
              placeholderTextColor={Palette.textMuted}
              multiline
              numberOfLines={3}
              style={[styles.input, styles.textArea]}
            />

            <View style={styles.chipRow}>
              {(['POSITIVE', 'NEUTRAL', 'NEEDS_ATTENTION'] as const).map((s) => (
                <TouchableOpacity
                  key={s}
                  onPress={() => setFbSentiment(s)}
                  style={[styles.chip, fbSentiment === s && styles.chipActive]}
                >
                  <Text style={[styles.chipText, fbSentiment === s && styles.chipTextActive]}>
                    {s}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.chipRow}>
              {(['PARENT_AND_STUDENT', 'PARENT_ONLY'] as const).map((v) => (
                <TouchableOpacity
                  key={v}
                  onPress={() => setFbVisibility(v)}
                  style={[styles.chip, fbVisibility === v && styles.chipActive]}
                >
                  <Text style={[styles.chipText, fbVisibility === v && styles.chipTextActive]}>
                    {v === 'PARENT_ONLY' ? 'Parent Only' : 'Parent & Student'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <AppButton
              label="Save Review"
              loading={createStudentFeedback.isPending}
              onPress={() => void handleSaveFeedback()}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: {
    padding: Spacing.lg
  },
  container: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxxl
  },
  heroCard: {
    gap: Spacing.sm
  },
  studentName: {
    ...Typography.title,
    color: Palette.white
  },
  studentMeta: {
    ...Typography.caption,
    color: 'rgba(255,255,255,0.88)'
  },
  statsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.xs
  },
  statTile: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: Radii.md,
    padding: Spacing.sm,
    alignItems: 'center'
  },
  statVal: {
    ...Typography.section,
    color: Palette.white,
    fontWeight: '700'
  },
  statLabel: {
    ...Typography.micro,
    color: 'rgba(255,255,255,0.88)'
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm
  },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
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
  card: {
    gap: Spacing.sm
  },
  sectionTitle: {
    ...Typography.section,
    color: Palette.textPrimary
  },
  emptyText: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  examRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.border
  },
  examInfo: {
    flex: 1,
    gap: 2
  },
  examTitle: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary
  },
  examMeta: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  remarkText: {
    ...Typography.caption,
    color: Palette.primaryBlue
  },
  fbHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm
  },
  fbBtn: {
    minHeight: 36,
    paddingHorizontal: Spacing.md
  },
  fbRow: {
    gap: 4,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.border
  },
  fbTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm
  },
  fbComment: {
    ...Typography.body,
    color: Palette.textPrimary
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 36, 66, 0.45)',
    justifyContent: 'center',
    padding: Spacing.lg
  },
  modalCard: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    padding: Spacing.lg,
    gap: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.border
  },
  input: {
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.md,
    backgroundColor: Palette.background,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    ...Typography.body,
    color: Palette.textPrimary
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: 'top'
  }
});
