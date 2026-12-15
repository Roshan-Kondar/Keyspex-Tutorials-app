import { useLocalSearchParams, useRouter } from 'expo-router';
import { Bell, CreditCard, KeyRound, Phone, Plus, RotateCcw, Share2 } from 'lucide-react-native';
import React, { useState } from 'react';
import { Alert, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AppButton } from '@/components/ui/AppButton';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useOwnerMutations, useStudentDetail } from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { ownerApi } from '@/services/ownerApi';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type {
  ParentCredentialsResult,
  StudentCredentialsResult
} from '@/types/api';
import { formatDateShort, formatInrFromPaise } from '@/utils/format';

type CredentialNotice =
  | StudentCredentialsResult['temporaryCredentialNotice']
  | ParentCredentialsResult['temporaryCredentialNotice'];

interface PortalCredentialCardProps {
  title: string;
  loginLabel: string;
  extraMeta?: string;
  provisioned: boolean;
  mustChangePassword: boolean;
  roleLabel: string;
  notice: CredentialNotice | null;
  isPending: boolean;
  onIssue: (sendVia: 'NONE' | 'SMS') => void;
}

function PortalCredentialCard({
  title,
  loginLabel,
  extraMeta,
  provisioned,
  mustChangePassword,
  roleLabel,
  notice,
  isPending,
  onIssue
}: PortalCredentialCardProps) {
  return (
    <SurfaceCard style={styles.card}>
      <View style={styles.feeTop}>
        <View style={styles.feeTitleCol}>
          <Text style={styles.sectionTitle}>{title}</Text>
          <Text style={styles.subInfo}>Login ID: {loginLabel}</Text>
          {extraMeta ? <Text style={styles.feeMeta}>{extraMeta}</Text> : null}
        </View>
        <StatusBadge
          label={!provisioned ? 'NOT SET' : mustChangePassword ? 'TEMP PASSWORD' : 'ACTIVE'}
          tone={!provisioned ? 'neutral' : mustChangePassword ? 'warning' : 'success'}
        />
      </View>

      {notice ? (
        <View style={styles.credBox}>
          <Text style={styles.credTitle}>One-Time Credentials (Save or Share Now)</Text>
          <Text selectable style={styles.credLine}>
            Login ID: {notice.loginId}
          </Text>
          <Text selectable style={styles.credLine}>
            Temp Password: {notice.temporaryPassword}
          </Text>
          <Text style={styles.credHint}>
            {roleLabel} will be asked to set a new password on first login.
            {notice.deliveryChannel !== 'NONE'
              ? ` Delivery: ${notice.deliveryChannel} (${notice.deliveryStatus}).`
              : ''}
          </Text>
          <AppButton
            label="Share Credentials"
            variant="secondary"
            icon={<Share2 size={14} color={Palette.primaryBlue} />}
            onPress={() =>
              void Share.share({
                message: `Keyspex Tutorials ${roleLabel} Login\nLogin ID: ${notice.loginId}\nTemporary Password: ${notice.temporaryPassword}\nPlease change your password after signing in.`
              })
            }
            style={styles.inlineBtn}
          />
        </View>
      ) : null}

      <View style={styles.feeActions}>
        <AppButton
          label={provisioned ? 'Reset Password' : 'Generate Login'}
          variant="primary"
          icon={<KeyRound size={14} color={Palette.white} />}
          loading={isPending}
          onPress={() => onIssue('NONE')}
          style={styles.flexBtn}
        />
        <AppButton
          label="Generate + SMS"
          variant="secondary"
          loading={isPending}
          onPress={() => onIssue('SMS')}
          style={styles.flexBtn}
        />
      </View>
    </SurfaceCard>
  );
}

