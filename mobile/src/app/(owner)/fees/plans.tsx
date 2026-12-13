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
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useBranches, useFeePlans, useOwnerMutations } from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { FeeMode } from '@/types/api';
import { formatInrFromPaise, rupeesInputToPaise } from '@/utils/format';

export default function FeePlansScreen() {
  const { data: branches } = useBranches('ACTIVE');
  const { data: plans, isLoading, isError, error, refetch } = useFeePlans();
  const { createFeePlan } = useOwnerMutations();

  const [name, setName] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [branchId, setBranchId] = useState<string | null>(null);
  const [defaultMode, setDefaultMode] = useState<FeeMode>('INSTALLMENT');

  const handleCreate = async () => {
    const amountPaise = rupeesInputToPaise(amountRupees);
    if (!name.trim() || !amountPaise || amountPaise <= 0) {
      Alert.alert('Invalid Input', 'Enter a valid plan name and INR amount.');
      return;
    }

    try {
      await createFeePlan.mutateAsync({
        name: name.trim(),
        amountPaise,
        branchId,
        defaultMode
      });
      setName('');
      setAmountRupees('');
    } catch (err) {
      Alert.alert('Create Plan Failed', getErrorMessage(err));
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <SurfaceCard style={styles.card}>
          <Text style={styles.sectionTitle}>Create Standard Course Fee Plan</Text>
          <FormField
            label="Plan Name"
            required
            value={name}
            onChangeText={setName}
            placeholder="Class 10 Science Annual"
          />
          <FormField
            label="Amount (INR ₹)"
            required
            value={amountRupees}
            onChangeText={setAmountRupees}
            keyboardType="decimal-pad"
            placeholder="15000"
          />

          <Text style={styles.label}>Branch Scope</Text>
          <View style={styles.chipWrap}>
            <TouchableOpacity
              onPress={() => setBranchId(null)}
              style={[styles.chip, branchId === null && styles.chipActive]}
            >
              <Text style={[styles.chipText, branchId === null && styles.chipTextActive]}>
                All Branches
              </Text>
            </TouchableOpacity>
            {(branches ?? []).map((b) => (
              <TouchableOpacity
                key={b.id}
                onPress={() => setBranchId(b.id)}
                style={[styles.chip, branchId === b.id && styles.chipActive]}
              >
                <Text style={[styles.chipText, branchId === b.id && styles.chipTextActive]}>
                  {b.name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Default Payment Mode</Text>
          <View style={styles.chipWrap}>
            {(['FULL', 'INSTALLMENT'] as const).map((m) => (
              <TouchableOpacity
                key={m}
                onPress={() => setDefaultMode(m)}
                style={[styles.chip, defaultMode === m && styles.chipActive]}
              >
                <Text style={[styles.chipText, defaultMode === m && styles.chipTextActive]}>
                  {m}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <AppButton
            label="Save Fee Plan"
            onPress={() => void handleCreate()}
            loading={createFeePlan.isPending}
          />
        </SurfaceCard>

        {isLoading ? (
          <LoadingSkeleton count={3} />
        ) : isError ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        ) : (plans ?? []).length === 0 ? (
          <EmptyState
            title="No fee plans yet"
            message="Create standard fee structures for courses or batches above."
          />
        ) : (
          (plans ?? []).map((plan) => (
            <SurfaceCard key={plan.id} style={styles.planCard}>
              <View style={styles.planTop}>
                <View style={styles.flex}>
                  <Text style={styles.planName}>{plan.name}</Text>
                  <Text style={styles.planMeta}>
                    {plan.branchName ?? 'All Branches'} • {plan.defaultMode}
                  </Text>
                </View>
                <StatusBadge label={formatInrFromPaise(plan.amountPaise, plan.currency)} tone="info" />
              </View>
            </SurfaceCard>
          ))
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Palette.background },
  container: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxxl },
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
  planCard: { gap: 4 },
  planTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  planName: { ...Typography.bodyStrong, color: Palette.textPrimary },
  planMeta: { ...Typography.caption, color: Palette.textSecondary }
});
