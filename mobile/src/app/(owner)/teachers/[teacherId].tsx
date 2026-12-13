import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AppButton } from '@/components/ui/AppButton';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import {
  useBranches,
  useClasses,
  useOwnerMutations,
  useSubjects,
  useTeacherDetail
} from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { ownerApi } from '@/services/ownerApi';
import { queryClient } from '@/lib/queryClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';

export default function TeacherDetailScreen() {
  const { teacherId } = useLocalSearchParams<{ teacherId: string }>();
  const { data: teacher, isLoading, isError, error, refetch } = useTeacherDetail(teacherId ?? '');
  const { data: branches } = useBranches('ACTIVE');
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const branchId = selectedBranchId ?? branches?.[0]?.id ?? '';
  const { data: classes } = useClasses(branchId || 'ALL');
  const { data: subjects } = useSubjects();
  const [classBatchId, setClassBatchId] = useState('');
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const { assignTeacher } = useOwnerMutations();

  const toggleSubject = (id: string) => {
    setSelectedSubjectIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleAssign = async () => {
    if (!teacherId || !branchId || !classBatchId || selectedSubjectIds.length === 0) {
      Alert.alert(
        'Missing Selection',
        'Select a branch, class/batch, and at least one subject.'
      );
      return;
    }

    try {
      await assignTeacher.mutateAsync({
        teacherId,
        assignments: selectedSubjectIds.map((subjectId) => ({
          branchId,
          classBatchId,
          subjectId
        }))
      });
      setSelectedSubjectIds([]);
      Alert.alert('Assigned', 'Subject assignments updated.');
    } catch (err) {
      Alert.alert('Assignment Failed', getErrorMessage(err));
    }
  };

  const toggleStatus = async () => {
    if (!teacher) return;
    const next = teacher.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await ownerApi.updateTeacherStatus(teacher.id, next);
      await queryClient.invalidateQueries({ queryKey: ['teachers'] });
    } catch (err) {
      Alert.alert('Status Update Failed', getErrorMessage(err));
    }
  };

  if (isLoading) {
    return (
      <View style={styles.pad}>
        <LoadingSkeleton count={3} />
      </View>
    );
  }

  if (isError || !teacher) {
    return (
      <View style={styles.pad}>
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <SurfaceCard style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.flex}>
            <Text style={styles.name}>{teacher.name}</Text>
            <Text style={styles.meta}>{teacher.email}</Text>
            {teacher.qualification ? (
              <Text style={styles.meta}>{teacher.qualification}</Text>
            ) : null}
          </View>
          <StatusBadge
            label={teacher.status}
            tone={teacher.status === 'ACTIVE' ? 'success' : 'neutral'}
          />
        </View>
        <AppButton
          label={teacher.status === 'ACTIVE' ? 'Deactivate Teacher' : 'Reactivate Teacher'}
          variant={teacher.status === 'ACTIVE' ? 'danger' : 'secondary'}
          onPress={() => void toggleStatus()}
        />
      </SurfaceCard>

      <SurfaceCard style={styles.card}>
        <Text style={styles.sectionTitle}>Current Assignments</Text>
        {teacher.assignments.length === 0 ? (
          <Text style={styles.meta}>No subject assignments yet.</Text>
        ) : (
          teacher.assignments.map((a) => (
            <View key={a.id} style={styles.assignRow}>
              <Text style={styles.assignTitle}>
                {a.subjectName} ({a.subjectCode})
              </Text>
              <Text style={styles.meta}>
                {a.branchName} • {a.classBatchName}
              </Text>
            </View>
          ))
        )}
      </SurfaceCard>

      <SurfaceCard style={styles.card}>
        <Text style={styles.sectionTitle}>Add Multi-Subject Assignments</Text>
        <Text style={styles.label}>1. Branch</Text>
        <View style={styles.chipWrap}>
          {(branches ?? []).map((b) => (
            <TouchableOpacity
              key={b.id}
              onPress={() => {
                setSelectedBranchId(b.id);
                setClassBatchId('');
              }}
              style={[styles.chip, branchId === b.id && styles.chipActive]}
            >
              <Text style={[styles.chipText, branchId === b.id && styles.chipTextActive]}>
                {b.name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>2. Class / Batch</Text>
        <View style={styles.chipWrap}>
          {(classes ?? [])
            .filter((c) => c.branchId === branchId)
            .map((c) => (
              <TouchableOpacity
                key={c.id}
                onPress={() => setClassBatchId(c.id)}
                style={[styles.chip, classBatchId === c.id && styles.chipActive]}
              >
                <Text style={[styles.chipText, classBatchId === c.id && styles.chipTextActive]}>
                  {c.name}
                </Text>
              </TouchableOpacity>
            ))}
        </View>

        <Text style={styles.label}>3. Subjects (Multi-select)</Text>
        <View style={styles.chipWrap}>
          {(subjects ?? []).map((s) => {
            const active = selectedSubjectIds.includes(s.id);
            return (
              <TouchableOpacity
                key={s.id}
                onPress={() => toggleSubject(s.id)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {s.name} ({s.code})
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <AppButton
          label="Assign Selected Subjects"
          onPress={() => void handleAssign()}
          loading={assignTeacher.isPending}
        />
      </SurfaceCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { flex: 1, backgroundColor: Palette.background, padding: Spacing.lg },
  container: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxxl, backgroundColor: Palette.background },
  card: { gap: Spacing.md },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.sm },
  name: { ...Typography.title, color: Palette.textPrimary },
  meta: { ...Typography.caption, color: Palette.textSecondary },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  assignRow: { paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Palette.border },
  assignTitle: { ...Typography.bodyStrong, color: Palette.textPrimary },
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
  chipTextActive: { color: Palette.white }
});
