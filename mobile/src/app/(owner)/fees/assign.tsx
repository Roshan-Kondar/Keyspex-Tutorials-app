import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { AppButton } from '@/components/ui/AppButton';
import { FormField } from '@/components/ui/FormField';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { useFeePlans, useOwnerMutations, useStudents } from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { FeeMode, FeeSourceType } from '@/types/api';
import { formatInrFromPaise, rupeesInputToPaise } from '@/utils/format';

export default function AssignStudentFeeScreen() {
  const params = useLocalSearchParams<{ studentId?: string; studentName?: string }>();
  const router = useRouter();
  const { data: studentsData } = useStudents({ enrollmentStatus: 'ACTIVE' });
  const { data: plans } = useFeePlans();
  const { assignStudentFee } = useOwnerMutations();

  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const studentId = params.studentId ?? selectedStudentId ?? studentsData?.items[0]?.id ?? '';
  const [sourceType, setSourceType] = useState<FeeSourceType>('STANDARD_PLAN');
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const feePlanId = selectedPlanId ?? plans?.[0]?.id ?? '';
  const [customTitle, setCustomTitle] = useState('');
  const [customRupees, setCustomRupees] = useState('');
  const [paymentMode, setPaymentMode] = useState<FeeMode>('FULL');
  const [dueDateStr, setDueDateStr] = useState(() =>
    new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const [installmentCount, setInstallmentCount] = useState<'2' | '3' | '4'>('2');

  const selectedPlan = plans?.find((p) => p.id === feePlanId);
  const resolvedTotalPaise =
    sourceType === 'STANDARD_PLAN'
      ? selectedPlan?.amountPaise ?? 0
      : rupeesInputToPaise(customRupees) ?? 0;

  const buildEqualInstallments = (totalPaise: number, count: number) => {
    const base = Math.floor(totalPaise / count);
    const remainder = totalPaise - base * count;
    const baseDate = new Date();
    return Array.from({ length: count }).map((_, idx) => {
      const d = new Date(baseDate);
      d.setMonth(d.getMonth() + idx + 1);
      return {
        label: `Installment ${idx + 1}`,
        dueDate: d.toISOString(),
        amountPaise: idx === count - 1 ? base + remainder : base
      };
    });
  };

  const handleAssign = async () => {
    if (!studentId) {
      Alert.alert('Student Required', 'Select a student first.');
      return;
    }
    if (resolvedTotalPaise <= 0) {
      Alert.alert('Amount Required', 'Select a fee plan or enter a valid custom INR amount.');
      return;
    }

    try {
      await assignStudentFee.mutateAsync({
        studentId,
        body: {
          sourceType,
          feePlanId: sourceType === 'STANDARD_PLAN' ? feePlanId : undefined,
          title: sourceType === 'CUSTOM' ? customTitle.trim() : undefined,
          totalAmountPaise: sourceType === 'CUSTOM' ? resolvedTotalPaise : undefined,
          paymentMode,
          dueDate: paymentMode === 'FULL' ? new Date(dueDateStr).toISOString() : undefined,
          installments:
            paymentMode === 'INSTALLMENT'
              ? buildEqualInstallments(resolvedTotalPaise, Number(installmentCount))
              : undefined
        }
      });
      Alert.alert('Fee Assigned', 'Student fee schedule saved.');
      router.back();
    } catch (err) {
      Alert.alert('Assignment Failed', getErrorMessage(err));
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <SurfaceCard style={styles.card}>
          <Text style={styles.sectionTitle}>1. Student</Text>
          {params.studentName ? (
            <Text style={styles.selectedName}>{params.studentName}</Text>
          ) : (
            <View style={styles.chipWrap}>
              {(studentsData?.items ?? []).slice(0, 15).map((st) => (
                <TouchableOpacity
                  key={st.id}
                  onPress={() => setSelectedStudentId(st.id)}
                  style={[styles.chip, studentId === st.id && styles.chipActive]}
                >
                  <Text style={[styles.chipText, studentId === st.id && styles.chipTextActive]}>
                    {st.fullName} ({st.studentCode})
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </SurfaceCard>

        <SurfaceCard style={styles.card}>
          <Text style={styles.sectionTitle}>2. Fee Structure</Text>
          <View style={styles.chipWrap}>
            {(['STANDARD_PLAN', 'CUSTOM'] as const).map((src) => (
              <TouchableOpacity
                key={src}
                onPress={() => setSourceType(src)}
                style={[styles.chip, sourceType === src && styles.chipActive]}
              >
                <Text style={[styles.chipText, sourceType === src && styles.chipTextActive]}>
                  {src === 'STANDARD_PLAN' ? 'Standard Fee Plan' : 'Custom Student Fee'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {sourceType === 'STANDARD_PLAN' ? (
            <View style={styles.chipWrap}>
              {(plans ?? []).map((p) => (
                <TouchableOpacity
                  key={p.id}
                  onPress={() => setSelectedPlanId(p.id)}
                  style={[styles.chip, feePlanId === p.id && styles.chipActive]}
                >
                  <Text style={[styles.chipText, feePlanId === p.id && styles.chipTextActive]}>
                    {p.name} ({formatInrFromPaise(p.amountPaise, p.currency)})
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : (
            <>
              <FormField
                label="Custom Fee Title"
                required
                value={customTitle}
                onChangeText={setCustomTitle}
                placeholder="Scholarship / Custom Batch Fee"
              />
              <FormField
                label="Total Amount (INR ₹)"
                required
                value={customRupees}
                onChangeText={setCustomRupees}
                keyboardType="decimal-pad"
                placeholder="10000"
              />
            </>
          )}
        </SurfaceCard>

        <SurfaceCard style={styles.card}>
          <Text style={styles.sectionTitle}>3. Payment Mode</Text>
          <View style={styles.chipWrap}>
            {(['FULL', 'INSTALLMENT'] as const).map((m) => (
              <TouchableOpacity
                key={m}
                onPress={() => setPaymentMode(m)}
                style={[styles.chip, paymentMode === m && styles.chipActive]}
              >
                <Text style={[styles.chipText, paymentMode === m && styles.chipTextActive]}>
                  {m === 'FULL' ? 'One-Time Full' : 'Installment Schedule'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {paymentMode === 'FULL' ? (
            <FormField
              label="Due Date (YYYY-MM-DD)"
              value={dueDateStr}
              onChangeText={setDueDateStr}
              placeholder="2026-07-15"
            />
          ) : (
            <>
              <Text style={styles.label}>Number of Monthly Installments</Text>
              <View style={styles.chipWrap}>
                {(['2', '3', '4'] as const).map((n) => (
                  <TouchableOpacity
                    key={n}
                    onPress={() => setInstallmentCount(n)}
                    style={[styles.chip, installmentCount === n && styles.chipActive]}
                  >
                    <Text
                      style={[styles.chipText, installmentCount === n && styles.chipTextActive]}
                    >
                      {n} Installments
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {resolvedTotalPaise > 0 ? (
                <Text style={styles.previewText}>
                  Each installment ~
                  {formatInrFromPaise(Math.floor(resolvedTotalPaise / Number(installmentCount)))}{' '}
                  (exact paise sum verified by server)
                </Text>
              ) : null}
            </>
          )}
        </SurfaceCard>

        <AppButton
          label="Assign Fee to Student"
          onPress={() => void handleAssign()}
          loading={assignStudentFee.isPending}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Palette.background },
  container: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxxl },
  card: { gap: Spacing.md },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  selectedName: { ...Typography.bodyStrong, color: Palette.primaryBlue },
  label: { ...Typography.caption, color: Palette.textPrimary, fontWeight: '600' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.border
  },
  chipActive: { backgroundColor: Palette.primaryBlue, borderColor: Palette.deepBlue },
  chipText: { ...Typography.caption, color: Palette.textPrimary, fontWeight: '600' },
  chipTextActive: { color: Palette.white },
  previewText: { ...Typography.caption, color: Palette.textSecondary }
});
