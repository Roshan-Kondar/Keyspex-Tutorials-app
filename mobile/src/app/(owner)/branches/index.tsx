import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { Building2, Plus } from 'lucide-react-native';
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
import { useBranches, useOwnerMutations } from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Spacing, Typography } from '@/theme/tokens';

const branchSchema = z.object({
  name: z.string().trim().min(2, 'Branch name is required'),
  code: z
    .string()
    .trim()
    .min(2, 'Code must be at least 2 characters')
    .regex(/^[A-Za-z0-9_-]+$/, 'Alphanumeric, - or _ only'),
  address: z.string().trim().min(3, 'Address is required'),
  city: z.string().trim().optional(),
  phone: z.string().trim().optional()
});

type BranchForm = z.infer<typeof branchSchema>;

export default function BranchesScreen() {
  const router = useRouter();
  const [showCreate, setShowCreate] = useState(false);
  const { data: branches, isLoading, isError, error, refetch } = useBranches('ALL');
  const { createBranch, updateBranch } = useOwnerMutations();

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors }
  } = useForm<BranchForm>({
    resolver: zodResolver(branchSchema),
    defaultValues: { name: '', code: '', address: '', city: '', phone: '' }
  });

  const onCreate = async (values: BranchForm) => {
    try {
      await createBranch.mutateAsync(values);
      reset();
      setShowCreate(false);
    } catch (err) {
      Alert.alert('Create Branch Failed', getErrorMessage(err));
    }
  };

  const toggleArchive = (branchId: string, name: string, currentStatus: 'ACTIVE' | 'ARCHIVED') => {
    const nextStatus = currentStatus === 'ACTIVE' ? 'ARCHIVED' : 'ACTIVE';
    const verb = nextStatus === 'ARCHIVED' ? 'Archive' : 'Reactivate';
    Alert.alert(
      `${verb} Branch?`,
      nextStatus === 'ARCHIVED'
        ? `Archiving "${name}" preserves all historical student and payment records while blocking new enrollments.`
        : `Reactivate "${name}" for active operations?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: verb,
          style: nextStatus === 'ARCHIVED' ? 'destructive' : 'default',
          onPress: () => {
            void updateBranch.mutateAsync({ branchId, body: { status: nextStatus } }).catch((err) => {
              Alert.alert('Update Failed', getErrorMessage(err));
            });
          }
        }
      ]
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.topRow}>
          <Text style={styles.subtitle}>Manage institute locations and status</Text>
          <AppButton
            label={showCreate ? 'Close' : 'New Branch'}
            variant={showCreate ? 'secondary' : 'primary'}
            icon={showCreate ? undefined : <Plus size={15} color={Palette.white} />}
            onPress={() => setShowCreate((prev) => !prev)}
            style={styles.topBtn}
          />
        </View>

        {showCreate ? (
          <SurfaceCard style={styles.formCard}>
            <Text style={styles.formTitle}>Create New Branch</Text>
            <Controller
              control={control}
              name="name"
              render={({ field: { value, onChange } }) => (
                <FormField
                  label="Branch Name"
                  required
                  value={value}
                  onChangeText={onChange}
                  placeholder="Kothrud Center"
                  error={errors.name?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="code"
              render={({ field: { value, onChange } }) => (
                <FormField
                  label="Branch Code"
                  required
                  value={value}
                  onChangeText={onChange}
                  autoCapitalize="characters"
                  placeholder="KOT1"
                  error={errors.code?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="address"
              render={({ field: { value, onChange } }) => (
                <FormField
                  label="Address"
                  required
                  value={value}
                  onChangeText={onChange}
                  placeholder="Paud Road, Pune"
                  error={errors.address?.message}
                />
              )}
            />
            <Controller
              control={control}
              name="city"
              render={({ field: { value, onChange } }) => (
                <FormField label="City" value={value} onChangeText={onChange} placeholder="Pune" />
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
                  placeholder="+91 98000 00000"
                />
              )}
            />
            <AppButton
              label="Save Branch"
              onPress={handleSubmit(onCreate)}
              loading={createBranch.isPending}
            />
          </SurfaceCard>
        ) : null}

        {isLoading ? (
          <LoadingSkeleton count={3} />
        ) : isError ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        ) : (branches ?? []).length === 0 ? (
          <EmptyState
            title="No branches yet"
            message="Create your institute's first branch to enroll students and track fees."
            actionLabel="Create Branch"
            onAction={() => setShowCreate(true)}
          />
        ) : (
          (branches ?? []).map((branch) => (
            <AnimatedPressable
              key={branch.id}
              onPress={() => router.push(`/(owner)/branches/${branch.id}`)}
            >
              <SurfaceCard style={styles.branchCard}>
                <View style={styles.cardHeader}>
                  <View style={styles.iconWrap}>
                    <Building2 size={18} color={Palette.primaryBlue} />
                  </View>
                  <View style={styles.infoCol}>
                    <Text style={styles.branchName}>
                      {branch.name} ({branch.code})
                    </Text>
                    <Text style={styles.branchAddress}>
                      {branch.address}
                      {branch.city ? `, ${branch.city}` : ''}
                    </Text>
                  </View>
                  <StatusBadge
                    label={branch.status}
                    tone={branch.status === 'ACTIVE' ? 'success' : 'neutral'}
                  />
                </View>

                <View style={styles.cardActions}>
                  <TouchableOpacity onPress={() => router.push(`/(owner)/branches/${branch.id}`)}>
                    <Text style={styles.linkBlue}>Edit / Stats</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => toggleArchive(branch.id, branch.name, branch.status)}
                  >
                    <Text
                      style={
                        branch.status === 'ACTIVE' ? styles.linkOrange : styles.linkBlue
                      }
                    >
                      {branch.status === 'ACTIVE' ? 'Archive Branch' : 'Reactivate'}
                    </Text>
                  </TouchableOpacity>
                </View>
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
  subtitle: { ...Typography.body, color: Palette.textSecondary, flex: 1 },
  topBtn: { minHeight: 38, paddingHorizontal: Spacing.md },
  formCard: { gap: Spacing.md },
  formTitle: { ...Typography.section, color: Palette.textPrimary },
  branchCard: { gap: Spacing.md },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: Palette.softBlue,
    alignItems: 'center',
    justifyContent: 'center'
  },
  infoCol: { flex: 1, minWidth: 0, gap: 2 },
  branchName: { ...Typography.section, color: Palette.textPrimary },
  branchAddress: { ...Typography.caption, color: Palette.textSecondary },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: Spacing.lg,
    borderTopWidth: 1,
    borderTopColor: Palette.border,
    paddingTop: Spacing.sm
  },
  linkBlue: { ...Typography.caption, color: Palette.primaryBlue, fontWeight: '700' },
  linkOrange: { ...Typography.caption, color: Palette.deepOrange, fontWeight: '700' }
});
