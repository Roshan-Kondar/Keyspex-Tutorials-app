import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Eye,
  EyeOff,
  Search,
  SlidersHorizontal,
  X
} from 'lucide-react-native';
import React, { useState } from 'react';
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
  BranchItem,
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
  branchId: string;
  onBranchChange: (branchId: string) => void;
  branches: BranchItem[];
  classBatchId: string;
  onClassBatchChange: (classBatchId: string) => void;
  batches: ClassBatchItem[];
  sortOrder: 'asc' | 'desc';
  onSortOrderChange: (order: 'asc' | 'desc') => void;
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
  { id: 'TEMP_PASSWORD', label: 'Temp' },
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
  branchId,
  onBranchChange,
  branches,
  classBatchId,
  onClassBatchChange,
  batches,
  sortOrder,
  onSortOrderChange,
  summary,
  showAllPasswords,
  onToggleShowAllPasswords,
  onClearFilters
}: UserFilterSearchBarProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);

  const secondaryFilterCount =
    (branchId !== 'ALL' ? 1 : 0) +
    (statusFilter !== 'ALL' ? 1 : 0) +
    (classBatchId !== 'ALL' ? 1 : 0);

  const hasAnyActiveFilter =
    Boolean(search.trim()) ||
    roleFilter !== 'ALL' ||
    secondaryFilterCount > 0 ||
    sortOrder !== 'asc';

  const activeBranchName =
    branchId !== 'ALL' ? branches.find((b) => b.id === branchId)?.name : undefined;
  const activeStatusLabel =
    statusFilter !== 'ALL'
      ? STATUS_OPTIONS.find((s) => s.id === statusFilter)?.label
      : undefined;
  const activeBatchName =
    classBatchId !== 'ALL' ? batches.find((b) => b.id === classBatchId)?.name : undefined;

  return (
    <View style={styles.container}>
      {/* Row 1: Compact Search + ID Sort Toggle + Filter Drawer Toggle + Reveal Eye */}
      <View style={styles.topRow}>
        <View style={styles.searchBox}>
          <Search size={15} color={Palette.textSecondary} />
          <TextInput
            value={search}
            onChangeText={onSearchChange}
            placeholder="Search name, ID, phone..."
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
              <X size={15} color={Palette.textSecondary} />
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity
          onPress={() => onSortOrderChange(sortOrder === 'asc' ? 'desc' : 'asc')}
          accessibilityRole="button"
          accessibilityLabel={`Sort by ID ${sortOrder === 'asc' ? 'ascending' : 'descending'}`}
          style={[styles.iconPill, sortOrder === 'desc' && styles.iconPillOrange]}
        >
          {sortOrder === 'asc' ? (
            <ArrowUpNarrowWide size={14} color={Palette.primaryBlue} />
          ) : (
            <ArrowDownWideNarrow size={14} color={Palette.deepOrange} />
          )}
          <Text style={[styles.iconPillText, sortOrder === 'desc' && styles.iconPillTextOrange]}>
            {sortOrder === 'asc' ? 'ID ↑' : 'ID ↓'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setFiltersOpen((prev) => !prev)}
          accessibilityRole="button"
          accessibilityLabel="Toggle filters"
          style={[
            styles.iconPill,
            (filtersOpen || secondaryFilterCount > 0) && styles.iconPillActive
          ]}
        >
          <SlidersHorizontal
            size={14}
            color={filtersOpen || secondaryFilterCount > 0 ? Palette.white : Palette.primaryBlue}
          />
          {secondaryFilterCount > 0 ? (
            <Text style={styles.iconPillTextActive}>{secondaryFilterCount}</Text>
          ) : null}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={onToggleShowAllPasswords}
          accessibilityRole="button"
          accessibilityLabel={showAllPasswords ? 'Hide all passwords' : 'Show all passwords'}
          style={[styles.eyeBtn, showAllPasswords && styles.iconPillActive]}
        >
          {showAllPasswords ? (
            <EyeOff size={15} color={Palette.white} />
          ) : (
            <Eye size={15} color={Palette.primaryBlue} />
          )}
        </TouchableOpacity>
      </View>

      {/* Row 2: Compact Role Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.roleRow}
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

      {/* Active filter summary line when drawer is collapsed */}
      {!filtersOpen && secondaryFilterCount > 0 ? (
        <View style={styles.activeSummaryRow}>
          <Text style={styles.activeSummaryText} numberOfLines={1}>
            {[activeBranchName, activeStatusLabel, activeBatchName].filter(Boolean).join(' • ')}
          </Text>
          <TouchableOpacity onPress={onClearFilters} hitSlop={6}>
            <Text style={styles.resetText}>Reset</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Collapsible Filter Drawer (ID Order, Branch, Status, Class) */}
      {filtersOpen ? (
        <View style={styles.drawer}>
          <View style={styles.drawerHeader}>
            <Text style={styles.drawerTitle}>Filters & ID Order</Text>
            <View style={styles.drawerHeaderActions}>
              {hasAnyActiveFilter ? (
                <TouchableOpacity onPress={onClearFilters} hitSlop={6}>
                  <Text style={styles.resetText}>Reset</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                onPress={() => setFiltersOpen(false)}
                style={styles.doneBtn}
                hitSlop={6}
              >
                <Text style={styles.doneText}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.drawerSection}>
            <Text style={styles.drawerLabel}>Sort by Login ID</Text>
            <View style={styles.wrapRow}>
              {(
                [
                  { id: 'asc', label: 'Ascending (001 → 999)' },
                  { id: 'desc', label: 'Descending (999 → 001)' }
                ] as const
              ).map((ord) => {
                const active = sortOrder === ord.id;
                return (
                  <TouchableOpacity
                    key={ord.id}
                    onPress={() => onSortOrderChange(ord.id)}
                    style={[styles.miniChip, active && styles.miniChipBlueActive]}
                  >
                    <Text style={[styles.miniChipText, active && styles.miniChipBlueTextActive]}>
                      {ord.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {branches.length > 0 ? (
            <View style={styles.drawerSection}>
              <Text style={styles.drawerLabel}>Branch</Text>
              <View style={styles.wrapRow}>
                <TouchableOpacity
                  onPress={() => onBranchChange('ALL')}
                  style={[styles.miniChip, branchId === 'ALL' && styles.miniChipBlueActive]}
                >
                  <Text
                    style={[styles.miniChipText, branchId === 'ALL' && styles.miniChipBlueTextActive]}
                  >
                    All Branches
                  </Text>
                </TouchableOpacity>
                {branches.map((branch) => {
                  const active = branchId === branch.id;
                  return (
                    <TouchableOpacity
                      key={branch.id}
                      onPress={() => onBranchChange(branch.id)}
                      style={[styles.miniChip, active && styles.miniChipBlueActive]}
                    >
                      <Text style={[styles.miniChipText, active && styles.miniChipBlueTextActive]}>
                        {branch.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : null}

          <View style={styles.drawerSection}>
            <Text style={styles.drawerLabel}>Credential Status</Text>
            <View style={styles.wrapRow}>
              {STATUS_OPTIONS.map((opt) => {
                const active = statusFilter === opt.id;
                const count = summary?.byStatus[opt.id];
                return (
                  <TouchableOpacity
                    key={opt.id}
                    onPress={() => onStatusChange(opt.id)}
                    style={[styles.miniChip, active && styles.miniChipOrangeActive]}
                  >
                    <Text
                      style={[styles.miniChipText, active && styles.miniChipOrangeTextActive]}
                    >
                      {opt.label}
                      {typeof count === 'number' ? ` (${count})` : ''}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {batches.length > 0 ? (
            <View style={styles.drawerSection}>
              <Text style={styles.drawerLabel}>Class / Batch</Text>
              <View style={styles.wrapRow}>
                <TouchableOpacity
                  onPress={() => onClassBatchChange('ALL')}
                  style={[styles.miniChip, classBatchId === 'ALL' && styles.miniChipBlueActive]}
                >
                  <Text
                    style={[
                      styles.miniChipText,
                      classBatchId === 'ALL' && styles.miniChipBlueTextActive
                    ]}
                  >
                    All Classes
                  </Text>
                </TouchableOpacity>
                {batches.map((batch) => {
                  const active = classBatchId === batch.id;
                  return (
                    <TouchableOpacity
                      key={batch.id}
                      onPress={() => onClassBatchChange(batch.id)}
                      style={[styles.miniChip, active && styles.miniChipBlueActive]}
                    >
                      <Text style={[styles.miniChipText, active && styles.miniChipBlueTextActive]}>
                        {batch.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
    paddingBottom: Spacing.xs
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.lg
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.sm,
    height: 38
  },
  searchInput: {
    flex: 1,
    ...Typography.caption,
    color: Palette.textPrimary,
    paddingVertical: 4
  },
  iconPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 38,
    paddingHorizontal: 10,
    borderRadius: Radii.md,
    backgroundColor: Palette.softBlue,
    borderWidth: 1,
    borderColor: Palette.blueBorder
  },
  iconPillOrange: {
    backgroundColor: Palette.softOrange,
    borderColor: Palette.orangeBorder
  },
  iconPillActive: {
    backgroundColor: Palette.primaryBlue,
    borderColor: Palette.deepBlue
  },
  iconPillText: {
    ...Typography.micro,
    color: Palette.primaryBlue,
    fontWeight: '700'
  },
  iconPillTextOrange: {
    color: Palette.deepOrange
  },
  iconPillTextActive: {
    ...Typography.micro,
    color: Palette.white,
    fontWeight: '700'
  },
  eyeBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.md,
    backgroundColor: Palette.softBlue,
    borderWidth: 1,
    borderColor: Palette.blueBorder
  },
  roleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.lg
  },
  roleChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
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
    ...Typography.micro,
    color: Palette.textPrimary,
    fontWeight: '600'
  },
  roleChipTextActive: {
    color: Palette.white
  },
  activeSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg
  },
  activeSummaryText: {
    ...Typography.micro,
    color: Palette.textSecondary,
    flex: 1
  },
  resetText: {
    ...Typography.micro,
    color: Palette.primaryBlue,
    fontWeight: '700'
  },
  drawer: {
    marginHorizontal: Spacing.lg,
    marginTop: 2,
    padding: Spacing.md,
    borderRadius: Radii.md,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
    gap: Spacing.sm
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  drawerTitle: {
    ...Typography.caption,
    fontWeight: '700',
    color: Palette.textPrimary
  },
  drawerHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md
  },
  doneBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    backgroundColor: Palette.softBlue
  },
  doneText: {
    ...Typography.micro,
    color: Palette.primaryBlue,
    fontWeight: '700'
  },
  drawerSection: {
    gap: 5
  },
  drawerLabel: {
    ...Typography.micro,
    color: Palette.textMuted,
    fontWeight: '700',
    textTransform: 'uppercase'
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6
  },
  miniChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.border
  },
  miniChipBlueActive: {
    backgroundColor: Palette.softBlue,
    borderColor: Palette.primaryBlue
  },
  miniChipText: {
    ...Typography.micro,
    color: Palette.textSecondary
  },
  miniChipBlueTextActive: {
    color: Palette.primaryBlue,
    fontWeight: '700'
  },
  miniChipOrangeActive: {
    backgroundColor: Palette.softOrange,
    borderColor: Palette.orangeBorder
  },
  miniChipOrangeTextActive: {
    color: Palette.deepOrange,
    fontWeight: '700'
  }
});
