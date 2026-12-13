import { useRouter } from 'expo-router';
import { FileSpreadsheet, Search, UserPlus } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { AppButton } from '@/components/ui/AppButton';
import { BranchFilterBar } from '@/components/ui/BranchFilterBar';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useStudents } from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { EnrollmentStatus, StudentItem } from '@/types/api';
import { formatInrFromPaise } from '@/utils/format';

export default function StudentsTabScreen() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<EnrollmentStatus | 'ALL'>('ACTIVE');

  const { data, isLoading, isError, error, refetch, isRefetching } = useStudents({
    search: search.trim() || undefined,
    enrollmentStatus: statusFilter
  });

  const renderStudent = ({ item }: { item: StudentItem }) => {
    const outstanding = item.feeSummary?.outstandingPaise ?? 0;
    const overdue = item.feeSummary?.overduePaise ?? 0;

    return (
      <AnimatedPressable onPress={() => router.push(`/(owner)/students/${item.id}`)}>
        <SurfaceCard style={styles.studentCard}>
          <View style={styles.cardTop}>
            <View style={styles.nameWrap}>
              <Text style={styles.studentName}>{item.fullName}</Text>
              <Text style={styles.studentMeta}>
                {item.studentCode} • {item.branchName ?? 'Branch'}
                {item.classBatchName ? ` • ${item.classBatchName}` : ''}
              </Text>
            </View>
            <StatusBadge
              label={item.enrollmentStatus}
              tone={item.enrollmentStatus === 'ACTIVE' ? 'success' : 'neutral'}
            />
          </View>

          <View style={styles.cardBottom}>
            <Text style={styles.guardianText}>
              Guardian: {item.guardianName} ({item.guardianPhone})
            </Text>
            {overdue > 0 ? (
              <StatusBadge
                label={`Overdue ${formatInrFromPaise(overdue)}`}
                tone="error"
              />
            ) : outstanding > 0 ? (
              <StatusBadge
                label={`Due ${formatInrFromPaise(outstanding)}`}
                tone="warning"
              />
            ) : (
              <StatusBadge label="Fees Clear" tone="info" />
            )}
          </View>
        </SurfaceCard>
      </AnimatedPressable>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Students</Text>
        <View style={styles.headerActions}>
          <AppButton
            label="Import"
            variant="secondary"
            icon={<FileSpreadsheet size={15} color={Palette.primaryBlue} />}
            onPress={() => router.push('/(owner)/students/import')}
            style={styles.smallBtn}
          />
          <AppButton
            label="Add"
            variant="primary"
            icon={<UserPlus size={15} color={Palette.white} />}
            onPress={() => router.push('/(owner)/students/new')}
            style={styles.smallBtn}
          />
        </View>
      </View>

      <BranchFilterBar />

      <View style={styles.searchWrap}>
        <View style={styles.searchBox}>
          <Search size={16} color={Palette.textSecondary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search name, code, phone, or guardian..."
            placeholderTextColor={Palette.textMuted}
            style={styles.searchInput}
          />
        </View>

        <View style={styles.statusRow}>
          {(['ACTIVE', 'ALL', 'INACTIVE', 'COMPLETED'] as const).map((st) => {
            const active = statusFilter === st;
            return (
              <TouchableOpacity
                key={st}
                onPress={() => setStatusFilter(st)}
                style={[styles.statusChip, active && styles.statusChipActive]}
              >
                <Text style={[styles.statusChipText, active && styles.statusChipTextActive]}>
                  {st}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {isLoading ? (
        <View style={styles.listPad}>
          <LoadingSkeleton count={4} />
        </View>
      ) : isError ? (
        <View style={styles.listPad}>
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        </View>
      ) : (
        <FlatList
          data={data?.items ?? []}
          keyExtractor={(item) => item.id}
          renderItem={renderStudent}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => void refetch()}
              tintColor={Palette.primaryBlue}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="No students found"
              message="Add students manually or import a CSV / Excel roster for the selected branch."
              actionLabel="Add Student"
              onAction={() => router.push('/(owner)/students/new')}
            />
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.background
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md
  },
  title: {
    ...Typography.hero,
    color: Palette.textPrimary
  },
  headerActions: {
    flexDirection: 'row',
    gap: Spacing.sm
  },
  smallBtn: {
    minHeight: 38,
    paddingHorizontal: Spacing.md
  },
  searchWrap: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    gap: Spacing.sm
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    minHeight: 44
  },
  searchInput: {
    flex: 1,
    color: Palette.textPrimary,
    ...Typography.body
  },
  statusRow: {
    flexDirection: 'row',
    gap: Spacing.xs
  },
  statusChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceMuted
  },
  statusChipActive: {
    backgroundColor: Palette.softBlue,
    borderWidth: 1,
    borderColor: Palette.blueBorder
  },
  statusChipText: {
    ...Typography.micro,
    color: Palette.textSecondary
  },
  statusChipTextActive: {
    color: Palette.primaryBlue
  },
  listPad: {
    padding: Spacing.lg
  },
  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxxl
  },
  studentCard: {
    gap: Spacing.sm
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm
  },
  nameWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  studentName: {
    ...Typography.section,
    color: Palette.textPrimary
  },
  studentMeta: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  cardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm
  },
  guardianText: {
    ...Typography.caption,
    color: Palette.textSecondary
  }
});
