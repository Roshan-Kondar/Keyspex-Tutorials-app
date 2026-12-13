import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { AppButton } from '@/components/ui/AppButton';
import { FormField } from '@/components/ui/FormField';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useBranchDetail, useOwnerMutations } from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Spacing, Typography } from '@/theme/tokens';
import { formatInrFromPaise } from '@/utils/format';

export default function BranchDetailScreen() {
  const { branchId } = useLocalSearchParams<{ branchId: string }>();
  const { data: branch, isLoading, isError, error, refetch } = useBranchDetail(branchId ?? '');
  const { updateBranch } = useOwnerMutations();

  const [draft, setDraft] = useState<{
    name?: string;
    address?: string;
    city?: string;
    phone?: string;
  }>({});

  const name = draft.name ?? branch?.name ?? '';
  const address = draft.address ?? branch?.address ?? '';
  const city = draft.city ?? branch?.city ?? '';
  const phone = draft.phone ?? branch?.phone ?? '';

  const handleSave = async () => {
    if (!branchId) return;
    try {
      await updateBranch.mutateAsync({
        branchId,
        body: {
          name: name.trim(),
          address: address.trim(),
          city: city.trim() || undefined,
          phone: phone.trim() || undefined
        }
      });
      setDraft({});
      Alert.alert('Saved', 'Branch details updated.');
    } catch (err) {
      Alert.alert('Update Failed', getErrorMessage(err));
    }
  };

  if (isLoading) {
    return (
      <View style={styles.pad}>
        <LoadingSkeleton count={3} />
      </View>
    );
  }

  if (isError || !branch) {
    return (
      <View style={styles.pad}>
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <GlassCard variant="blue">
          <View style={styles.heroRow}>
            <View style={styles.heroTitleCol}>
              <Text style={styles.heroCode}>{branch.code}</Text>
              <Text style={styles.heroName}>{branch.name}</Text>
            </View>
            <StatusBadge
              label={branch.status}
              tone={branch.status === 'ACTIVE' ? 'success' : 'neutral'}
            />
          </View>
          <View style={styles.statsGrid}>
            <View style={styles.statsRow}>
              <View style={styles.statCell}>
                <Text style={styles.statLabel}>Students</Text>
                <Text style={styles.statVal}>{branch.stats?.activeStudents ?? 0}</Text>
              </View>
              <View style={styles.statCell}>
                <Text style={styles.statLabel}>Teachers</Text>
                <Text style={styles.statVal}>{branch.stats?.teachers ?? 0}</Text>
              </View>
            </View>
            <View style={styles.statsRow}>
              <View style={styles.statCell}>
                <Text style={styles.statLabel}>Classes</Text>
                <Text style={styles.statVal}>{branch.stats?.classes ?? 0}</Text>
              </View>
              <View style={styles.statCell}>
                <Text style={styles.statLabel}>Outstanding</Text>
                <Text style={styles.statVal}>
                  {formatInrFromPaise(branch.stats?.outstandingPaise ?? 0)}
                </Text>
              </View>
            </View>
          </View>
        </GlassCard>

        <SurfaceCard style={styles.formCard}>
          <Text style={styles.sectionTitle}>Edit Branch Information</Text>
          <FormField
            label="Branch Name"
            required
            value={name}
            onChangeText={(val) => setDraft((d) => ({ ...d, name: val }))}
          />
          <FormField
            label="Address"
            required
            value={address}
            onChangeText={(val) => setDraft((d) => ({ ...d, address: val }))}
          />
          <FormField
            label="City"
            value={city}
            onChangeText={(val) => setDraft((d) => ({ ...d, city: val }))}
          />
          <FormField
            label="Phone"
            value={phone}
            onChangeText={(val) => setDraft((d) => ({ ...d, phone: val }))}
            keyboardType="phone-pad"
          />
          <AppButton
            label="Save Changes"
            onPress={() => void handleSave()}
            loading={updateBranch.isPending}
          />
        </SurfaceCard>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Palette.background },
  pad: { flex: 1, backgroundColor: Palette.background, padding: Spacing.lg },
  container: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxxl },
  heroRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.sm },
  heroTitleCol: { flex: 1, minWidth: 0 },
  heroCode: { ...Typography.micro, color: 'rgba(255,255,255,0.8)' },
  heroName: { ...Typography.title, color: Palette.white, marginTop: 2 },
  statsGrid: {
    gap: Spacing.md,
    marginTop: Spacing.lg,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)'
  },
  statsRow: { flexDirection: 'row', gap: Spacing.md },
  statCell: { flex: 1, minWidth: 0 },
  statLabel: { ...Typography.caption, color: 'rgba(255,255,255,0.8)' },
  statVal: { ...Typography.section, color: Palette.white, marginTop: 2 },
  formCard: { gap: Spacing.md },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary }
});