export default function StudentDetailScreen() {
  const { studentId } = useLocalSearchParams<{ studentId: string }>();
  const router = useRouter();
  const { data, isLoading, isError, error, refetch } = useStudentDetail(studentId ?? '');
  const { reversePayment, issueStudentCredentials, issueParentCredentials } = useOwnerMutations();
  const [remindingFeeId, setRemindingFeeId] = useState<string | null>(null);
  const [issuedNotice, setIssuedNotice] = useState<CredentialNotice | null>(null);
  const [issuedParentNotice, setIssuedParentNotice] = useState<CredentialNotice | null>(null);

  const handleIssueCredentials = (sendVia: 'NONE' | 'SMS') => {
    if (!studentId) return;
    const alreadyProvisioned = data?.student.credentialStatus?.provisioned;
    const execute = () => {
      void issueStudentCredentials
        .mutateAsync({ studentId, sendVia })
        .then((res) => {
          setIssuedNotice(res.temporaryCredentialNotice);
        })
        .catch((err) => {
          Alert.alert('Credential Error', getErrorMessage(err));
        });
    };

    if (alreadyProvisioned) {
      Alert.alert(
        'Reset Student Password?',
        'This generates a new temporary password and signs out any active student session.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Reset Password', onPress: execute }
        ]
      );
    } else {
      execute();
    }
  };

  const handleIssueParentCredentials = (sendVia: 'NONE' | 'SMS') => {
    if (!studentId) return;
    const alreadyProvisioned = data?.student.parentCredentialStatus?.provisioned;
    const execute = () => {
      void issueParentCredentials
        .mutateAsync({ studentId, sendVia })
        .then((res) => {
          setIssuedParentNotice(res.temporaryCredentialNotice);
        })
        .catch((err) => {
          Alert.alert('Parent Credential Error', getErrorMessage(err));
        });
    };

    if (alreadyProvisioned) {
      Alert.alert(
        'Reset Parent Password?',
        'This generates a new temporary password for the linked parent account and signs out active parent sessions.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Reset Password', onPress: execute }
        ]
      );
    } else {
      execute();
    }
  };

  const handleReminder = async (studentFeeId: string) => {
    setRemindingFeeId(studentFeeId);
    try {
      const res = await ownerApi.sendPaymentReminder(studentFeeId);
      Alert.alert(
        'UPI Payment Reminder Prepared',
        `${res.note}\n\n${res.upiLink ? `UPI URL:\n${res.upiLink}\n\n` : ''}Logs recorded: ${res.deliveries.length}`
      );
    } catch (err) {
      Alert.alert('Reminder Error', getErrorMessage(err));
    } finally {
      setRemindingFeeId(null);
    }
  };

  const handleReverse = (paymentId: string, receiptNumber: string) => {
    Alert.alert(
      'Reverse Payment Entry?',
      `This appends an immutable reversal entry against ${receiptNumber} and restores the student's due balance. Completed records are never deleted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Record Reversal',
          style: 'destructive',
          onPress: () => {
            void reversePayment
              .mutateAsync({
                paymentId,
                reason: 'Owner manual ledger correction / reversal'
              })
              .then(() => {
                Alert.alert('Reversed', 'Reversal entry recorded in payment ledger.');
              })
              .catch((err) => {
                Alert.alert('Reversal Failed', getErrorMessage(err));
              });
          }
        }
      ]
    );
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

  const { student, fees, payments } = data;
  const summary = student.feeSummary;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <GlassCard variant="blue">
        <View style={styles.heroHeader}>
          <View style={styles.heroLeft}>
            <Text style={styles.codeLabel}>{student.studentCode}</Text>
            <Text style={styles.heroName}>{student.fullName}</Text>
            <Text style={styles.heroMeta}>
              {student.branchName ?? 'Branch'}
              {student.classBatchName ? ` • ${student.classBatchName}` : ''}
            </Text>
          </View>
          <StatusBadge
            label={student.enrollmentStatus}
            tone={student.enrollmentStatus === 'ACTIVE' ? 'success' : 'neutral'}
          />
        </View>

        <View style={styles.feeMetricsRow}>
          <View style={styles.metricCell}>
            <Text style={styles.metricLabel}>Total Fee</Text>
            <Text style={styles.metricVal}>
              {formatInrFromPaise(summary?.totalPayablePaise ?? 0)}
            </Text>
          </View>
          <View style={styles.metricCell}>
            <Text style={styles.metricLabel}>Paid</Text>
            <Text style={styles.metricVal}>
              {formatInrFromPaise(summary?.totalPaidPaise ?? 0)}
            </Text>
          </View>
          <View style={styles.metricCell}>
            <Text style={styles.metricLabel}>Outstanding</Text>
            <Text style={[styles.metricVal, { color: '#FFE0B8' }]}>
              {formatInrFromPaise(summary?.outstandingPaise ?? 0)}
            </Text>
          </View>
        </View>
      </GlassCard>

      <SurfaceCard style={styles.card}>
        <Text style={styles.sectionTitle}>Contact & Guardian</Text>
        <View style={styles.infoRow}>
          <Phone size={15} color={Palette.primaryBlue} />
          <Text style={styles.infoText}>Student: {student.phone}</Text>
        </View>
        {student.email ? <Text style={styles.subInfo}>Email: {student.email}</Text> : null}
        <Text style={styles.subInfo}>
          Guardian: {student.guardianName} ({student.guardianPhone})
          {student.guardianRelation ? ` • ${student.guardianRelation}` : ''}
        </Text>
        <Text style={styles.subInfo}>Admitted: {formatDateShort(student.admissionDate)}</Text>
      </SurfaceCard>

      <PortalCredentialCard
        title="Student Portal Access"
        loginLabel={student.credentialStatus?.loginId ?? student.studentCode}
        provisioned={Boolean(student.credentialStatus?.provisioned)}
        mustChangePassword={Boolean(student.credentialStatus?.mustChangePassword)}
        roleLabel="Student"
        notice={issuedNotice}
        isPending={issueStudentCredentials.isPending}
        onIssue={handleIssueCredentials}
      />

      <PortalCredentialCard
        title="Parent Portal Access"
        loginLabel={student.parentCredentialStatus?.loginId ?? 'Auto-generated on issue'}
        extraMeta={
          student.parentCredentialStatus?.provisioned
            ? `Linked to ${student.parentCredentialStatus.linkedChildrenCount} ${
                student.parentCredentialStatus.linkedChildrenCount === 1 ? 'child' : 'children'
              } (${student.guardianPhone})`
            : `Guardian: ${student.guardianName} (${student.guardianPhone})`
        }
        provisioned={Boolean(student.parentCredentialStatus?.provisioned)}
        mustChangePassword={Boolean(student.parentCredentialStatus?.mustChangePassword)}
        roleLabel="Parent"
        notice={issuedParentNotice}
        isPending={issueParentCredentials.isPending}
        onIssue={handleIssueParentCredentials}
      />

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Fee Obligations</Text>
        <AppButton
          label="Assign Fee"
          variant="primary"
          icon={<Plus size={14} color={Palette.white} />}
          onPress={() =>
            router.push({
              pathname: '/(owner)/fees/assign',
              params: {
                studentId: student.id,
                studentName: student.fullName,
                branchId: student.branchId
              }
            })
          }
          style={styles.inlineBtn}
        />
      </View>

      {fees.length === 0 ? (
        <SurfaceCard>
          <Text style={styles.emptyText}>No fee structures assigned to this student yet.</Text>
        </SurfaceCard>
      ) : (
        fees.map((fee) => (
          <SurfaceCard key={fee.id} style={styles.card}>
            <View style={styles.feeTop}>
              <View style={styles.feeTitleCol}>
                <Text style={styles.feeTitle}>{fee.title}</Text>
                <Text style={styles.feeMeta}>
                  {fee.sourceType === 'STANDARD_PLAN' ? 'Standard Plan' : 'Custom Fee'} •{' '}
                  {fee.paymentMode}
                </Text>
              </View>
              <StatusBadge
                label={
                  fee.outstandingPaise === 0
                    ? 'PAID'
                    : fee.overduePaise > 0
                      ? 'OVERDUE'
                      : fee.paidAmountPaise > 0
                        ? 'PARTIAL'
                        : 'PENDING'
                }
                tone={
                  fee.outstandingPaise === 0
                    ? 'success'
                    : fee.overduePaise > 0
                      ? 'error'
                      : fee.paidAmountPaise > 0
                        ? 'info'
                        : 'warning'
                }
              />
            </View>

            <Text style={styles.balanceLine}>
              Paid {formatInrFromPaise(fee.paidAmountPaise, fee.currency)} of{' '}
              {formatInrFromPaise(fee.totalAmountPaise, fee.currency)} • Balance{' '}
              <Text style={{ fontWeight: '700', color: Palette.deepOrange }}>
                {formatInrFromPaise(fee.outstandingPaise, fee.currency)}
              </Text>
            </Text>

            {fee.installments.length > 0 ? (
              <View style={styles.instBox}>
                {fee.installments.map((inst) => (
                  <View key={inst.id} style={styles.instRow}>
                    <Text style={styles.instLabel}>
                      {inst.label} ({formatDateShort(inst.dueDate)})
                    </Text>
                    <Text style={styles.instAmt}>
                      {formatInrFromPaise(inst.paidPaise)} / {formatInrFromPaise(inst.amountPaise)}{' '}
                      [{inst.status}]
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {fee.outstandingPaise > 0 ? (
              <View style={styles.feeActions}>
                <AppButton
                  label="Record Payment"
                  variant="primary"
                  icon={<CreditCard size={14} color={Palette.white} />}
                  onPress={() =>
                    router.push({
                      pathname: '/(owner)/fees/record-payment',
                      params: {
                        studentFeeId: fee.id,
                        studentName: student.fullName,
                        outstandingPaise: String(fee.outstandingPaise)
                      }
                    })
                  }
                  style={styles.flexBtn}
                />
                <AppButton
                  label="UPI Reminder"
                  variant="orange"
                  loading={remindingFeeId === fee.id}
                  icon={<Bell size={14} color={Palette.white} />}
                  onPress={() => {
                    void handleReminder(fee.id);
                  }}
                  style={styles.flexBtn}
                />
              </View>
            ) : null}
          </SurfaceCard>
        ))
      )}

      <Text style={styles.sectionTitle}>Payment Ledger</Text>
      {payments.length === 0 ? (
        <SurfaceCard>
          <Text style={styles.emptyText}>No payments recorded for this student yet.</Text>
        </SurfaceCard>
      ) : (
        <SurfaceCard style={styles.ledgerCard}>
          {payments.map((p, idx) => (
            <View key={p.id} style={[styles.ledgerRow, idx > 0 && styles.rowBorder]}>
              <View style={styles.ledgerLeft}>
                <Text style={styles.ledgerTitle}>
                  {p.receiptNumber} • {p.method}
                </Text>
                <Text style={styles.ledgerSub}>
                  {formatDateShort(p.paidAt)}
                  {p.notes ? ` • ${p.notes}` : ''}
                </Text>
              </View>
              <View style={styles.ledgerRight}>
                <Text
                  style={[
                    styles.ledgerAmt,
                    p.entryType === 'REVERSAL' && { color: Palette.error }
                  ]}
                >
                  {p.entryType === 'REVERSAL' ? '−' : '+'}
                  {formatInrFromPaise(p.amountPaise, p.currency)}
                </Text>
                {p.entryType === 'PAYMENT' && !p.isReversed ? (
                  <TouchableOpacity
                    onPress={() => handleReverse(p.id, p.receiptNumber)}
                    style={styles.reverseLink}
                  >
                    <RotateCcw size={12} color={Palette.error} />
                    <Text style={styles.reverseText}>Reverse</Text>
                  </TouchableOpacity>
                ) : p.isReversed ? (
                  <Text style={styles.reversedLabel}>Reversed</Text>
                ) : null}
              </View>
            </View>
          ))}
        </SurfaceCard>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { flex: 1, backgroundColor: Palette.background, padding: Spacing.lg },
  container: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxxl, backgroundColor: Palette.background },
  heroHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.sm },
  heroLeft: { flex: 1, gap: 2 },
  codeLabel: { ...Typography.micro, color: 'rgba(255,255,255,0.8)' },
  heroName: { ...Typography.title, color: Palette.white },
  heroMeta: { ...Typography.caption, color: 'rgba(255,255,255,0.85)' },
  feeMetricsRow: {
    flexDirection: 'row',
    marginTop: Spacing.lg,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)',
    gap: Spacing.sm
  },
  metricCell: { flex: 1 },
  metricLabel: { ...Typography.caption, color: 'rgba(255,255,255,0.8)' },
  metricVal: { ...Typography.bodyStrong, color: Palette.white, marginTop: 2 },
  card: { gap: Spacing.sm },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  inlineBtn: { minHeight: 36, paddingHorizontal: Spacing.md },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  infoText: { ...Typography.bodyStrong, color: Palette.textPrimary },
  subInfo: { ...Typography.body, color: Palette.textSecondary },
  credBox: {
    backgroundColor: Palette.softOrange,
    borderWidth: 1,
    borderColor: Palette.orangeBorder,
    borderRadius: Radii.md,
    padding: Spacing.md,
    gap: 4
  },
  credTitle: { ...Typography.caption, color: Palette.deepOrange, fontWeight: '700' },
  credLine: { ...Typography.bodyStrong, color: Palette.deepBlue },
  credHint: { ...Typography.caption, color: Palette.textSecondary, marginTop: 2 },
  emptyText: { ...Typography.body, color: Palette.textSecondary },
  feeTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.sm },
  feeTitleCol: { flex: 1, gap: 2 },
  feeTitle: { ...Typography.bodyStrong, color: Palette.textPrimary },
  feeMeta: { ...Typography.caption, color: Palette.textSecondary },
  balanceLine: { ...Typography.body, color: Palette.textPrimary },
  instBox: {
    backgroundColor: Palette.background,
    borderRadius: Radii.md,
    padding: Spacing.sm,
    gap: 6
  },
  instRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm },
  instLabel: { ...Typography.caption, color: Palette.textSecondary, flex: 1 },
  instAmt: { ...Typography.caption, color: Palette.textPrimary, fontWeight: '600' },
  feeActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  flexBtn: { flex: 1, minHeight: 40 },
  ledgerCard: { paddingVertical: Spacing.xs },
  ledgerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: Spacing.md },
  rowBorder: { borderTopWidth: 1, borderTopColor: Palette.border },
  ledgerLeft: { flex: 1, gap: 2 },
  ledgerTitle: { ...Typography.bodyStrong, color: Palette.textPrimary },
  ledgerSub: { ...Typography.caption, color: Palette.textSecondary },
  ledgerRight: { alignItems: 'flex-end', gap: 4 },
  ledgerAmt: { ...Typography.bodyStrong, color: Palette.success },
  reverseLink: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  reverseText: { ...Typography.micro, color: Palette.error },
  reversedLabel: { ...Typography.micro, color: Palette.textSecondary }
});