import { useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle2 } from 'lucide-react-native';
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
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { useOwnerMutations } from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { PaymentMethod } from '@/types/api';
import { formatInrFromPaise, rupeesInputToPaise } from '@/utils/format';

const METHODS: PaymentMethod[] = ['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'OTHER'];

export default function RecordPaymentScreen() {
  const params = useLocalSearchParams<{
    studentFeeId: string;
    studentName?: string;
    outstandingPaise?: string;
  }>();
  const router = useRouter();
  const { recordPayment } = useOwnerMutations();

  const maxPaise = Number.parseInt(params.outstandingPaise ?? '0', 10) || 0;
  const [amountRupees, setAmountRupees] = useState(maxPaise > 0 ? String(maxPaise / 100) : '');
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');

  const handleRecord = async () => {
    if (!params.studentFeeId) {
      Alert.alert('Missing Fee', 'Select a student fee first.');
      return;
    }
    const amountPaise = rupeesInputToPaise(amountRupees);
    if (!amountPaise || amountPaise <= 0) {
      Alert.alert('Invalid Amount', 'Enter a valid positive INR amount.');
      return;
    }
    if (maxPaise > 0 && amountPaise > maxPaise) {
      Alert.alert(
        'Overpayment Blocked',
        `Amount exceeds remaining balance of ${formatInrFromPaise(maxPaise)}.`
      );
      return;
    }

    try {
      const payment = await recordPayment.mutateAsync({
        studentFeeId: params.studentFeeId,
        amountPaise,
        method,
        referenceNumber: referenceNumber.trim() || undefined,
        notes: notes.trim() || undefined
      });
      Alert.alert(
        'Payment Recorded',
        `Receipt: ${payment.receiptNumber}\nAmount: ${formatInrFromPaise(payment.amountPaise, payment.currency)}`
      );
      router.back();
    } catch (err) {
      Alert.alert('Payment Failed', getErrorMessage(err));
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <GlassCard variant="blue">
          <Text style={styles.heroLabel}>RECORD VERIFIED PAYMENT</Text>
          <Text style={styles.heroTitle}>{params.studentName ?? 'Student Fee'}</Text>
          {maxPaise > 0 ? (
            <Text style={styles.heroBalance}>
              Remaining Balance: {formatInrFromPaise(maxPaise)}
            </Text>
          ) : null}
        </GlassCard>

        <SurfaceCard style={styles.card}>
          <FormField
            label="Payment Amount (INR ₹)"
            required
            value={amountRupees}
            onChangeText={setAmountRupees}
            keyboardType="decimal-pad"
            placeholder="5000"
          />

          <Text style={styles.label}>Payment Method *</Text>
          <View style={styles.chipWrap}>
            {METHODS.map((m) => (
              <TouchableOpacity
                key={m}
                onPress={() => setMethod(m)}
                style={[styles.chip, method === m && styles.chipActive]}
              >
                <Text style={[styles.chipText, method === m && styles.chipTextActive]}>
                  {m.replace('_', ' ')}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <FormField
            label="Reference / UTR / Cheque No. (Optional)"
            value={referenceNumber}
            onChangeText={setReferenceNumber}
            placeholder="UTR409123456"
          />
          <FormField
            label="Notes (Optional)"
            value={notes}
            onChangeText={setNotes}
            multiline
            placeholder="Verified against bank statement"
          />
        </SurfaceCard>

        <AppButton
          label="Confirm & Issue Receipt"
          icon={<CheckCircle2 size={16} color={Palette.white} />}
          onPress={() => void handleRecord()}
          loading={recordPayment.isPending}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Palette.background },
  container: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxxl },
  heroLabel: { ...Typography.micro, color: 'rgba(255,255,255,0.85)', letterSpacing: 0.6 },
  heroTitle: { ...Typography.title, color: Palette.white, marginTop: 4 },
  heroBalance: { ...Typography.bodyStrong, color: '#FFE0B8', marginTop: 6 },
  card: { gap: Spacing.md },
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
  chipTextActive: { color: Palette.white }
});
