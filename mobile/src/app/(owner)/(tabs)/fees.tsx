import { useRouter } from 'expo-router';
import { Bell, CreditCard, IndianRupee, Plus } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '@/components/ui/AppButton';
import { BranchFilterBar } from '@/components/ui/BranchFilterBar';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge, type BadgeTone } from '@/components/ui/StatusBadge';
import { useFeesList } from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { ownerApi } from '@/services/ownerApi';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import { formatDateShort, formatInrFromPaise } from '@/utils/format';

type FeeStatusFilter = 'ALL' | 'OVERDUE' | 'PENDING' | 'PARTIAL' | 'PAID';

export default function FeesTabScreen() {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<FeeStatusFilter>('ALL');
  const [remindingId, setRemindingId] = useState<string | null>(null);
  const { data, isLoading, isError, error, refetch, isRefetching } = useFeesList(statusFilter);

  const handleSendReminder = async (studentFeeId: string) => {
    setRemindingId(studentFeeId);
    try {
      const res = await ownerApi.sendPaymentReminder(studentFeeId);
      const summary = res.deliveries
        .map((d) => `${d.recipientType}: ${d.status}${d.deduplicated ? ' (deduped)' : ''}`)
        .join('\n');
      Alert.alert(
        'Fee Reminder Prepared',
        `${res.note}\n\n${res.upiLink ? `UPI Link: ${res.upiLink}\n\n` : ''}${summary}`
      );
    } catch (err) {
      Alert.alert('Reminder Failed', getErrorMessage(err));
    } finally {
      setRemindingId(null);
    }
  };

  const getTone = (status?: string, overduePaise?: number): BadgeTone => {
    if (status === 'PAID') return 'success';
    if (status === 'OVERDUE' || (overduePaise ?? 0) > 0) return 'error';
    if (status === 'PARTIAL') return 'info';
    return 'warning';
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Fees & Payments</Text>
        <View style={styles.headerBtns}>
          <AppButton
            label="Plans"
            variant="secondary"
            onPress={() => router.push('/(owner)/fees/plans')}
            style={styles.smallBtn}
          />
          <AppButton
            label="Assign"
            variant="primary"
            icon={<Plus size={15} color={Palette.white} />}
            onPress={() => router.push('/(owner)/fees/assign')}
            style={styles.smallBtn}
          />
        </View>
      </View>

      <BranchFilterBar />

      <View style={styles.filterRow}>
        {(['ALL', 'OVERDUE', 'PENDING', 'PARTIAL', 'PAID'] as const).map((st) => {
          const active = statusFilter === st;
          return (
            <TouchableOpacity
              key={st}
              onPress={() => setStatusFilter(st)}
              style={[styles.filterChip, active && styles.filterChipActive]}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>{st}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {isLoading ? (
        <View style={styles.pad}>
          <LoadingSkeleton count={4} />
        </View>
      ) : isError ? (
        <View style={styles.pad}>
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        </View>
      ) : (
        <FlatList
          data={data?.items ?? []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => void refetch()}
              tintColor={Palette.primaryBlue}
            />
          }
          renderItem={({ item }) => (
            <SurfaceCard style={styles.feeCard}>
              <View style={styles.cardHeader}>
                <View style={styles.leftCol}>
                  <Text style={styles.studentName}>
                    {item.studentName ?? 'Student'} ({item.studentCode ?? ''})
                  </Text>
                  <Text style={styles.feeTitle}>
                    {item.title} • {item.branchName ?? ''}
                  </Text>
                </View>
                <StatusBadge
                  label={item.status ?? (item.overduePaise > 0 ? 'OVERDUE' : 'PENDING')}
                  tone={getTone(item.status, item.overduePaise)}
                />
              </View>

              <View style={styles.amountsRow}>
                <View>
                  <Text style={styles.amtLabel}>Total</Text>
                  <Text style={styles.amtVal}>
                    {formatInrFromPaise(item.totalAmountPaise, item.currency)}
                  </Text>
                </View>
                <View>
                  <Text style={styles.amtLabel}>Paid</Text>
                  <Text style={[styles.amtVal, { color: Palette.success }]}>
                    {formatInrFromPaise(item.paidAmountPaise, item.currency)}
                  </Text>
                </View>
                <View>
                  <Text style={styles.amtLabel}>Balance</Text>
                  <Text
                    style={[
                      styles.amtVal,
                      { color: item.outstandingPaise > 0 ? Palette.deepOrange : Palette.textPrimary }
                    ]}
                  >
                    {formatInrFromPaise(item.outstandingPaise, item.currency)}
                  </Text>
                </View>
              </View>

              {item.dueDate ? (
                <Text style={styles.dueText}>Due: {formatDateShort(item.dueDate)}</Text>
              ) : item.installments.length > 0 ? (
                <Text style={styles.dueText}>
                  {item.installments.length} installments configured
                </Text>
              ) : null}

              {item.outstandingPaise > 0 ? (
                <View style={styles.actionsRow}>
                  <AppButton
                    label="Record Payment"
                    variant="primary"
                    icon={<IndianRupee size={14} color={Palette.white} />}
                    onPress={() =>
                      router.push({
                        pathname: '/(owner)/fees/record-payment',
                        params: {
                          studentFeeId: item.id,
                          studentName: item.studentName ?? 'Student',
                          outstandingPaise: String(item.outstandingPaise)
                        }
                      })
                    }
                    style={styles.actionBtn}
                  />
                  <AppButton
                    label="Reminder"
                    variant="orange"
                    loading={remindingId === item.id}
                    icon={<Bell size={14} color={Palette.white} />}
                    onPress={() => {
                      void handleSendReminder(item.id);
                    }}
                    style={styles.actionBtn}
                  />
                </View>
              ) : (
                <TouchableOpacity
                  onPress={() => router.push(`/(owner)/students/${item.studentId}`)}
                  style={styles.viewLedgerBtn}
                >
                  <CreditCard size={14} color={Palette.primaryBlue} />
                  <Text style={styles.viewLedgerText}>View Payment Ledger</Text>
                </TouchableOpacity>
              )}
            </SurfaceCard>
          )}
          ListEmptyComponent={
            <EmptyState
              title="No fee records yet"
              message="Assign a standard fee plan or custom fee to any student to track installments and payments."
              actionLabel="Assign Fee"
              onAction={() => router.push('/(owner)/fees/assign')}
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
  headerBtns: {
    flexDirection: 'row',
    gap: Spacing.sm
  },
  smallBtn: {
    minHeight: 38,
    paddingHorizontal: Spacing.md
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md
  },
  filterChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceMuted
  },
  filterChipActive: {
    backgroundColor: Palette.softBlue,
    borderWidth: 1,
    borderColor: Palette.blueBorder
  },
  filterText: {
    ...Typography.micro,
    color: Palette.textSecondary
  },
  filterTextActive: {
    color: Palette.primaryBlue
  },
  pad: {
    padding: Spacing.lg
  },
  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxxl
  },
  feeCard: {
    gap: Spacing.md
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm
  },
  leftCol: {
    flex: 1,
    gap: 2
  },
  studentName: {
    ...Typography.section,
    color: Palette.textPrimary
  },
  feeTitle: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  amountsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: Palette.background,
    borderRadius: Radii.md,
    padding: Spacing.md
  },
  amtLabel: {
    ...Typography.micro,
    color: Palette.textSecondary
  },
  amtVal: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary,
    marginTop: 2
  },
  dueText: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  actionsRow: {
    flexDirection: 'row',
    gap: Spacing.sm
  },
  actionBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: 40,
    paddingHorizontal: Spacing.sm
  },
  viewLedgerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: Spacing.xs
  },
  viewLedgerText: {
    ...Typography.caption,
    color: Palette.primaryBlue,
    fontWeight: '700'
  }
});
