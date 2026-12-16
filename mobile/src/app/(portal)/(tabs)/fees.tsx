import { Redirect } from 'expo-router';
import * as Linking from 'expo-linking';
import { CreditCard, ExternalLink, Receipt, Share2, X } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { PortalHeader } from '@/components/portal/PortalHeader';
import { PortalScreenState } from '@/components/portal/PortalScreenState';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { AppButton } from '@/components/ui/AppButton';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import {
  usePortalFees,
  usePortalPaymentReceipt,
  usePortalSession
} from '@/hooks/usePortalData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import { formatDateShort, formatInrFromPaise } from '@/utils/format';

export default function PortalFeesScreen() {
  const insets = useSafeAreaInsets();
  const { canPayFees } = usePortalSession();
  const { data, isLoading, isError, error, refetch, isRefetching } = usePortalFees();
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(null);
  const receiptQuery = usePortalPaymentReceipt(selectedPaymentId);

  if (!canPayFees) {
    return <Redirect href="/(portal)/(tabs)" />;
  }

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

  const handleShareReceipt = async () => {
    const r = receiptQuery.data;
    if (!r) return;
    const text = [
      `${r.institute.name} — Payment Receipt`,
      `Receipt No: ${r.receiptNumber}`,
      `Student: ${r.student.fullName} (${r.student.studentCode})`,
      `Fee: ${r.feeTitle}${r.installmentLabel ? ` (${r.installmentLabel})` : ''}`,
      `Amount Paid: ${formatInrFromPaise(r.amountPaise, r.currency)}`,
      `Method: ${r.method}${r.referenceNumber ? ` • Ref: ${r.referenceNumber}` : ''}`,
      `Paid On: ${formatDateShort(r.paidAt)}`,
      `Branch: ${r.branch.name} (${r.branch.code})`,
      r.isReversed ? 'Status: REVERSED' : 'Status: VERIFIED'
    ].join('\n');

    await Share.share({ message: text });
  };

  return (
    <PortalScreenState
      title="Fees"
      isLoading={isLoading}
      isError={isError}
      error={error}
      hasData={Boolean(data)}
      onRetry={() => void refetch()}
    >
      {data ? (
        <SafeAreaView style={styles.safeArea} edges={['top']}>
          <View pointerEvents="none" style={styles.orbBlue} />
          <ScrollView
            contentContainerStyle={[
              styles.content,
              { paddingBottom: 108 + insets.bottom }
            ]}
            refreshControl={
              <RefreshControl
                refreshing={isRefetching}
                onRefresh={() => void refetch()}
                tintColor={Palette.primaryBlue}
              />
            }
          >
            <PortalHeader title="Fees" />

            <GlassCard variant="blue">
              <View style={styles.heroPill}>
                <CreditCard size={14} color={Palette.white} />
                <Text style={styles.heroPillText}>Fee Summary</Text>
              </View>

              <View style={styles.metricsRow}>
                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>Total Fee</Text>
                  <Text style={styles.metricVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                    {formatInrFromPaise(data.summary.totalPayablePaise, data.summary.currency)}
                  </Text>
                </View>
                <View style={styles.metricCell}>
                  <Text style={styles.metricLabel}>Paid</Text>
                  <Text style={styles.metricVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                    {formatInrFromPaise(data.summary.totalPaidPaise, data.summary.currency)}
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
                    {formatInrFromPaise(data.summary.outstandingPaise, data.summary.currency)}
                  </Text>
                </View>
              </View>

              {data.summary.overduePaise > 0 ? (
                <Text style={styles.overdueBanner}>
                  Overdue now: {formatInrFromPaise(data.summary.overduePaise, data.summary.currency)}
                </Text>
              ) : null}
            </GlassCard>

            {data.summary.outstandingPaise > 0 && data.summary.primaryUpiLink ? (
              <SurfaceCard style={styles.upiCard}>
                <AppButton
                  label={`Pay ${formatInrFromPaise(data.summary.outstandingPaise, data.summary.currency)} via UPI App`}
                  variant="orange"
                  icon={<ExternalLink size={16} color={Palette.white} />}
                  onPress={() => void openUpiApp(data.summary.primaryUpiLink)}
                />
                <Text style={styles.upiNote}>
                  Opens your UPI app to initiate payment. Balance updates after institute verification.
                </Text>
              </SurfaceCard>
            ) : null}

            <Text style={styles.sectionTitle}>Fee Structure & Installments</Text>
            {data.fees.length === 0 ? (
              <EmptyState
                title="No fee records assigned"
                message="Assigned course fees and installment schedules will appear here."
              />
            ) : (
              data.fees.map((fee) => (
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
                            <Text style={styles.instDate}>Due {formatDateShort(inst.dueDate)}</Text>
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
                  ) : fee.dueDate ? (
                    <Text style={styles.feeMeta}>Due Date: {formatDateShort(fee.dueDate)}</Text>
                  ) : null}

                  {fee.outstandingPaise > 0 && fee.upiLink ? (
                    <AppButton
                      label={`Pay ${formatInrFromPaise(fee.outstandingPaise, fee.currency)} via UPI`}
                      variant="secondary"
                      icon={<ExternalLink size={14} color={Palette.primaryBlue} />}
                      onPress={() => void openUpiApp(fee.upiLink)}
                      style={styles.inlinePayBtn}
                    />
                  ) : null}
                </SurfaceCard>
              ))
            )}

            <Text style={styles.sectionTitle}>Payment History & Receipts</Text>
            {data.payments.length === 0 ? (
              <EmptyState
                title="No payments recorded yet"
                message="Verified fee payments and downloadable receipts will appear here."
              />
            ) : (
              <SurfaceCard style={styles.ledgerCard}>
                {data.payments.map((p, idx) => (
                  <AnimatedPressable
                    key={p.id}
                    onPress={() => setSelectedPaymentId(p.id)}
                    style={[styles.ledgerRow, idx > 0 && styles.rowBorder]}
                  >
                    <View style={styles.ledgerIcon}>
                      <Receipt size={16} color={Palette.primaryBlue} />
                    </View>
                    <View style={styles.titleCol}>
                      <Text style={styles.ledgerTitle}>
                        {p.receiptNumber} • {p.method}
                      </Text>
                      <Text style={styles.ledgerSub}>
                        {formatDateShort(p.paidAt)}
                        {p.isReversed ? ' • Reversed' : ' • Tap for receipt'}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.ledgerAmt,
                        p.entryType === 'REVERSAL' && { color: Palette.error }
                      ]}
                    >
                      {p.entryType === 'REVERSAL' ? '−' : '+'}
                      {formatInrFromPaise(p.amountPaise, p.currency)}
                    </Text>
                  </AnimatedPressable>
                ))}
              </SurfaceCard>
            )}
          </ScrollView>

          <Modal
            visible={Boolean(selectedPaymentId)}
            transparent
            animationType="fade"
            onRequestClose={() => setSelectedPaymentId(null)}
          >
            <Pressable style={styles.modalBackdrop} onPress={() => setSelectedPaymentId(null)}>
              <Pressable style={styles.sheetWrap} onPress={(e) => e.stopPropagation()}>
                <SurfaceCard style={styles.receiptCard}>
                  <View style={styles.receiptTop}>
                    <View style={styles.receiptTitleRow}>
                      <Receipt size={18} color={Palette.primaryBlue} />
                      <Text style={styles.receiptTitle}>Payment Receipt</Text>
                    </View>
                    <AnimatedPressable
                      onPress={() => setSelectedPaymentId(null)}
                      accessibilityRole="button"
                      accessibilityLabel="Close receipt"
                    >
                      <X size={20} color={Palette.textSecondary} />
                    </AnimatedPressable>
                  </View>

                  {receiptQuery.isLoading ? (
                    <LoadingSkeleton count={3} />
                  ) : receiptQuery.isError || !receiptQuery.data ? (
                    <ErrorState
                      message={getErrorMessage(receiptQuery.error)}
                      onRetry={() => void receiptQuery.refetch()}
                    />
                  ) : (
                    <View style={styles.receiptBody}>
                      <View style={styles.receiptAmountBox}>
                        <Text style={styles.receiptInstitute}>{receiptQuery.data.institute.name}</Text>
                        <Text style={styles.receiptAmount}>
                          {formatInrFromPaise(
                            receiptQuery.data.amountPaise,
                            receiptQuery.data.currency
                          )}
                        </Text>
                        <StatusBadge
                          label={
                            receiptQuery.data.entryType === 'REVERSAL'
                              ? 'REVERSAL ENTRY'
                              : receiptQuery.data.isReversed
                                ? 'REVERSED'
                                : 'VERIFIED PAYMENT'
                          }
                          tone={
                            receiptQuery.data.entryType === 'REVERSAL' || receiptQuery.data.isReversed
                              ? 'error'
                              : 'success'
                          }
                        />
                      </View>

                      <View style={styles.receiptGrid}>
                        <Text style={styles.receiptRow}>
                          Receipt No:{' '}
                          <Text style={styles.receiptBold}>{receiptQuery.data.receiptNumber}</Text>
                        </Text>
                        <Text style={styles.receiptRow}>
                          Student:{' '}
                          <Text style={styles.receiptBold}>{receiptQuery.data.student.fullName}</Text>{' '}
                          ({receiptQuery.data.student.studentCode})
                        </Text>
                        <Text style={styles.receiptRow}>
                          Fee: <Text style={styles.receiptBold}>{receiptQuery.data.feeTitle}</Text>
                          {receiptQuery.data.installmentLabel
                            ? ` (${receiptQuery.data.installmentLabel})`
                            : ''}
                        </Text>
                        <Text style={styles.receiptRow}>
                          Method: <Text style={styles.receiptBold}>{receiptQuery.data.method}</Text>
                          {receiptQuery.data.referenceNumber
                            ? ` • Ref: ${receiptQuery.data.referenceNumber}`
                            : ''}
                        </Text>
                        <Text style={styles.receiptRow}>
                          Paid On:{' '}
                          <Text style={styles.receiptBold}>
                            {formatDateShort(receiptQuery.data.paidAt)}
                          </Text>
                        </Text>
                        <Text style={styles.receiptRow}>
                          Branch:{' '}
                          <Text style={styles.receiptBold}>{receiptQuery.data.branch.name}</Text>
                        </Text>
                      </View>

                      <AppButton
                        label="Share Receipt"
                        variant="primary"
                        icon={<Share2 size={16} color={Palette.white} />}
                        onPress={() => void handleShareReceipt()}
                      />
                    </View>
                  )}
                </SurfaceCard>
              </Pressable>
            </Pressable>
          </Modal>
        </SafeAreaView>
      ) : null}
    </PortalScreenState>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.background },
  content: { padding: Spacing.lg, paddingBottom: 108, gap: Spacing.md },
  orbBlue: {
    position: 'absolute',
    top: -60,
    right: -40,
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: 'rgba(23, 105, 210, 0.08)'
  },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.18)',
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
  overdueBanner: { ...Typography.caption, color: '#FFD8B3', fontWeight: '700', marginTop: Spacing.sm },
  upiCard: { gap: Spacing.sm, backgroundColor: Palette.softOrange, borderColor: Palette.orangeBorder },
  upiNote: { ...Typography.caption, color: Palette.textSecondary, textAlign: 'center' },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary, marginTop: Spacing.xs },
  card: { gap: Spacing.sm },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.sm },
  titleCol: { flex: 1, minWidth: 0, gap: 2 },
  feeTitle: { ...Typography.bodyStrong, color: Palette.textPrimary },
  feeMeta: { ...Typography.caption, color: Palette.textSecondary },
  instBox: { backgroundColor: Palette.background, borderRadius: Radii.md, padding: Spacing.sm, gap: Spacing.sm },
  instRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  instLabel: { ...Typography.caption, fontWeight: '700', color: Palette.textPrimary },
  instDate: { ...Typography.micro, color: Palette.textSecondary },
  instRight: { alignItems: 'flex-end', flexShrink: 0, gap: 4 },
  instAmt: { ...Typography.caption, color: Palette.deepBlue, fontWeight: '600' },
  inlinePayBtn: { minHeight: 38 },
  ledgerCard: { paddingVertical: Spacing.xs },
  ledgerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.md },
  rowBorder: { borderTopWidth: 1, borderTopColor: Palette.border },
  ledgerIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Palette.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  ledgerTitle: { ...Typography.bodyStrong, color: Palette.textPrimary },
  ledgerSub: { ...Typography.caption, color: Palette.textSecondary },
  ledgerAmt: { ...Typography.bodyStrong, color: Palette.success, flexShrink: 0 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 74, 156, 0.28)',
    justifyContent: 'center',
    padding: Spacing.lg
  },
  sheetWrap: { maxWidth: 460, width: '100%', alignSelf: 'center' },
  receiptCard: { borderRadius: Radii.xl, gap: Spacing.md },
  receiptTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  receiptTitleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  receiptTitle: { ...Typography.title, color: Palette.textPrimary },
  receiptBody: { gap: Spacing.md },
  receiptAmountBox: {
    alignItems: 'center',
    gap: 6,
    backgroundColor: Palette.softBlue,
    padding: Spacing.md,
    borderRadius: Radii.md
  },
  receiptInstitute: { ...Typography.caption, color: Palette.deepBlue, fontWeight: '700' },
  receiptAmount: { ...Typography.hero, color: Palette.textPrimary },
  receiptGrid: { gap: 6 },
  receiptRow: { ...Typography.body, color: Palette.textSecondary },
  receiptBold: { ...Typography.bodyStrong, color: Palette.textPrimary }
});
