import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { AppButton } from '@/components/ui/AppButton';
import { FormField } from '@/components/ui/FormField';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { StatusBadge } from '@/components/ui/StatusBadge';
import {
  useBranches,
  useClasses,
  useOwnerMutations,
  useSubjects
} from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';

export default function ClassesAndSubjectsScreen() {
  const { data: branches } = useBranches('ACTIVE');
  const { data: subjects } = useSubjects();
  const { data: classes } = useClasses();
  const { createSubject, createClassBatch } = useOwnerMutations();

  const [subjectName, setSubjectName] = useState('');
  const [subjectCode, setSubjectCode] = useState('');

  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const branchId = selectedBranchId ?? branches?.[0]?.id ?? '';
  const [batchName, setBatchName] = useState('');
  const [batchCode, setBatchCode] = useState('');
  const [academicYear, setAcademicYear] = useState('2026-27');

  const handleAddSubject = async () => {
    if (!subjectName.trim() || !subjectCode.trim()) {
      Alert.alert('Required', 'Subject name and code are required.');
      return;
    }
    try {
      await createSubject.mutateAsync({ name: subjectName.trim(), code: subjectCode.trim() });
      setSubjectName('');
      setSubjectCode('');
    } catch (err) {
      Alert.alert('Error', getErrorMessage(err));
    }
  };

  const handleAddBatch = async () => {
    if (!branchId || !batchName.trim() || !batchCode.trim()) {
      Alert.alert('Required', 'Branch, class/batch name, and code are required.');
      return;
    }
    try {
      await createClassBatch.mutateAsync({
        branchId,
        name: batchName.trim(),
        code: batchCode.trim(),
        academicYear: academicYear.trim() || undefined
      });
      setBatchName('');
      setBatchCode('');
    } catch (err) {
      Alert.alert('Error', getErrorMessage(err));
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <SurfaceCard style={styles.card}>
          <Text style={styles.sectionTitle}>Add Subject</Text>
          <FormField
            label="Subject Name"
            required
            value={subjectName}
            onChangeText={setSubjectName}
            placeholder="Mathematics"
          />
          <FormField
            label="Subject Code"
            required
            value={subjectCode}
            onChangeText={setSubjectCode}
            autoCapitalize="characters"
            placeholder="MATH10"
          />
          <AppButton
            label="Create Subject"
            onPress={() => void handleAddSubject()}
            loading={createSubject.isPending}
          />
          <View style={styles.badgeWrap}>
            {(subjects ?? []).map((s) => (
              <StatusBadge key={s.id} label={`${s.name} (${s.code})`} tone="info" />
            ))}
          </View>
        </SurfaceCard>

        <SurfaceCard style={styles.card}>
          <Text style={styles.sectionTitle}>Add Class / Batch</Text>
          <Text style={styles.label}>Branch *</Text>
          <View style={styles.chipWrap}>
            {(branches ?? []).map((b) => (
              <TouchableOpacity
                key={b.id}
                onPress={() => setSelectedBranchId(b.id)}
                style={[styles.chip, branchId === b.id && styles.chipActive]}
              >
                <Text style={[styles.chipText, branchId === b.id && styles.chipTextActive]}>
                  {b.name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <FormField
            label="Class / Batch Name"
            required
            value={batchName}
            onChangeText={setBatchName}
            placeholder="Class 10 Morning"
          />
          <FormField
            label="Batch Code"
            required
            value={batchCode}
            onChangeText={setBatchCode}
            autoCapitalize="characters"
            placeholder="10M"
          />
          <FormField
            label="Academic Year"
            value={academicYear}
            onChangeText={setAcademicYear}
            placeholder="2026-27"
          />
          <AppButton
            label="Create Class / Batch"
            variant="orange"
            onPress={() => void handleAddBatch()}
            loading={createClassBatch.isPending}
          />
        </SurfaceCard>

        <SurfaceCard style={styles.card}>
          <Text style={styles.sectionTitle}>Existing Classes & Batches</Text>
          {(classes ?? []).length === 0 ? (
            <Text style={styles.meta}>No classes/batches created yet.</Text>
          ) : (
            (classes ?? []).map((c) => (
              <View key={c.id} style={styles.batchRow}>
                <View style={styles.flex}>
                  <Text style={styles.batchName}>
                    {c.name} ({c.code})
                  </Text>
                  <Text style={styles.meta}>
                    {c.branchName ?? 'Branch'}
                    {c.academicYear ? ` • ${c.academicYear}` : ''}
                  </Text>
                </View>
                <StatusBadge label={`${c.studentCount ?? 0} students`} tone="info" />
              </View>
            ))
          )}
        </SurfaceCard>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Palette.background },
  container: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxxl },
  card: { gap: Spacing.md },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  label: { ...Typography.caption, color: Palette.textPrimary, fontWeight: '600' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.border
  },
  chipActive: { backgroundColor: Palette.primaryBlue, borderColor: Palette.deepBlue },
  chipText: { ...Typography.caption, color: Palette.textPrimary, fontWeight: '600' },
  chipTextActive: { color: Palette.white },
  badgeWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  batchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
    gap: Spacing.sm
  },
  batchName: { ...Typography.bodyStrong, color: Palette.textPrimary },
  meta: { ...Typography.caption, color: Palette.textSecondary }
});
