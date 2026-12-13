import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BranchFilterBar } from '@/components/ui/BranchFilterBar';
import { CollectionBarChart } from '@/components/ui/CollectionBarChart';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAnalyticsOverview } from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import { formatDateShort, formatInrFromPaise, getDateRangeFromPreset } from '@/utils/format';
import { useAuthStore } from '@/store/authStore';

export default function AnalyticsTabScreen() {
  const datePreset = useAuthStore((s) => s.datePreset);
  const range = getDateRangeFromPreset(datePreset);
  const { data, isLoading, isError, error, refetch, isRefetching } = useAnalyticsOverview();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={Palette.primaryBlue}
          />
        }
      >
        <View style={styles.header}>
          <Text style={styles.title}>Analytics & Reports</Text>
          <Text style={styles.subtitle}>
            Reconciled from verified fee and payment records ({range.label}).
          </Text>
        </View>

        <BranchFilterBar showDatePresets />

        {isLoading ? (
          <View style={styles.pad}>
            <LoadingSkeleton count={4} />
          </View>
        ) : isError ? (
          <View style={styles.pad}>
            <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
          </View>
        ) : data ? (
          <View style={styles.body}>
            <GlassCard variant="blue">
              <Text style={styles.heroLabel}>COLLECTION OVERVIEW</Text>
              <View style={styles.totalsGrid}>
                <View style={styles.totalsRow}>
                  <View style={styles.totalCell}>
                    <Text style={styles.cellLabel}>Expected</Text>
                    <Text style={styles.cellVal}>{formatInrFromPaise(data.totals.expectedPaise)}</Text>
                  </View>
                  <View style={styles.totalCell}>
                    <Text style={styles.cellLabel}>Collected</Text>
                    <Text style={styles.cellVal}>{formatInrFromPaise(data.totals.collectedPaise)}</Text>
                  </View>
                </View>
                <View style={styles.totalsRow}>
                  <View style={styles.totalCell}>
                    <Text style={styles.cellLabel}>Outstanding</Text>
                    <Text style={styles.cellVal}>{formatInrFromPaise(data.totals.outstandingPaise)}</Text>
                  </View>
                  <View style={styles.totalCell}>
                    <Text style={styles.cellLabel}>Overdue</Text>
                    <Text style={[styles.cellVal, { color: '#FFE0B8' }]}>
                      {formatInrFromPaise(data.totals.overduePaise)}
                    </Text>
                  </View>
                </View>
              </View>
            </GlassCard>

            <SurfaceCard style={styles.chartCard}>
              <Text style={styles.sectionTitle}>Daily Collection Trend</Text>
              <CollectionBarChart
                data={data.collectionTrend.map((d) => ({
                  label: d.date.slice(5),
                  valuePaise: d.collectedPaise
                }))}
              />
            </SurfaceCard>

            <SurfaceCard style={styles.chartCard}>
              <Text style={styles.sectionTitle}>Payment Status Distribution</Text>
              <View style={styles.distRow}>
                <StatusBadge label={`Paid: ${data.paymentStatusDistribution.paid}`} tone="success" />
                <StatusBadge label={`Partial: ${data.paymentStatusDistribution.partial}`} tone="info" />
                <StatusBadge label={`Pending: ${data.paymentStatusDistribution.pending}`} tone="warning" />
                <StatusBadge label={`Overdue: ${data.paymentStatusDistribution.overdue}`} tone="error" />
              </View>
            </SurfaceCard>

            <View style={styles.sectionBlock}>
              <Text style={styles.sectionTitle}>Branch Breakdown</Text>
              {data.branchBreakdown.length === 0 ? (
                <EmptyState
                  title="No branches configured"
                  message="Create a branch to see per-branch financial and student analytics."
                />
              ) : (
                data.branchBreakdown.map((b) => (
                  <SurfaceCard key={b.branchId} style={styles.branchCard}>
                    <View style={styles.branchTop}>
                      <Text style={styles.branchName}>
                        {b.branchName} ({b.branchCode})
                      </Text>
                      <StatusBadge label={`${b.studentCount} students`} tone="info" />
                    </View>
                    <View style={styles.branchMetrics}>
                      <Text style={styles.metricLine}>
                        Collected: {formatInrFromPaise(b.collectedPaise)}
                      </Text>
                      <Text style={styles.metricLine}>
                        Outstanding: {formatInrFromPaise(b.outstandingPaise)}
                      </Text>
                      <Text style={[styles.metricLine, { color: Palette.error }]}>
                        Overdue: {formatInrFromPaise(b.overduePaise)}
                      </Text>
                    </View>
                  </SurfaceCard>
                ))
              )}
            </View>

            <View style={styles.sectionBlock}>
              <Text style={styles.sectionTitle}>Recent Transactions</Text>
              {data.recentTransactions.length === 0 ? (
                <SurfaceCard>
                  <Text style={styles.emptyInline}>No transactions in this period.</Text>
                </SurfaceCard>
              ) : (
                <SurfaceCard style={styles.txList}>
                  {data.recentTransactions.map((tx, idx) => (
                    <View key={tx.id} style={[styles.txRow, idx > 0 && styles.txBorder]}>
                      <View style={styles.txLeft}>
                        <Text style={styles.txTitle}>{tx.studentName ?? 'Student'}</Text>
                        <Text style={styles.txSub}>
                          {tx.receiptNumber} • {tx.method} • {formatDateShort(tx.paidAt)}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.txAmt,
                          tx.entryType === 'REVERSAL' && { color: Palette.error }
                        ]}
                      >
                        {tx.entryType === 'REVERSAL' ? '−' : '+'}
                        {formatInrFromPaise(tx.amountPaise, tx.currency)}
                      </Text>
                    </View>
                  ))}
                </SurfaceCard>
              )}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.background
  },
  scrollContent: {
    paddingBottom: Spacing.xxxl
  },
  header: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.md,
    gap: 4
  },
  title: {
    ...Typography.hero,
    color: Palette.textPrimary
  },
  subtitle: {
    ...Typography.body,
    color: Palette.textSecondary
  },
  pad: {
    padding: Spacing.lg
  },
  body: {
    padding: Spacing.lg,
    gap: Spacing.lg
  },
  heroLabel: {
    ...Typography.micro,
    color: 'rgba(255,255,255,0.85)',
    letterSpacing: 0.6,
    marginBottom: Spacing.md
  },
  totalsGrid: {
    gap: Spacing.md
  },
  totalsRow: {
    flexDirection: 'row',
    gap: Spacing.md
  },
  totalCell: {
    flex: 1,
    minWidth: 0
  },
  cellLabel: {
    ...Typography.caption,
    color: 'rgba(255,255,255,0.8)'
  },
  cellVal: {
    ...Typography.title,
    color: Palette.white,
    marginTop: 2
  },
  chartCard: {
    gap: Spacing.md
  },
  sectionTitle: {
    ...Typography.section,
    color: Palette.textPrimary
  },
  distRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm
  },
  sectionBlock: {
    gap: Spacing.sm
  },
  branchCard: {
    gap: Spacing.sm
  },
  branchTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm
  },
  branchName: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary,
    flex: 1,
    minWidth: 0
  },
  branchMetrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
    backgroundColor: Palette.background,
    borderRadius: Radii.md,
    padding: Spacing.sm
  },
  metricLine: {
    ...Typography.caption,
    color: Palette.textPrimary,
    fontWeight: '600'
  },
  txList: {
    paddingVertical: Spacing.xs
  },
  txRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.md
  },
  txBorder: {
    borderTopWidth: 1,
    borderTopColor: Palette.border
  },
  txLeft: {
    flex: 1,
    gap: 2
  },
  txTitle: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary
  },
  txSub: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  txAmt: {
    ...Typography.bodyStrong,
    color: Palette.success
  },
  emptyInline: {
    ...Typography.body,
    color: Palette.textSecondary
  }
});
