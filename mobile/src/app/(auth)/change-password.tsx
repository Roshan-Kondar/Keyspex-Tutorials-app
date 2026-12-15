import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { KeyRound, ShieldAlert } from 'lucide-react-native';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';
import { AppButton } from '@/components/ui/AppButton';
import { FormField } from '@/components/ui/FormField';
import { GlassCard } from '@/components/ui/GlassCard';
import { getErrorMessage } from '@/lib/apiClient';
import { credentialStorage } from '@/lib/storage';
import { ownerApi } from '@/services/ownerApi';
import { getPortalHomeRoute, useAuthStore } from '@/store/authStore';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters'),
    confirmPassword: z.string().min(1, 'Please confirm your new password')
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword']
  });

type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

export default function ChangePasswordScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const setSession = useAuthStore((s) => s.setSession);
  const clearSession = useAuthStore((s) => s.clearSession);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' }
  });

  const onSubmit = async (values: ChangePasswordValues) => {
    setServerError(null);
    try {
      const result = await ownerApi.changePassword(values.currentPassword, values.newPassword);
      await credentialStorage.saveTokens(result.accessToken, result.refreshToken);
      setSession(result.user);
      router.replace(getPortalHomeRoute(result.user.role));
    } catch (err) {
      setServerError(getErrorMessage(err, 'Could not update password'));
    }
  };

  const handleSignOut = async () => {
    await credentialStorage.clearTokens();
    clearSession();
    router.replace('/(auth)/login');
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View pointerEvents="none" style={styles.decorLayer}>
        <View style={styles.topDecorCircleBlue} />
        <View style={styles.topDecorCircleOrange} />
      </View>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.innerColumn}>
            <GlassCard style={styles.card}>
            <View style={styles.pill}>
              <ShieldAlert size={14} color={Palette.deepOrange} />
              <Text style={styles.pillText}>Security Check</Text>
            </View>
            <Text style={styles.title}>Set Your New Password</Text>
            <Text style={styles.subtitle}>
              {user?.mustChangePassword
                ? 'Please replace your temporary password before continuing.'
                : 'Choose a strong password of at least 8 characters.'}
            </Text>

            {serverError ? (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <Text style={styles.errorText}>{serverError}</Text>
              </View>
            ) : null}

            <View style={styles.fields}>
              <Controller
                control={control}
                name="currentPassword"
                render={({ field: { value, onChange, onBlur } }) => (
                  <FormField
                    label="Current / Temporary Password"
                    required
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    secureTextEntry
                    autoCapitalize="none"
                    error={errors.currentPassword?.message}
                  />
                )}
              />
              <Controller
                control={control}
                name="newPassword"
                render={({ field: { value, onChange, onBlur } }) => (
                  <FormField
                    label="New Password"
                    required
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    secureTextEntry
                    autoCapitalize="none"
                    error={errors.newPassword?.message}
                  />
                )}
              />
              <Controller
                control={control}
                name="confirmPassword"
                render={({ field: { value, onChange, onBlur } }) => (
                  <FormField
                    label="Confirm New Password"
                    required
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    secureTextEntry
                    autoCapitalize="none"
                    error={errors.confirmPassword?.message}
                  />
                )}
              />
            </View>

            <AppButton
              label="Update Password & Continue"
              loading={isSubmitting}
              icon={<KeyRound size={16} color={Palette.white} />}
              onPress={handleSubmit(onSubmit)}
              style={styles.submitBtn}
            />
            <AppButton label="Back to Sign In" variant="ghost" onPress={() => void handleSignOut()} />
            </GlassCard>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.background },
  flex: { flex: 1, width: '100%' },
  decorLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden'
  },
  topDecorCircleBlue: {
    position: 'absolute',
    top: -60,
    right: -40,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(23, 105, 210, 0.12)'
  },
  topDecorCircleOrange: {
    position: 'absolute',
    top: 40,
    left: -50,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255, 150, 56, 0.16)'
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.xl
  },
  innerColumn: {
    width: '100%'
  },
  card: { borderRadius: Radii.xl, gap: Spacing.md },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: Palette.softOrange,
    borderWidth: 1,
    borderColor: Palette.orangeBorder,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4
  },
  pillText: { ...Typography.micro, color: Palette.deepOrange },
  title: { ...Typography.title, color: Palette.textPrimary },
  subtitle: { ...Typography.body, color: Palette.textSecondary },
  errorBanner: {
    backgroundColor: Palette.errorSoft,
    borderWidth: 1,
    borderColor: '#F5B8B8',
    borderRadius: Radii.md,
    padding: Spacing.md
  },
  errorText: { ...Typography.caption, color: Palette.error },
  fields: { gap: Spacing.md },
  submitBtn: { marginTop: Spacing.sm }
});
