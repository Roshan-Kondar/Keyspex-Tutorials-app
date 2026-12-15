import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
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
import { AppButton } from '@/components/ui/AppButton';
import { FormField } from '@/components/ui/FormField';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { useBranches, useClasses, useOwnerMutations } from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { useAuthStore } from '@/store/authStore';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';

const studentSchema = z.object({
  fullName: z.string().trim().min(2, 'Student full name is required'),
  studentCode: z.string().trim().optional(),
  phone: z.string().trim().min(7, 'Valid phone number required'),
  email: z
    .string()
    .trim()
    .refine((val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), 'Invalid email')
    .optional(),
  guardianName: z.string().trim().min(2, 'Parent / guardian name is required'),
  guardianPhone: z.string().trim().min(7, 'Guardian phone number required'),
  guardianRelation: z.string().trim().optional(),
  notes: z.string().trim().optional()
});

type StudentFormValues = z.infer<typeof studentSchema>;

export default function AddStudentScreen() {
  const router = useRouter();
  const selectedGlobalBranch = useAuthStore((s) => s.selectedBranchId);
  const { data: branches } = useBranches('ACTIVE');
  const [branchIdOverride, setBranchIdOverride] = useState<string | null>(null);
  const branchId =
    branchIdOverride ??
    (selectedGlobalBranch !== 'ALL' ? selectedGlobalBranch : branches?.[0]?.id ?? '');
  const [classBatchId, setClassBatchId] = useState<string | null>(null);
  const { data: classes } = useClasses(branchId || 'ALL');
  const { createStudent } = useOwnerMutations();

  const {
    control,
    handleSubmit,
    formState: { errors }
  } = useForm<StudentFormValues>({
    resolver: zodResolver(studentSchema),
    defaultValues: {
      fullName: '',
      studentCode: '',
      phone: '',
      email: '',
      guardianName: '',
      guardianPhone: '',
      guardianRelation: '',
      notes: ''
    }
  });

  const onSubmit = async (values: StudentFormValues) => {
    if (!branchId) {
      Alert.alert('Branch Required', 'Create or select an active branch first.');
      return;
    }
    try {
      const created = await createStudent.mutateAsync({
        branchId,
        classBatchId,
        studentCode: values.studentCode?.trim() || undefined,
        fullName: values.fullName,
        phone: values.phone,
        email: values.email?.trim() || undefined,
        guardianName: values.guardianName,
        guardianPhone: values.guardianPhone,
        guardianRelation: values.guardianRelation?.trim() || undefined,
        notes: values.notes?.trim() || undefined
      });
      Alert.alert('Student Added', `${created.fullName} (${created.studentCode}) has been enrolled.`);
      router.replace(`/(owner)/students/${created.id}`);
    } catch (err) {
      Alert.alert('Could Not Add Student', getErrorMessage(err));
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <SurfaceCard style={styles.card}>
          <Text style={styles.sectionTitle}>Branch & Batch Assignment</Text>
          <Text style={styles.fieldLabel}>Select Active Branch *</Text>
          <View style={styles.chipWrap}>
            {(branches ?? []).map((b) => {
              const active = branchId === b.id;
              return (
                <TouchableOpacity
                  key={b.id}
                  onPress={() => {
                    setBranchIdOverride(b.id);
                    setClassBatchId(null);
                  }}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{b.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Class / Batch (Optional)</Text>
          <View style={styles.chipWrap}>
            <TouchableOpacity
              onPress={() => setClassBatchId(null)}
              style={[styles.chip, classBatchId === null && styles.chipActive]}
            >
              <Text style={[styles.chipText, classBatchId === null && styles.chipTextActive]}>
                Unassigned
              </Text>
            </TouchableOpacity>
            {(classes ?? [])
              .filter((c) => c.branchId === branchId)
              .map((c) => {
                const active = classBatchId === c.id;
                return (
                  <TouchableOpacity
                    key={c.id}
                    onPress={() => setClassBatchId(c.id)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {c.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
          </View>
        </SurfaceCard>

        <SurfaceCard style={styles.card}>
          <Text style={styles.sectionTitle}>Student Details</Text>
          <Controller
            control={control}
            name="fullName"
            render={({ field: { value, onChange } }) => (
              <FormField
                label="Full Name"
                required
                value={value}
                onChangeText={onChange}
                placeholder="Student full name"
                error={errors.fullName?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="studentCode"
            render={({ field: { value, onChange } }) => (
              <FormField
                label="Institute Student Code (Optional)"
                value={value}
                onChangeText={onChange}
                autoCapitalize="characters"
                placeholder="Leave blank to auto-generate"
                helperText="Unique within your institute"
                error={errors.studentCode?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="phone"
            render={({ field: { value, onChange } }) => (
              <FormField
                label="Student Phone"
                required
                value={value}
                onChangeText={onChange}
                keyboardType="phone-pad"
                placeholder="+91 XXXXX XXXXX"
                error={errors.phone?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="email"
            render={({ field: { value, onChange } }) => (
              <FormField
                label="Email (Optional)"
                value={value}
                onChangeText={onChange}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="student@institute.com"
                error={errors.email?.message}
              />
            )}
          />
        </SurfaceCard>

        <SurfaceCard style={styles.card}>
          <Text style={styles.sectionTitle}>Parent / Guardian Details</Text>
          <Controller
            control={control}
            name="guardianName"
            render={({ field: { value, onChange } }) => (
              <FormField
                label="Guardian Name"
                required
                value={value}
                onChangeText={onChange}
                placeholder="Guardian full name"
                error={errors.guardianName?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="guardianPhone"
            render={({ field: { value, onChange } }) => (
              <FormField
                label="Guardian Phone"
                required
                value={value}
                onChangeText={onChange}
                keyboardType="phone-pad"
                placeholder="+91 XXXXX XXXXX"
                error={errors.guardianPhone?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="guardianRelation"
            render={({ field: { value, onChange } }) => (
              <FormField
                label="Relationship (Optional)"
                value={value}
                onChangeText={onChange}
                placeholder="Father / Mother / Guardian"
              />
            )}
          />
          <Controller
            control={control}
            name="notes"
            render={({ field: { value, onChange } }) => (
              <FormField
                label="Notes (Optional)"
                value={value}
                onChangeText={onChange}
                multiline
                placeholder="Academic notes or admission remarks"
              />
            )}
          />
        </SurfaceCard>

        <AppButton
          label="Enroll Student"
          onPress={handleSubmit(onSubmit)}
          loading={createStudent.isPending}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Palette.background },
  container: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxxl },
  card: { gap: Spacing.md },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  fieldLabel: { ...Typography.caption, color: Palette.textPrimary, fontWeight: '600' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.border
  },
  chipActive: { backgroundColor: Palette.primaryBlue, borderColor: Palette.deepBlue },
  chipText: { ...Typography.caption, color: Palette.textPrimary, fontWeight: '600' },
  chipTextActive: { color: Palette.white }
});
