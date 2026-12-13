import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { GraduationCap, Lock, ShieldCheck } from 'lucide-react-native';
import React, { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';
import { AppButton } from '@/components/ui/AppButton';
import { FormField } from '@/components/ui/FormField';
import { GlassCard } from '@/components/ui/GlassCard';
import {
  checkServerHealth,
  getApiBaseUrl,
  getErrorMessage,
  setApiBaseUrl
} from '@/lib/apiClient';
import { credentialStorage } from '@/lib/storage';
import { ownerApi } from '@/services/ownerApi';
import { useAuthStore } from '@/store/authStore';
import { Brand, Palette, Radii, Spacing, Typography } from '@/theme/tokens';

const loginSchema = z.object({
  email: z.string().trim().pipe(z.email('Enter a valid Owner email address')),
  password: z.string().min(1, 'Password is required')
});

type LoginFormValues = z.infer<typeof loginSchema>;

export default function OwnerLoginScreen() {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverUrlInput, setServerUrlInput] = useState(() => getApiBaseUrl());
  const [healthStatus, setHealthStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingHealth, setTestingHealth] = useState(false);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting }
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' }
  });

  const fillDevCredentials = () => {
    setValue('email', 'owner@keyspex.local', { shouldValidate: true });
    setValue('password', 'OwnerStrongPass!2026', { shouldValidate: true });
  };

  const applyAndTestServer = async () => {
    const normalized = setApiBaseUrl(serverUrlInput);
    setServerUrlInput(normalized);
    setTestingHealth(true);
    setHealthStatus(null);
    try {
      const check = await checkServerHealth();
      setHealthStatus({ ok: check.ok, text: `${check.url} — ${check.message}` });
    } finally {
      setTestingHealth(false);
    }
  };

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    if (__DEV__ && serverUrlInput.trim()) {
      setApiBaseUrl(serverUrlInput);
    }
    try {
      const result = await ownerApi.login(values.email.trim(), values.password);
      if (result.user.role !== 'OWNER') {
        setServerError(
          `Signed in as ${result.user.role}. Only the Class Owner workspace is enabled in this release.`
        );
        return;
      }
      await credentialStorage.saveTokens(result.accessToken, result.refreshToken);
      setSession(result.user);
      router.replace('/(owner)/(tabs)');
    } catch (err) {
      setServerError(getErrorMessage(err, 'Unable to sign in'));
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.topDecorCircleBlue} />
          <View style={styles.topDecorCircleOrange} />

          <View style={styles.brandHeader}>
            <View style={styles.logoBadge}>
              <GraduationCap size={30} color={Palette.white} />
            </View>
            <Text style={styles.brandTitle}>{Brand.name}</Text>
            <Text style={styles.brandSubtitle}>{Brand.tagline}</Text>
          </View>

          <GlassCard style={styles.formCard}>
            <View style={styles.cardHeader}>
              <View style={styles.rolePill}>
                <ShieldCheck size={14} color={Palette.primaryBlue} />
                <Text style={styles.rolePillText}>Class Owner Portal</Text>
              </View>
              <Text style={styles.cardTitle}>Sign in to your institute</Text>
              <Text style={styles.cardSubtitle}>
                Use the Owner credentials provisioned by your Super Admin.
              </Text>
            </View>

            {serverError ? (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <Text style={styles.errorBannerText}>{serverError}</Text>
              </View>
            ) : null}

            <View style={styles.fields}>
              <Controller
                control={control}
                name="email"
                render={({ field: { value, onChange, onBlur } }) => (
                  <FormField
                    label="Owner Email"
                    required
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    placeholder="owner@keyspex.local"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    error={errors.email?.message}
                  />
                )}
              />

              <Controller
                control={control}
                name="password"
                render={({ field: { value, onChange, onBlur } }) => (
                  <FormField
                    label="Password"
                    required
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    placeholder="Enter your password"
                    secureTextEntry
                    autoCapitalize="none"
                    error={errors.password?.message}
                  />
                )}
              />
            </View>

            <AppButton
              label="Sign In"
              onPress={handleSubmit(onSubmit)}
              loading={isSubmitting}
              icon={<Lock size={16} color={Palette.white} />}
              style={styles.submitBtn}
            />

            {__DEV__ ? (
              <View style={styles.devCredBox} testID="dev-credentials-card">
                <View style={styles.devCredHeader}>
                  <Text style={styles.devCredTitle}>Testing & Development Credentials</Text>
                  <Text style={styles.devCredBadge}>DEV ONLY</Text>
                </View>
                <Text style={styles.devCredLine}>
                  ID: <Text style={styles.devCredMono}>owner@keyspex.local</Text>
                </Text>
                <Text style={styles.devCredLine}>
                  Password: <Text style={styles.devCredMono}>OwnerStrongPass!2026</Text>
                </Text>
                <AppButton
                  label="Fill Test Credentials"
                  variant="secondary"
                  onPress={fillDevCredentials}
                  style={styles.fillBtn}
                />

                <View style={styles.devServerBlock}>
                  <FormField
                    label="Dev API Server URL (LAN IP for Android Phone)"
                    value={serverUrlInput}
                    onChangeText={setServerUrlInput}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    placeholder="http://192.168.x.x:4000/api/v1"
                  />
                  <AppButton
                    label="Apply & Test Server"
                    variant="secondary"
                    onPress={() => void applyAndTestServer()}
                    loading={testingHealth}
                    style={styles.fillBtn}
                  />
                  {healthStatus ? (
                    <Text
                      style={[
                        styles.healthText,
                        { color: healthStatus.ok ? Palette.success : Palette.error }
                      ]}
                    >
                      {healthStatus.text}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : null}
          </GlassCard>

          <View style={styles.footerNote}>
            <Text style={styles.footerText}>
              Credentials are stored securely via platform Keychain / Keystore.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.background
  },
  flex: {
    flex: 1
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: Spacing.xl,
    gap: Spacing.xl,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center'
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
  brandHeader: {
    alignItems: 'center',
    gap: Spacing.xs
  },
  logoBadge: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: Palette.primaryBlue,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
    borderWidth: 2,
    borderColor: Palette.orange
  },
  brandTitle: {
    ...Typography.hero,
    color: Palette.textPrimary
  },
  brandSubtitle: {
    ...Typography.body,
    color: Palette.textSecondary
  },
  formCard: {
    borderRadius: Radii.xl
  },
  cardHeader: {
    gap: Spacing.xs,
    marginBottom: Spacing.lg
  },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: Palette.softBlue,
    borderWidth: 1,
    borderColor: Palette.blueBorder,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    marginBottom: Spacing.xs
  },
  rolePillText: {
    ...Typography.micro,
    color: Palette.primaryBlue
  },
  cardTitle: {
    ...Typography.title,
    color: Palette.textPrimary
  },
  cardSubtitle: {
    ...Typography.body,
    color: Palette.textSecondary
  },
  errorBanner: {
    backgroundColor: Palette.errorSoft,
    borderWidth: 1,
    borderColor: '#F5B8B8',
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginBottom: Spacing.md
  },
  errorBannerText: {
    ...Typography.caption,
    color: Palette.error
  },
  fields: {
    gap: Spacing.md
  },
  submitBtn: {
    marginTop: Spacing.xl
  },
  devCredBox: {
    marginTop: Spacing.lg,
    padding: Spacing.md,
    borderRadius: Radii.md,
    backgroundColor: Palette.softOrange,
    borderWidth: 1,
    borderColor: Palette.orangeBorder,
    gap: 6
  },
  devCredHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm
  },
  devCredTitle: {
    ...Typography.caption,
    color: Palette.deepOrange,
    fontWeight: '700'
  },
  devCredBadge: {
    ...Typography.micro,
    color: Palette.primaryBlue,
    backgroundColor: Palette.white,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radii.pill,
    overflow: 'hidden'
  },
  devCredLine: {
    ...Typography.caption,
    color: Palette.textPrimary
  },
  devCredMono: {
    fontWeight: '700',
    color: Palette.deepBlue
  },
  fillBtn: {
    marginTop: Spacing.xs,
    minHeight: 38
  },
  devServerBlock: {
    marginTop: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.orangeBorder,
    gap: Spacing.xs
  },
  healthText: {
    ...Typography.caption,
    fontWeight: '600'
  },
  footerNote: {
    alignItems: 'center'
  },
  footerText: {
    ...Typography.caption,
    color: Palette.textSecondary,
    textAlign: 'center'
  }
});
