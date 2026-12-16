import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { AppButton } from '@/components/ui/AppButton';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, LoadingSkeleton } from '@/components/ui/StateView';
import { useTeacherHome, useTeacherMutations } from '@/hooks/useTeacherData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { ExamType } from '@/types/api';

const EXAM_TYPES: { id: ExamType; label: string }[] = [
  { id: 'CLASS_TEST', label: 'Class Test' },
  { id: 'QUIZ', label: 'Quiz' },
  { id: 'MIDTERM', label: 'Midterm' },
  { id: 'FINAL', label: 'Final' },
  { id: 'ASSIGNMENT', label: 'Assignment' }
];

export default function TeacherCreateAssessmentScreen() {
  const router = useRouter();
  const homeQuery = useTeacherHome();
  const { createAssessment } = useTeacherMutations();

  const assignments = useMemo(() => homeQuery.data?.assignments ?? [], [homeQuery.data?.assignments]);
  const [assignmentId, setAssignmentId] = useState('');
  const [title, setTitle] = useState('');
  const [examType, setExamType] = useState<ExamType>('CLASS_TEST');
  const [examDateText, setExamDateText] = useState(() => new Date().toISOString().slice(0, 10));
  const [maxMarksText, setMaxMarksText] = useState('50');
  const [passingMarksText, setPassingMarksText] = useState('20');
  const [remarks, setRemarks] = useState('');

  const activeAssignment =
    assignments.find((a) => a.id === assignmentId) ?? assignments[0] ?? null;

  const handleCreate = async () => {
    if (!activeAssignment) {
      Alert.alert('Assignment Required', 'Select a class and subject first.');
      return;
    }
    if (title.trim().length < 2) {
      Alert.alert('Title Required', 'Enter a test or exam title.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(examDateText.trim())) {
      Alert.alert('Invalid Date', 'Enter the exam date as YYYY-MM-DD.');
      return;
    }
    const maxMarks = Number(maxMarksText);
    if (!Number.isFinite(maxMarks) || maxMarks < 1) {
      Alert.alert('Invalid Max Marks', 'Max marks must be at least 1.');
      return;
    }
    const passingMarks = passingMarksText.trim() ? Number(passingMarksText) : undefined;
    if (passingMarks !== undefined && (!Number.isFinite(passingMarks) || passingMarks < 0 || passingMarks > maxMarks)) {
      Alert.alert('Invalid Passing Marks', `Passing marks must be between 0 and ${maxMarks}.`);
      return;
    }

    try {
      const created = await createAssessment.mutateAsync({
        classBatchId: activeAssignment.classBatchId,
        subjectId: activeAssignment.subjectId,
        title: title.trim(),
        examType,
        examDate: new Date(`${examDateText.trim()}T10:00:00.000Z`).toISOString(),
        maxMarks,
        passingMarks,
        remarks: remarks.trim() || undefined,
        status: 'DRAFT'
      });
      router.replace(`/(teacher)/assessments/${created.id}`);
    } catch (err) {
      Alert.alert('Could Not Create Test', getErrorMessage(err));
    }
  };

  if (homeQuery.isLoading) {
    return (
      <View style={styles.pad}>
        <LoadingSkeleton count={3} />
      </View>
    );
  }

  if (assignments.length === 0) {
    return (
      <View style={styles.pad}>
        <EmptyState
          title="No assigned subjects"
          message="You need an assigned class/batch and subject before creating a test."
        />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <SurfaceCard style={styles.card}>
          <Text style={styles.label}>Class & Subject *</Text>
          <View style={styles.chipWrap}>
            {assignments.map((a) => {
              const active = a.id === activeAssignment?.id;
              return (
                <TouchableOpacity
                  key={a.id}
                  onPress={() => setAssignmentId(a.id)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {a.classBatchName} • {a.subjectCode || a.subjectName}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.label}>Test / Exam Title *</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Algebra Class Test 2"
            placeholderTextColor={Palette.textMuted}
            style={styles.input}
          />

          <Text style={styles.label}>Exam Type *</Text>
          <View style={styles.chipWrap}>
            {EXAM_TYPES.map((t) => {
              const active = examType === t.id;
              return (
                <TouchableOpacity
                  key={t.id}
                  onPress={() => setExamType(t.id)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.label}>Date (YYYY-MM-DD) *</Text>
          <TextInput
            value={examDateText}
            onChangeText={setExamDateText}
            placeholder="2026-12-16"
            placeholderTextColor={Palette.textMuted}
            style={styles.input}
          />

          <View style={styles.rowFields}>
            <View style={styles.half}>
              <Text style={styles.label}>Max Marks *</Text>
              <TextInput
                value={maxMarksText}
                onChangeText={setMaxMarksText}
                keyboardType="numeric"
                style={styles.input}
              />
            </View>
            <View style={styles.half}>
              <Text style={styles.label}>Passing Marks</Text>
              <TextInput
                value={passingMarksText}
                onChangeText={setPassingMarksText}
                keyboardType="numeric"
                style={styles.input}
              />
            </View>
          </View>

          <Text style={styles.label}>Notes / Syllabus (Optional)</Text>
          <TextInput
            value={remarks}
            onChangeText={setRemarks}
            placeholder="Chapters 1 to 3..."
            placeholderTextColor={Palette.textMuted}
            style={styles.input}
          />

          <AppButton
            label="Create & Enter Marks"
            loading={createAssessment.isPending}
            onPress={() => void handleCreate()}
          />
        </SurfaceCard>
      </ScrollView>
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
  container: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxxl
  },
  card: {
    gap: Spacing.md
  },
  label: {
    ...Typography.caption,
    color: Palette.textSecondary,
    fontWeight: '600'
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm
  },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceMuted,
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
  rowFields: {
    flexDirection: 'row',
    gap: Spacing.sm
  },
  half: {
    flex: 1,
    gap: 6
  }
});
