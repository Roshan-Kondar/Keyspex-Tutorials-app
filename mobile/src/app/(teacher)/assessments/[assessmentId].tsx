import { useLocalSearchParams } from 'expo-router';
import { CheckCircle2, Save } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { AppButton } from '@/components/ui/AppButton';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTeacherAssessmentDetail, useTeacherMutations } from '@/hooks/useTeacherData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { AssessmentStatus } from '@/types/api';
import { formatDateShort } from '@/utils/format';
import { validateAssessmentMarkEntry } from '@/utils/teacherHelpers';

interface DraftMarkState {
  marksText: string;
  isAbsent: boolean;
  remarks: string;
}

export default function TeacherAssessmentMarksEntryScreen() {
  const { assessmentId } = useLocalSearchParams<{ assessmentId: string }>();
  const { data, isLoading, isError, error, refetch } = useTeacherAssessmentDetail(
    assessmentId ?? ''
  );
  const { saveAssessmentMarks } = useTeacherMutations();

  const [drafts, setDrafts] = useState<Record<string, DraftMarkState>>({});

  const rosterWithDrafts = useMemo(() => {
    const roster = data?.roster ?? [];
    return roster.map((r) => {
      const override = drafts[r.studentId];
      return {
        ...r,
        marksText:
          override?.marksText ??
          (r.obtainedMarks !== null && r.obtainedMarks !== undefined
            ? String(r.obtainedMarks)
            : ''),
        isAbsent: override?.isAbsent ?? r.isAbsent,
        remarks: override?.remarks ?? r.remarks
      };
    });
  }, [data?.roster, drafts]);

  const updateRow = (studentId: string, patch: Partial<DraftMarkState>, fallback: DraftMarkState) => {
    setDrafts((prev) => {
      const current = prev[studentId] ?? fallback;
      return {
        ...prev,
        [studentId]: { ...current, ...patch }
      };
    });
  };

  const handleSave = async (targetStatus: AssessmentStatus) => {
    if (!data || !assessmentId) return;
    if (rosterWithDrafts.length === 0) {
      Alert.alert('No Students', 'No active students are enrolled in this class/batch.');
      return;
    }

    const entries: {
      studentId: string;
      obtainedMarks: number | null;
      isAbsent: boolean;
      remarks?: string;
    }[] = [];

    for (const row of rosterWithDrafts) {
      const hasInput = row.isAbsent || row.marksText.trim().length > 0;
      if (!hasInput && targetStatus === 'DRAFT') {
        continue;
      }
      const check = validateAssessmentMarkEntry({
        obtainedMarksText: row.marksText,
        isAbsent: row.isAbsent,
        maxMarks: data.assessment.maxMarks
      });
      if (!check.valid) {
        Alert.alert('Invalid Marks', `${row.fullName}: ${check.error}`);
        return;
      }
      entries.push({
        studentId: row.studentId,
        obtainedMarks: check.obtainedMarks,
        isAbsent: row.isAbsent,
        remarks: row.remarks.trim() || undefined
      });
    }

    if (entries.length === 0) {
      Alert.alert('Enter Marks', 'Enter marks or mark absent for at least one student.');
      return;
    }

    try {
      await saveAssessmentMarks.mutateAsync({
        assessmentId,
        body: {
          status: targetStatus,
          entries
        }
      });
      setDrafts({});
      Alert.alert(
        targetStatus === 'PUBLISHED' ? 'Marks Published' : 'Draft Saved',
        targetStatus === 'PUBLISHED'
          ? 'Student progress has been updated and notifications were sent.'
          : 'Marks saved as draft.'
      );
    } catch (err) {
      Alert.alert('Save Failed', getErrorMessage(err));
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

  const { assessment } = data;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <FlatList
        data={rosterWithDrafts}
        keyExtractor={(item) => item.studentId}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <GlassCard variant="blue" style={styles.heroCard}>
            <View style={styles.heroTop}>
              <View style={styles.heroInfo}>
                <Text style={styles.heroTitle}>{assessment.title}</Text>
                <Text style={styles.heroMeta}>
                  {assessment.subjectName} • {assessment.classBatchName} • Max {assessment.maxMarks}
                </Text>
                <Text style={styles.heroMeta}>
                  {assessment.examType} • {formatDateShort(assessment.examDate)}
                </Text>
              </View>
              <StatusBadge
                label={assessment.status}
                tone={assessment.status === 'PUBLISHED' ? 'success' : 'warning'}
              />
            </View>
          </GlassCard>
        }
        renderItem={({ item }) => {
          const baseState: DraftMarkState = {
            marksText: item.marksText,
            isAbsent: item.isAbsent,
            remarks: item.remarks
          };
          return (
            <SurfaceCard style={styles.rowCard}>
              <View style={styles.rowHeader}>
                <View style={styles.studentCol}>
                  <Text style={styles.studentName}>{item.fullName}</Text>
                  <Text style={styles.studentCode}>{item.studentCode}</Text>
                </View>

                <TouchableOpacity
                  onPress={() =>
                    updateRow(
                      item.studentId,
                      {
                        isAbsent: !item.isAbsent,
                        marksText: !item.isAbsent ? '' : item.marksText
                      },
                      baseState
                    )
                  }
                  style={[styles.absentChip, item.isAbsent && styles.absentChipActive]}
                >
                  <Text style={[styles.absentText, item.isAbsent && styles.absentTextActive]}>
                    {item.isAbsent ? 'ABSENT' : 'Present'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.inputsRow}>
                <View style={styles.scoreWrap}>
                  <TextInput
                    value={item.isAbsent ? '' : item.marksText}
                    onChangeText={(txt) =>
                      updateRow(item.studentId, { marksText: txt, isAbsent: false }, baseState)
                    }
                    editable={!item.isAbsent}
                    keyboardType="numeric"
                    placeholder={item.isAbsent ? 'Absent' : `0 – ${assessment.maxMarks}`}
                    placeholderTextColor={Palette.textMuted}
                    style={[styles.scoreInput, item.isAbsent && styles.scoreInputDisabled]}
                  />
                  <Text style={styles.maxLabel}>/ {assessment.maxMarks}</Text>
                </View>

                <TextInput
                  value={item.remarks}
                  onChangeText={(txt) => updateRow(item.studentId, { remarks: txt }, baseState)}
                  placeholder="Optional remark..."
                  placeholderTextColor={Palette.textMuted}
                  style={styles.remarkInput}
                />
              </View>
            </SurfaceCard>
          );
        }}
        ListEmptyComponent={
          <EmptyState
            title="No students in batch"
            message="There are no active students enrolled in this class/batch yet."
          />
        }
      />

      {rosterWithDrafts.length > 0 ? (
        <View style={styles.footerBar}>
          <AppButton
            label="Save Draft"
            variant="secondary"
            loading={saveAssessmentMarks.isPending}
            icon={<Save size={15} color={Palette.primaryBlue} />}
            onPress={() => void handleSave('DRAFT')}
            style={styles.flexBtn}
          />
          <AppButton
            label="Publish Marks"
            variant="primary"
            loading={saveAssessmentMarks.isPending}
            icon={<CheckCircle2 size={15} color={Palette.white} />}
            onPress={() => void handleSave('PUBLISHED')}
            style={styles.flexBtn}
          />
        </View>
      ) : null}
    </KeyboardAvoidingView>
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
  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: 96
  },
  heroCard: {
    gap: Spacing.xs
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm
  },
  heroInfo: {
    flex: 1,
    gap: 2
  },
  heroTitle: {
    ...Typography.title,
    color: Palette.white
  },
  heroMeta: {
    ...Typography.caption,
    color: 'rgba(255,255,255,0.9)'
  },
  rowCard: {
    gap: Spacing.sm
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm
  },
  studentCol: {
    flex: 1
  },
  studentName: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary
  },
  studentCode: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  absentChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    backgroundColor: Palette.successSoft,
    borderWidth: 1,
    borderColor: '#BDE7D4'
  },
  absentChipActive: {
    backgroundColor: Palette.errorSoft,
    borderColor: '#F7C2C2'
  },
  absentText: {
    ...Typography.micro,
    color: Palette.success,
    fontWeight: '700'
  },
  absentTextActive: {
    color: Palette.error
  },
  inputsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm
  },
  scoreWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  scoreInput: {
    width: 86,
    borderWidth: 1,
    borderColor: Palette.blueBorder,
    borderRadius: Radii.md,
    backgroundColor: Palette.softBlue,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
    textAlign: 'center',
    ...Typography.bodyStrong,
    color: Palette.textPrimary
  },
  scoreInputDisabled: {
    backgroundColor: Palette.surfaceMuted,
    borderColor: Palette.border,
    color: Palette.textMuted
  },
  maxLabel: {
    ...Typography.caption,
    color: Palette.textSecondary,
    fontWeight: '700'
  },
  remarkInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.md,
    backgroundColor: Palette.background,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    ...Typography.body,
    color: Palette.textPrimary
  },
  footerBar: {
    flexDirection: 'row',
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: Palette.white,
    borderTopWidth: 1,
    borderTopColor: Palette.border
  },
  flexBtn: {
    flex: 1
  }
});
