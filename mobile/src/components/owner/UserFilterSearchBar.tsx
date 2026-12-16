import { Eye, EyeOff, Filter, Search, X } from 'lucide-react-native';
import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type {
  ClassBatchItem,
  ManagedCredentialStatus,
  ManagedUserRole,
  ManagedUsersResponse
} from '@/types/api';

export interface UserFilterSearchBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  roleFilter: ManagedUserRole | 'ALL';
  onRoleChange: (role: ManagedUserRole | 'ALL') => void;
  statusFilter: ManagedCredentialStatus | 'ALL';
  onStatusChange: (status: ManagedCredentialStatus | 'ALL') => void;
  classBatchId: string;
  onClassBatchChange: (classBatchId: string) => void;
  batches: ClassBatchItem[];
  summary?: ManagedUsersResponse['summary'];
  showAllPasswords: boolean;
  onToggleShowAllPasswords: () => void;
  onClearFilters: () => void;
}

const ROLE_OPTIONS: { id: ManagedUserRole | 'ALL'; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'STUDENT', label: 'Students' },
  { id: 'TEACHER', label: 'Teachers' },
  { id: 'PARENT', label: 'Parents' }
];

const STATUS_OPTIONS: { id: ManagedCredentialStatus | 'ALL'; label: string }[] = [
  { id: 'ALL', label: 'All Status' },
  { id: 'ACTIVE', label: 'Active' },
  { id: 'TEMP_PASSWORD', label: 'Temp Password' },
  { id: 'NOT_SET', label: 'Not Set' },
  { id: 'INACTIVE', label: 'Inactive' }
];

export function UserFilterSearchBar({
  search,
  onSearchChange,
  roleFilter,
  onRoleChange,
  statusFilter,
  onStatusChange,
  classBatchId,
  onClassBatchChange,
  batches,
  summary,
  showAllPasswords,
  onToggleShowAllPasswords,
  onClearFilters
}: UserFilterSearchBarProps) {
  const hasActiveFilters =
    Boolean(search.trim()) ||
    roleFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    classBatchId !== 'ALL';

  return (
    <View style={styles.container}>
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Search size={16} color={Palette.textSecondary} />
          <TextInput
            value={search}
            onChangeText={onSearchChange}
            placeholder="Search name, login ID, email, phone, or child..."
            placeholderTextColor={Palette.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.searchInput}
          />
          {search.length > 0 ? (
            <TouchableOpacity
              onPress={() => onSearchChange('')}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={8}
            >
              <X size={16} color={Palette.textSecondary} />
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity
          onPress={onToggleShowAllPasswords}
          accessibilityRole="button"
          accessibilityLabel={showAllPasswords ? 'Hide all passwords' : 'Show all passwords'}
          style={[styles.revealBtn, showAllPasswords && styles.revealBtnActive]}
        >
          {showAllPasswords ? (
            <EyeOff size={15} color={Palette.white} />
          ) : (
            <Eye size={15} color={Palette.primaryBlue} />
          )}
          <Text style={[styles.revealBtnText, showAllPasswords && styles.revealBtnTextActive]}>
            {showAllPasswords ? 'Hide' : 'Reveal'}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        {ROLE_OPTIONS.map((opt) => {
          const active = roleFilter === opt.id;
          const count = summary?.byRole[opt.id];
          return (
            <TouchableOpacity
              key={opt.id}
              onPress={() => onRoleChange(opt.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[styles.roleChip, active && styles.roleChipActive]}
            >
              <Text style={[styles.roleChipText, active && styles.roleChipTextActive]}>
                {opt.label}
                {typeof count === 'number' ? ` (${count})` : ''}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        <View style={styles.filterIcon}>
          <Filter size={13} color={Palette.textSecondary} />
        </View>
        {STATUS_OPTIONS.map((opt) => {
          const active = statusFilter === opt.id;
          const count = summary?.byStatus[opt.id];
          return (
            <TouchableOpacity
              key={opt.id}
              onPress={() => onStatusChange(opt.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[styles.statusChip, active && styles.statusChipActive]}
            >
              <Text style={[styles.statusChipText, active && styles.statusChipTextActive]}>
                {opt.label}
                {typeof count === 'number' ? ` (${count})` : ''}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {batches.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          <TouchableOpacity
            onPress={() => onClassBatchChange('ALL')}
            accessibilityRole="button"
            accessibilityState={{ selected: classBatchId === 'ALL' }}
            style={[styles.batchChip, classBatchId === 'ALL' && styles.batchChipActive]}
          >
            <Text
              style={[styles.batchChipText, classBatchId === 'ALL' && styles.batchChipTextActive]}
            >
              All Batches
            </Text>
          </TouchableOpacity>
          {batches.map((batch) => {
            const active = classBatchId === batch.id;
            return (
              <TouchableOpacity
                key={batch.id}
                onPress={() => onClassBatchChange(batch.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.batchChip, active && styles.batchChipActive]}
              >
                <Text style={[styles.batchChipText, active && styles.batchChipTextActive]}>
                  {batch.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {hasActiveFilters ? (
        <View style={styles.clearRow}>
          <TouchableOpacity onPress={onClearFilters} accessibilityRole="button">
            <Text style={styles.clearText}>Reset all filters</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.sm,
    paddingTop: Spacing.xs
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    minHeight: 42
  },
  searchInput: {
    flex: 1,
    ...Typography.body,
    color: Palette.textPrimary,
    paddingVertical: 6
  },
  revealBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 42,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.md,
    backgroundColor: Palette.softBlue,
    borderWidth: 1,
    borderColor: Palette.blueBorder
  },
  revealBtnActive: {
    backgroundColor: Palette.primaryBlue,
    borderColor: Palette.deepBlue
  },
  revealBtnText: {
    ...Typography.caption,
    color: Palette.primaryBlue,
    fontWeight: '700'
  },
  revealBtnTextActive: {
    color: Palette.white
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg
  },
  filterIcon: {
    paddingRight: 2
  },
  roleChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border
  },
  roleChipActive: {
    backgroundColor: Palette.primaryBlue,
    borderColor: Palette.deepBlue
  },
  roleChipText: {
    ...Typography.caption,
    color: Palette.textPrimary,
    fontWeight: '600'
  },
  roleChipTextActive: {
    color: Palette.white
  },
  statusChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: 'transparent'
  },
  statusChipActive: {
    backgroundColor: Palette.softOrange,
    borderColor: Palette.orangeBorder
  },
  statusChipText: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  statusChipTextActive: {
    color: Palette.deepOrange,
    fontWeight: '700'
  },
  batchChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border
  },
  batchChipActive: {
    backgroundColor: Palette.softBlue,
    borderColor: Palette.primaryBlue
  },
  batchChipText: {
    ...Typography.micro,
    color: Palette.textSecondary
  },
  batchChipTextActive: {
    color: Palette.primaryBlue,
    fontWeight: '700'
  },
  clearRow: {
    paddingHorizontal: Spacing.lg,
    alignItems: 'flex-end'
  },
  clearText: {
    ...Typography.caption,
    color: Palette.primaryBlue,
    fontWeight: '700'
  }
});
