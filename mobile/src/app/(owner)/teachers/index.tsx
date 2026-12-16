import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { FileSpreadsheet, GraduationCap, Plus } from 'lucide-react-native';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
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
import { z } from 'zod';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { AppButton } from '@/components/ui/AppButton';
import { FormField } from '@/components/ui/FormField';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useBranches, useOwnerMutations, useTeachers } from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';

const teacherSchema = z.object({
  name: z.string().trim().min(2, 'Teacher name is required'),
  email: z.email('Valid email is required'),
  phone: z.string().trim().optional(),
  qualification: z.string().trim().optional()
});

type TeacherForm = z.infer<typeof teacherSchema>;

export default function TeachersScreen() {
  const router = useRouter();
  const [showCreate, setShowCreate] = useState(false);
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const { data: branches } = useBranches('ACTIVE');
  const { data: teachers, isLoading, isError, error, refetch } = useTeachers();
  const { createTeacher } = useOwnerMutations();

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors }
  } = useForm<TeacherForm>({
    resolver: zodResolver(teacherSchema),
    defaultValues: { name: '', email: '', phone: '', qualification: '' }
  });

  const toggleBranch = (id: string) => {
    setSelectedBranchIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const onCreate = async (values: TeacherForm) => {
    if (selectedBranchIds.length === 0) {
      Alert.alert('Branch Required', 'Select at least one permitted branch for the teacher.');
      return;
    }
    try {
      const res = await createTeacher.mutateAsync({
        name: values.name,
        email: values.email,
        phone: values.phone?.trim() || undefined,
        qualification: values.qualification?.trim() || undefined,
        branchIds: selectedBranchIds
      });
      reset();
      setSelectedBranchIds([]);
      setShowCreate(false);
      Alert.alert(
        'Teacher Account Provisioned',
        `${res.temporaryCredentialNotice.loginId ? `Teacher ID: ${res.temporaryCredentialNotice.loginId}\n` : ''}Email: ${res.temporaryCredentialNotice.email}\nTemporary Password: ${res.temporaryCredentialNotice.temporaryPassword}\n\n${res.temporaryCredentialNotice.deliveryTodo}`
      );
    } catch (err) {
      Alert.alert('Provisioning Failed', getErrorMessage(err));
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.topRow}>
          <Text style={styles.subtitle}>Teachers & subject assignments</Text>
          <View style={styles.topBtns}>
            <AppButton
              label="Import"
              icon={<FileSpreadsheet size={15} color={Palette.primaryBlue} />}
              variant="secondary"
              onPress={() => router.push('/(owner)/students/import?type=TEACHER')}
              style={styles.topBtn}
            />
            <AppButton
              label={showCreate ? 'Close' : 'Add Teacher'}
              icon={showCreate ? undefined : <Plus size={15} color={Palette.white} />}
              variant={showCreate ? 'secondary' : 'primary'}
              onPress={() => setShowCreate((p) => !p)}
              style={styles.topBtn}
            />
          </View>
        </View>

        {showCreate ? (
          <SurfaceCard style={styles.formCard}>
            <Text style={styles.formTitle}>Provision Teacher Account</Text>
            <Controller
              control={control}
              name="name"
              render={({ field: { value, onChange } }) => (
                <FormField
                  label="Full Name"
                  required
                  value={value}
                  onChangeText={onChange}
                  placeholder="Teacher full name"
                  error={errors.name?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="email"
              render={({ field: { value, onChange } }) => (
                <FormField
                  label="Login Email"
                  required
                  value={value}
                  onChangeText={onChange}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  placeholder="teacher@institute.com"
                  error={errors.email?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="phone"
              render={({ field: { value, onChange } }) => (
                <FormField
                  label="Phone"
                  value={value}
                  onChangeText={onChange}
                  keyboardType="phone-pad"
                  placeholder="+91 XXXXX XXXXX"
                />
              )}
            />
            <Controller
              control={control}
              name="qualification"
              render={({ field: { value, onChange } }) => (
                <FormField
                  label="Qualification"
                  value={value}
                  onChangeText={onChange}
                  placeholder="M.Sc. Physics"
                />
              )}
            />
            <Text style={styles.label}>Permitted Branches *</Text>
            <View style={styles.chipWrap}>
              {(branches ?? []).map((b) => {
                const active = selectedBranchIds.includes(b.id);
                return (
                  <TouchableOpacity
                    key={b.id}
                    onPress={() => toggleBranch(b.id)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{b.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <AppButton
              label="Create Teacher & Generate Credential"
              onPress={handleSubmit(onCreate)}
              loading={createTeacher.isPending}
            />
          </SurfaceCard>
        ) : null}

        {isLoading ? (
          <LoadingSkeleton count={3} />
        ) : isError ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        ) : (teachers ?? []).length === 0 ? (
          <EmptyState
            title="No teachers provisioned"
            message="Create a teacher account and assign one or more subjects and classes."
            actionLabel="Add Teacher"
            onAction={() => setShowCreate(true)}
          />
        ) : (
          (teachers ?? []).map((t) => (
            <AnimatedPressable
              key={t.id}
              onPress={() => router.push(`/(owner)/teachers/${t.id}`)}
            >
              <SurfaceCard style={styles.teacherCard}>
                <View style={styles.cardTop}>
                  <View style={styles.iconBox}>
                    <GraduationCap size={18} color={Palette.primaryBlue} />
                  </View>
                  <View style={styles.infoCol}>
                    <Text style={styles.teacherName}>{t.name}</Text>
                    <Text style={styles.teacherMeta}>{t.email}</Text>
                  </View>
                  <StatusBadge
                    label={t.status}
                    tone={t.status === 'ACTIVE' ? 'success' : 'neutral'}
                  />
                </View>

                <Text style={styles.assignSummary}>
                  {t.assignments.length === 0
                    ? 'No subject/class assignments yet'
                    : t.assignments
                        .map((a) => `${a.subjectName ?? 'Subject'} (${a.classBatchName ?? 'Batch'})`)
                        .join(' • ')}
                </Text>
              </SurfaceCard>
            </AnimatedPressable>
          ))
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Palette.background },
  container: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxxl },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  topBtns: { flexDirection: 'row', gap: Spacing.xs },
  subtitle: { ...Typography.body, color: Palette.textSecondary, flex: 1 },
  topBtn: { minHeight: 38, paddingHorizontal: Spacing.md },
  formCard: { gap: Spacing.md },
  formTitle: { ...Typography.section, color: Palette.textPrimary },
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
  teacherCard: { gap: Spacing.sm },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: Palette.softBlue,
    alignItems: 'center',
    justifyContent: 'center'
  },
  infoCol: { flex: 1, minWidth: 0, gap: 2 },
  teacherName: { ...Typography.section, color: Palette.textPrimary },
  teacherMeta: { ...Typography.caption, color: Palette.textSecondary },
  assignSummary: { ...Typography.caption, color: Palette.textSecondary }
});
