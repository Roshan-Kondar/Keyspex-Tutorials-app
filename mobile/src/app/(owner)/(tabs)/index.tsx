import { useRouter } from 'expo-router';
import {
  BarChart3,
  Building2,
  CalendarClock,
  ChevronRight,
  CreditCard,
  FileSpreadsheet,
  GraduationCap,
  LogOut,
  TrendingUp,
  UserPlus,
  Users
} from 'lucide-react-native';
import React from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { BranchFilterBar } from '@/components/ui/BranchFilterBar';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useDashboardOverview } from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { credentialStorage } from '@/lib/storage';
import { ownerApi } from '@/services/ownerApi';
import { useAuthStore } from '@/store/authStore';
import { Brand, Palette, Radii, Shadows, Spacing, Typography } from '@/theme/tokens';
import { formatDateShort, formatInrFromPaise, getDateRangeFromPreset } from '@/utils/format';

export default function OwnerDashboardScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const datePreset = useAuthStore((s) => s.datePreset);
  const clearSession = useAuthStore((s) => s.clearSession);

  const { data, isLoading, isError, error, refetch, isRefetching } = useDashboardOverview();
  const range = getDateRangeFromPreset(datePreset);

  const handleLogout = async () => {
    try {
      const { refreshToken } = await credentialStorage.getTokens();
      if (refreshToken) {
        await ownerApi.logout(refreshToken);
      }
    } catch {
      // Clear local session regardless of server logout reachability
    } finally {
      await credentialStorage.clearTokens();
      clearSession();
      router.replace('/(auth)/login');
    }
  };

  const quickActions = [
    {
      label: 'Add Student',
      icon: UserPlus,
      tint: Palette.softBlue,
      color: Palette.primaryBlue,
      onPress: () => router.push('/(owner)/students/new')
    },
    {
      label: 'Import CSV/XLSX',
      icon: FileSpreadsheet,
      tint: Palette.softOrange,
      color: Palette.deepOrange,
      onPress: () => router.push('/(owner)/students/import')
    },
    {
      label: 'Add Teacher',
      icon: GraduationCap,
      tint: Palette.softBlue,
      color: Palette.primaryBlue,
      onPress: () => router.push('/(owner)/teachers')
    },
    {
      label: 'Manage Fees',
      icon: CreditCard,
      tint: Palette.softOrange,
      color: Palette.deepOrange,
      onPress: () => router.push('/(owner)/(tabs)/fees')
    },
    {
      label: 'Timetable',
      icon: CalendarClock,
      tint: Palette.softBlue,
      color: Palette.primaryBlue,
      onPress: () => router.push('/(owner)/timetable')
    },
    {
      label: 'View Analytics',
      icon: BarChart3,
      tint: Palette.softBlue,
      color: Palette.primaryBlue,
      onPress: () => router.push('/(owner)/(tabs)/analytics')
    }
  ];

  const quickActionRows = [
    quickActions.slice(0, 2),
    quickActions.slice(2, 4),
    quickActions.slice(4, 6)
  ];

  const renderKpiBody = (
    icon: React.ReactNode,
    iconTint: 'blue' | 'orange',
    value: string,
    label: string,
    actionHint?: string
  ) => (
    <>
      <View style={styles.kpiCardTopRow}>
        <View style={iconTint === 'blue' ? styles.kpiIconBlue : styles.kpiIconOrange}>
          {icon}
        </View>
        {actionHint ? (
          <View style={styles.kpiActionHint}>
            <Text style={styles.kpiActionText}>{actionHint}</Text>
            <ChevronRight size={14} color={Palette.primaryBlue} />
          </View>
        ) : null}
      </View>
      <View style={styles.kpiTextBlock}>
        <Text
          style={styles.kpiValue}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {value}
        </Text>
        <Text style={styles.kpiLabel}>{label}</Text>
      </View>
    </>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              void refetch();
            }}
            tintColor={Palette.primaryBlue}
          />
        }
      >
        {/* Top Bar */}
        <View style={styles.topBar}>
          <View style={styles.brandBlock}>
            <Text style={styles.brandLabel}>{Brand.name}</Text>
            <Text style={styles.ownerGreeting}>
              {user?.instituteName ?? 'Institute'} • {user?.name ?? 'Owner'}
            </Text>
          </View>
          <View style={styles.topActions}>
            <TouchableOpacity
              onPress={() => router.push('/(owner)/branches')}
              accessibilityLabel="Manage branches"
              style={styles.iconBtn}
            >
              <Building2 size={18} color={Palette.primaryBlue} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                void handleLogout();
              }}
              accessibilityLabel="Sign out"
              style={styles.iconBtn}
            >
              <LogOut size={18} color={Palette.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Active Branch & Period Filter */}
        <BranchFilterBar showDatePresets />

        {isLoading ? (
          <View style={styles.sectionPad}>
            <LoadingSkeleton count={4} />
          </View>
        ) : isError ? (
          <View style={styles.sectionPad}>
            <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
          </View>
        ) : data ? (
          <View style={styles.body}>
            {/* Active Scope Label */}
            <View style={styles.filterBadgeRow}>
              <Text style={styles.filterSummaryText}>
                Showing: <Text style={styles.filterBold}>{data.filters.branchName}</Text> •{' '}
                {range.label}
              </Text>
            </View>

            {/* Glass Hero Card: Financial Summary */}
            <GlassCard variant="blue" style={styles.heroCard}>
              <View style={styles.heroTopRow}>
                <View style={styles.heroMainCol}>
                  <Text style={styles.heroEyebrow}>FEES COLLECTED ({range.label.toUpperCase()})</Text>
                  <Text
                    style={styles.heroAmount}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {formatInrFromPaise(data.metrics.feesCollectedInPeriodPaise)}
                  </Text>
                </View>
                <View style={styles.heroIconWrap}>
                  <TrendingUp size={22} color={Palette.white} />
                </View>
              </View>

              <View style={styles.heroMetricsRow}>
                <View style={styles.heroSubMetric}>
                  <Text style={styles.heroSubLabel}>Outstanding</Text>
                  <Text
                    style={styles.heroSubVal}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {formatInrFromPaise(data.metrics.outstandingBalancePaise)}
                  </Text>
                </View>
                <View style={styles.heroDivider} />
                <View style={styles.heroSubMetric}>
                  <Text style={styles.heroSubLabel}>Overdue</Text>
                  <View style={styles.overdueRow}>
                    <View style={styles.orangeDot} />
                    <Text
                      style={styles.heroSubVal}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {formatInrFromPaise(data.metrics.overdueBalancePaise)}
                    </Text>
                  </View>
                </View>
              </View>
            </GlassCard>

            {/* Operational KPI Grid */}
            <View style={styles.kpiGrid}>
              <View style={styles.kpiRow}>
                <SurfaceCard style={styles.kpiCard}>
                  {renderKpiBody(
                    <Users size={18} color={Palette.primaryBlue} />,
                    'blue',
                    String(data.metrics.totalActiveStudents),
                    'Active Students'
                  )}
                </SurfaceCard>

                <SurfaceCard style={styles.kpiCard}>
                  {renderKpiBody(
                    <GraduationCap size={18} color={Palette.deepOrange} />,
                    'orange',
                    String(data.metrics.totalTeachers),
                    'Active Teachers'
                  )}
                </SurfaceCard>
              </View>

              <View style={styles.kpiRow}>
                <AnimatedPressable
                  onPress={() => router.push('/(owner)/branches')}
                  style={styles.kpiHalf}
                  accessibilityRole="button"
                  accessibilityLabel="View branches"
                >
                  <SurfaceCard style={styles.kpiCardInner}>
                    {renderKpiBody(
                      <Building2 size={18} color={Palette.primaryBlue} />,
                      'blue',
                      String(data.metrics.totalActiveBranches),
                      'Branches',
                      'View'
                    )}
                  </SurfaceCard>
                </AnimatedPressable>

                <SurfaceCard style={styles.kpiCard}>
                  {renderKpiBody(
                    <CreditCard size={18} color={Palette.deepOrange} />,
                    'orange',
                    formatInrFromPaise(data.metrics.totalExpectedPaise),
                    'Total Expected'
                  )}
                </SurfaceCard>
              </View>
            </View>

            {/* Quick Actions */}
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionTitle}>Quick Actions</Text>
              <View style={styles.actionsGrid}>
                {quickActionRows.map((row, rowIndex) => (
                  <View key={rowIndex} style={styles.actionsRow}>
                    {row.map((item) => {
                      const Icon = item.icon;
                      return (
                        <AnimatedPressable
                          key={item.label}
                          onPress={item.onPress}
                          style={styles.actionTile}
                          accessibilityRole="button"
                          accessibilityLabel={item.label}
                        >
                          <View style={[styles.actionIconBox, { backgroundColor: item.tint }]}>
                            <Icon size={19} color={item.color} />
                          </View>
                          <Text style={styles.actionLabel} numberOfLines={2}>
                            {item.label}
                          </Text>
                        </AnimatedPressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            </View>

            {/* Upcoming & Overdue Fee Dues */}
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Upcoming & Overdue Dues</Text>
                <TouchableOpacity onPress={() => router.push('/(owner)/(tabs)/fees')}>
                  <Text style={styles.linkText}>See all</Text>
                </TouchableOpacity>
              </View>

              {data.upcomingDues.length === 0 ? (
                <SurfaceCard>
                  <Text style={styles.emptyInline}>No pending fee dues for this filter.</Text>
                </SurfaceCard>
              ) : (
                <SurfaceCard style={styles.listCard}>
                  {data.upcomingDues.slice(0, 5).map((due, idx) => (
                    <TouchableOpacity
                      key={`${due.studentFeeId}-${due.installmentId ?? idx}`}
                      onPress={() => router.push(`/(owner)/students/${due.studentId}`)}
                      style={[styles.listRow, idx > 0 && styles.rowBorder]}
                    >
                      <View style={styles.listLeft}>
                        <Text style={styles.rowTitle}>{due.studentName}</Text>
                        <Text style={styles.rowSub}>
                          {due.title} • Due {formatDateShort(due.dueDate)}
                        </Text>
                      </View>
                      <View style={styles.listRight}>
                        <Text style={styles.rowAmount}>
                          {formatInrFromPaise(due.amountDuePaise)}
                        </Text>
                        <StatusBadge
                          label={due.isOverdue ? 'Overdue' : 'Due Soon'}
                          tone={due.isOverdue ? 'error' : 'warning'}
                        />
                      </View>
                    </TouchableOpacity>
                  ))}
                </SurfaceCard>
              )}
            </View>

            {/* Recent Payments */}
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionTitle}>Recent Payments</Text>
              {data.recentPayments.length === 0 ? (
                <SurfaceCard>
                  <Text style={styles.emptyInline}>No payments recorded in this filter yet.</Text>
                </SurfaceCard>
              ) : (
                <SurfaceCard style={styles.listCard}>
                  {data.recentPayments.map((p, idx) => (
                    <View key={p.id} style={[styles.listRow, idx > 0 && styles.rowBorder]}>
                      <View style={styles.listLeft}>
                        <Text style={styles.rowTitle}>{p.studentName ?? 'Student'}</Text>
                        <Text style={styles.rowSub}>
                          {p.receiptNumber} • {p.method} • {formatDateShort(p.paidAt)}
                        </Text>
                      </View>
                      <View style={styles.listRight}>
                        <Text
                          style={[
                            styles.rowAmount,
                            p.entryType === 'REVERSAL' && { color: Palette.error }
                          ]}
                        >
                          {p.entryType === 'REVERSAL' ? '−' : '+'}
                          {formatInrFromPaise(p.amountPaise, p.currency)}
                        </Text>
                        <StatusBadge
                          label={p.entryType === 'REVERSAL' ? 'Reversed' : 'Paid'}
                          tone={p.entryType === 'REVERSAL' ? 'error' : 'success'}
                        />
                      </View>
                    </View>
                  ))}
                </SurfaceCard>
              )}
            </View>

            {/* Recent Activity */}
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionTitle}>Recent Activity</Text>
              {data.recentActivity.length === 0 ? (
                <SurfaceCard>
                  <Text style={styles.emptyInline}>No institute activity logged yet.</Text>
                </SurfaceCard>
              ) : (
                <SurfaceCard style={styles.listCard}>
                  {data.recentActivity.slice(0, 5).map((act, idx) => (
                    <View key={act.id} style={[styles.listRow, idx > 0 && styles.rowBorder]}>
                      <View style={styles.listLeft}>
                        <Text style={styles.rowTitle}>{act.summary}</Text>
                        <Text style={styles.rowSub}>{formatDateShort(act.createdAt)}</Text>
                      </View>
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
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md
  },
  brandBlock: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  brandLabel: {
    ...Typography.title,
    color: Palette.primaryBlue
  },
  ownerGreeting: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  topActions: {
    flexDirection: 'row',
    gap: Spacing.sm
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: Radii.md,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sectionPad: {
    padding: Spacing.lg
  },
  body: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    gap: Spacing.lg
  },
  filterBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  filterSummaryText: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  filterBold: {
    color: Palette.textPrimary,
    fontWeight: '700'
  },
  heroCard: {
    borderRadius: Radii.xl
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start'
  },
  heroMainCol: {
    flex: 1,
    minWidth: 0,
    paddingRight: Spacing.sm
  },
  heroEyebrow: {
    ...Typography.micro,
    color: 'rgba(255,255,255,0.82)',
    letterSpacing: 0.6
  },
  heroAmount: {
    fontSize: 30,
    fontWeight: '700',
    color: Palette.white,
    marginTop: 4
  },
  heroIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  heroMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: Spacing.lg,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)'
  },
  heroSubMetric: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  heroDivider: {
    width: 1,
    height: 28,
    backgroundColor: 'rgba(255,255,255,0.25)',
    marginHorizontal: Spacing.md
  },
  heroSubLabel: {
    ...Typography.caption,
    color: 'rgba(255,255,255,0.8)'
  },
  heroSubVal: {
    ...Typography.section,
    color: Palette.white
  },
  overdueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  orangeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Palette.orange
  },
  kpiGrid: {
    gap: Spacing.md
  },
  kpiRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: Spacing.md
  },
  kpiHalf: {
    flex: 1,
    minWidth: 0,
    borderRadius: Radii.lg
  },
  kpiCard: {
    flex: 1,
    minWidth: 0,
    gap: Spacing.sm,
    padding: Spacing.md,
    justifyContent: 'space-between'
  },
  kpiCardInner: {
    flexGrow: 1,
    width: '100%',
    gap: Spacing.sm,
    padding: Spacing.md,
    justifyContent: 'space-between'
  },
  kpiCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.xs
  },
  kpiActionHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2
  },
  kpiActionText: {
    ...Typography.micro,
    color: Palette.primaryBlue
  },
  kpiTextBlock: {
    gap: 2
  },
  kpiIconBlue: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Palette.softBlue,
    alignItems: 'center',
    justifyContent: 'center'
  },
  kpiIconOrange: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Palette.softOrange,
    alignItems: 'center',
    justifyContent: 'center'
  },
  kpiValue: {
    ...Typography.title,
    color: Palette.textPrimary
  },
  kpiLabel: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  sectionBlock: {
    gap: Spacing.sm
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  sectionTitle: {
    ...Typography.section,
    color: Palette.textPrimary
  },
  linkText: {
    ...Typography.caption,
    color: Palette.primaryBlue,
    fontWeight: '700'
  },
  actionsGrid: {
    gap: Spacing.md
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: Spacing.md
  },
  actionTile: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    gap: Spacing.sm,
    ...Shadows.card
  },
  actionIconBox: {
    width: 38,
    height: 38,
    borderRadius: Radii.md,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center'
  },
  actionLabel: {
    flex: 1,
    minWidth: 0,
    ...Typography.caption,
    color: Palette.textPrimary,
    fontWeight: '600',
    textAlign: 'left'
  },
  listCard: {
    paddingVertical: Spacing.xs
  },
  listRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    gap: Spacing.md
  },
  rowBorder: {
    borderTopWidth: 1,
    borderTopColor: Palette.border
  },
  listLeft: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  listRight: {
    flexShrink: 0,
    alignItems: 'flex-end',
    gap: 4
  },
  rowTitle: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary
  },
  rowSub: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  rowAmount: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary
  },
  emptyInline: {
    ...Typography.body,
    color: Palette.textSecondary
  }
});
