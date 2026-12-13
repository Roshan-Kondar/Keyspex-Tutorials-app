import { Building2, Calendar } from 'lucide-react-native';
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useBranches } from '@/hooks/useOwnerData';
import { type DateRangePreset, useAuthStore } from '@/store/authStore';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';

const PRESETS: { id: DateRangePreset; label: string }[] = [
  { id: '7D', label: '7 Days' },
  { id: '30D', label: '30 Days' },
  { id: '90D', label: '90 Days' },
  { id: 'THIS_MONTH', label: 'This Month' }
];

export function BranchFilterBar({ showDatePresets = false }: { showDatePresets?: boolean }) {
  const { data: branches } = useBranches('ACTIVE');
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const setSelectedBranchId = useAuthStore((s) => s.setSelectedBranchId);
  const datePreset = useAuthStore((s) => s.datePreset);
  const setDatePreset = useAuthStore((s) => s.setDatePreset);

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <TouchableOpacity
          onPress={() => setSelectedBranchId('ALL')}
          accessibilityRole="button"
          accessibilityState={{ selected: selectedBranchId === 'ALL' }}
          style={[styles.chip, selectedBranchId === 'ALL' && styles.chipActive]}
        >
          <Building2
            size={14}
            color={selectedBranchId === 'ALL' ? Palette.white : Palette.primaryBlue}
          />
          <Text style={[styles.chipText, selectedBranchId === 'ALL' && styles.chipTextActive]}>
            All Branches
          </Text>
        </TouchableOpacity>

        {(branches ?? []).map((branch) => {
          const active = selectedBranchId === branch.id;
          return (
            <TouchableOpacity
              key={branch.id}
              onPress={() => setSelectedBranchId(branch.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {branch.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {showDatePresets ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          <View style={styles.dateIconWrap}>
            <Calendar size={14} color={Palette.textSecondary} />
          </View>
          {PRESETS.map((preset) => {
            const active = datePreset === preset.id;
            return (
              <TouchableOpacity
                key={preset.id}
                onPress={() => setDatePreset(preset.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.dateChip, active && styles.dateChipActive]}
              >
                <Text style={[styles.dateChipText, active && styles.dateChipTextActive]}>
                  {preset.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.sm
  },
  scrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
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
  dateIconWrap: {
    paddingRight: 2
  },
  dateChip: {
    minHeight: 32,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: 'transparent'
  },
  dateChipActive: {
    backgroundColor: Palette.softOrange,
    borderColor: Palette.orangeBorder
  },
  dateChipText: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  dateChipTextActive: {
    color: Palette.deepOrange,
    fontWeight: '700'
  }
});
