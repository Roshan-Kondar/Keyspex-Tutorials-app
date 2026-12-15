import * as Linking from 'expo-linking';
import { CreditCard, ExternalLink, Receipt } from 'lucide-react-native';
import React from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '@/components/ui/AppButton';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useStudentFees } from '@/hooks/useStudentData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import { formatDateShort, formatInrFromPaise } from '@/utils/format';

export default function StudentFeesScreen() {
  const insets = useSafeAreaInsets();
  const { data, isLoading, isError, error, refetch, isRefetching } = useStudentFees();

  const openUpiApp = async (upiLink?: string) => {
    if (!upiLink) {
      Alert.alert('UPI Not Configured', 'Ask your institute to configure a UPI Merchant VPA.');
      return;
    }
    try {
      const supported = await Linking.canOpenURL(upiLink);
      if (!supported) {
        Alert.alert(
          'UPI App Unavailable',
          `Open this UPI link on a device with a UPI app installed:\n\n${upiLink}`
        );
        return;
      }
      await Linking.openURL(upiLink);
    } catch {
      Alert.alert(
        'Could Not Open UPI App',
        `Unable to launch UPI app on this device.\n\nLink: ${upiLink}`
      );
    }
  };

  if (isLoading) {
    return (
      <View style={styles.pad}>
        <LoadingSkeleton count={4} />
      </View>
    );
  }

  if (isError || !data) {
    return (
      <View style={styles.pad}>
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      </View>
    );
  }

  const { summary, fees, payments } = data;

  return (
    <ScrollView
      style={styles.scrollBg}
      contentContainerStyle={[
        styles.container,
        { paddingBottom: Spacing.xxxl + insets.bottom }
      ]}
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={() => void refetch()}
          tintColor={Palette.primaryBlue}
        />
      }
    >
      <GlassCard variant="blue">
        <View style={styles.heroPill}>
          <CreditCard size={14} color={Palette.white} />
          <Text style={styles.heroPillText}>Fee Summary</Text>
        </View>

        <View style={styles.metricsRow}>
          <View style={styles.metricCell}>
            <Text style={styles.metricLabel}>Total Fee</Text>
            <Text style={styles.metricVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {formatInrFromPaise(summary.totalPayablePaise, summary.currency)}
            </Text>
          </View>
          <View style={styles.metricCell}>
            <Text style={styles.metricLabel}>Paid</Text>
            <Text style={styles.metricVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {formatInrFromPaise(summary.totalPaidPaise, summary.currency)}
            </Text>
          </View>
          <View style={styles.metricCell}>
            <Text style={styles.metricLabel}>Balance Due</Text>
            <Text
              style={[styles.metricVal, { color: '#FFE0B8' }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {formatInrFromPaise(summary.outstandingPaise, summary.currency)}
            </Text>
          </View>
        </View>

        {summary.overduePaise > 0 ? (
          <Text style={styles.overdueBanner}>
            Overdue now: {formatInrFromPaise(summary.overduePaise, summary.currency)}
          </Text>
        ) : null}
      </GlassCard>

      {summary.outstandingPaise > 0 && summary.primaryUpiLink ? (
        <SurfaceCard style={styles.upiCard}>
          <AppButton
            label={`Pay ${formatInrFromPaise(summary.outstandingPaise, summary.currency)} via UPI App`}
            variant="orange"
            icon={<ExternalLink size={16} color={Palette.white} />}
            onPress={() => void openUpiApp(summary.primaryUpiLink)}
          />
          <Text style={styles.upiNote}>
            Opens your UPI app to initiate payment. Your fee balance updates after institute
            verification.
          </Text>
        </SurfaceCard>
      ) : null}

      <Text style={styles.sectionTitle}>Fee Structure & Installments</Text>
      {fees.length === 0 ? (
        <EmptyState
          title="No fee records assigned"
          message="Your assigned course fees and installments will appear here."
        />
      ) : (
        fees.map((fee) => (
          <SurfaceCard key={fee.id} style={styles.card}>
            <View style={styles.cardTop}>
              <View style={styles.titleCol}>
                <Text style={styles.feeTitle}>{fee.title}</Text>
                <Text style={styles.feeMeta}>
                  {fee.paymentMode} • Paid{' '}
                  {formatInrFromPaise(fee.paidAmountPaise, fee.currency)} of{' '}
                  {formatInrFromPaise(fee.totalAmountPaise, fee.currency)}
                </Text>
              </View>
              <StatusBadge
                label={fee.status}
                tone={
                  fee.status === 'PAID'
                    ? 'success'
                    : fee.status === 'OVERDUE'
                      ? 'error'
                      : fee.status === 'PARTIAL'
                        ? 'info'
                        : fee.status === 'CANCELLED'
                          ? 'neutral'
                          : 'warning'
                }
              />
            </View>

            {fee.installments.length > 0 ? (
              <View style={styles.instBox}>
                {fee.installments.map((inst) => (
                  <View key={inst.id} style={styles.instRow}>
                    <View style={styles.titleCol}>
                      <Text style={styles.instLabel}>{inst.label}</Text>
                      <Text style={styles.instDue}>Due {formatDateShort(inst.dueDate)}</Text>
                    </View>
                    <View style={styles.instRight}>
                      <Text style={styles.instAmt}>
                        {formatInrFromPaise(inst.paidPaise, fee.currency)} /{' '}
                        {formatInrFromPaise(inst.amountPaise, fee.currency)}
                      </Text>
                      <StatusBadge
                        label={inst.status}
                        tone={
                          inst.status === 'PAID'
                            ? 'success'
                            : inst.status === 'OVERDUE'
                              ? 'error'
                              : inst.status === 'PARTIAL'
                                ? 'info'
                                : 'warning'
                        }
                      />
                    </View>
                  </View>
                ))}
              </View>
            ) : null}

            {fee.outstandingPaise > 0 && fee.upiLink ? (
              <AppButton
                label={`Pay ${formatInrFromPaise(fee.outstandingPaise, fee.currency)} via UPI`}
                variant="secondary"
                icon={<ExternalLink size={14} color={Palette.primaryBlue} />}
                onPress={() => void openUpiApp(fee.upiLink)}
                style={styles.inlineBtn}
              />
            ) : null}
          </SurfaceCard>
        ))
      )}

      <Text style={styles.sectionTitle}>Payment History</Text>
      {payments.length === 0 ? (
        <EmptyState
          title="No payments recorded yet"
          message="Receipts for verified payments will appear here."
        />
      ) : (
        <SurfaceCard style={styles.ledgerCard}>
          {payments.map((p, idx) => (
            <View key={p.id} style={[styles.ledgerRow, idx > 0 && styles.rowBorder]}>
              <View style={styles.ledgerIcon}>
                <Receipt size={16} color={Palette.primaryBlue} />
              </View>
              <View style={styles.titleCol}>
                <Text style={styles.feeTitle}>
                  {p.receiptNumber} • {p.method}
                </Text>
                <Text style={styles.feeMeta}>
                  {formatDateShort(p.paidAt)}
                  {p.notes ? ` • ${p.notes}` : ''}
                </Text>
              </View>
              <View style={styles.instRight}>
                <Text
                  style={[
                    styles.ledgerAmt,
                    p.entryType === 'REVERSAL' && { color: Palette.error }
                  ]}
                >
                  {p.entryType === 'REVERSAL' ? '−' : '+'}
                  {formatInrFromPaise(p.amountPaise, p.currency)}
                </Text>
                {p.isReversed ? <Text style={styles.reversedLabel}>Reversed</Text> : null}
              </View>
            </View>
          ))}
        </SurfaceCard>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollBg: { flex: 1, backgroundColor: Palette.background },
  pad: { flex: 1, backgroundColor: Palette.background, padding: Spacing.lg },
  container: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxxl,
    gap: Spacing.lg
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radii.pill
  },
  heroPillText: { ...Typography.caption, fontWeight: '700', color: Palette.white },
  metricsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)'
  },
  metricCell: { flex: 1, minWidth: 0 },
  metricLabel: { ...Typography.caption, color: 'rgba(255,255,255,0.82)' },
  metricVal: { ...Typography.section, fontSize: 17, fontWeight: '700', color: Palette.white, marginTop: 2 },
  overdueBanner: {
    ...Typography.caption,
    color: '#FFE0B8',
    fontWeight: '700',
    marginTop: Spacing.sm
  },
  upiCard: { gap: Spacing.sm, backgroundColor: Palette.softOrange, borderColor: Palette.orangeBorder },
  upiNote: { ...Typography.caption, color: Palette.textSecondary, textAlign: 'center' },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  card: { gap: Spacing.sm },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.sm },
  titleCol: { flex: 1, minWidth: 0, gap: 2 },
  feeTitle: { ...Typography.bodyStrong, color: Palette.textPrimary },
  feeMeta: { ...Typography.caption, color: Palette.textSecondary },
  instBox: {
    backgroundColor: Palette.background,
    borderRadius: Radii.md,
    padding: Spacing.sm,
    gap: Spacing.sm
  },
  instRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  instLabel: { ...Typography.caption, color: Palette.textPrimary, fontWeight: '600' },
  instDue: { ...Typography.micro, color: Palette.textSecondary },
  instRight: { alignItems: 'flex-end', flexShrink: 0, gap: 4 },
  instAmt: { ...Typography.caption, color: Palette.textPrimary, fontWeight: '700' },
  inlineBtn: { minHeight: 38, marginTop: Spacing.xs },
  ledgerCard: { paddingVertical: Spacing.xs },
  ledgerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.md },
  rowBorder: { borderTopWidth: 1, borderTopColor: Palette.border },
  ledgerIcon: {
    width: 34,
    height: 34,
    borderRadius: Radii.md,
    backgroundColor: Palette.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  ledgerAmt: { ...Typography.bodyStrong, color: Palette.success },
  reversedLabel: { ...Typography.micro, color: Palette.textSecondary }
});
