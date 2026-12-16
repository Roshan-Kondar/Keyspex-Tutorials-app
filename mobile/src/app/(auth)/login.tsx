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
import { getPortalHomeRoute, isPortalRoleSupported, useAuthStore } from '@/store/authStore';
import { Brand, Palette, Radii, Spacing, Typography } from '@/theme/tokens';

const loginSchema = z.object({
  identifier: z.string().trim().min(2, 'Enter your Login ID or Email'),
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
    defaultValues: { identifier: '', password: '' }
  });

  const fillOwnerCredentials = () => {
    setValue('identifier', 'owner@keyspex.local', { shouldValidate: true });
    setValue('password', 'OwnerStrongPass!2026', { shouldValidate: true });
  };

  const fillStudentCredentials = () => {
    setValue('identifier', 'KSPX-0001', { shouldValidate: true });
    setValue('password', 'StudentPass!2026', { shouldValidate: true });
  };

  const fillParentCredentials = () => {
    setValue('identifier', 'KSPX-P-0001', { shouldValidate: true });
    setValue('password', 'ParentPass!2026', { shouldValidate: true });
  };

  const fillTeacherCredentials = () => {
    setValue('identifier', 'KSPX-T-0001', { shouldValidate: true });
    setValue('password', 'TeacherPass!2026', { shouldValidate: true });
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
      const result = await ownerApi.login(values.identifier.trim(), values.password);
      if (!isPortalRoleSupported(result.user.role)) {
        setServerError(
          `Signed in as ${result.user.role}. Only Class Owner, Teacher, Student, and Parent portals are enabled in this app.`
        );
        return;
      }
      await credentialStorage.saveTokens(result.accessToken, result.refreshToken);
      setSession(result.user);

      if (result.user.mustChangePassword) {
        router.replace('/(auth)/change-password');
        return;
      }

      router.replace(getPortalHomeRoute(result.user.role));
    } catch (err) {
      setServerError(getErrorMessage(err, 'Unable to sign in'));
    }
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
                <Text style={styles.rolePillText}>Keyspex Portal</Text>
              </View>
              <Text style={styles.cardTitle}>Sign in to Keyspex</Text>
              <Text style={styles.cardSubtitle}>
                Use your Owner Email, Teacher ID (KSPX-T-0001), Student ID (KSPX-0001), or Parent ID (KSPX-P-0001).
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
                name="identifier"
                render={({ field: { value, onChange, onBlur } }) => (
                  <FormField
                    label="Login ID or Email"
                    required
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    placeholder="KSPX-0001 or owner@keyspex.local"
                    autoCapitalize="none"
                    autoCorrect={false}
                    error={errors.identifier?.message}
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
                  <Text style={styles.devCredTitle}>Default Login Credentials</Text>
                  <Text style={styles.devCredBadge}>DEV ONLY</Text>
                </View>
                <Text style={styles.devCredLine}>
                  Owner: <Text style={styles.devCredMono}>owner@keyspex.local / OwnerStrongPass!2026</Text>
                </Text>
                <Text style={styles.devCredLine}>
                  Student: <Text style={styles.devCredMono}>KSPX-0001 / StudentPass!2026</Text>
                </Text>
                <Text style={styles.devCredLine}>
                  Parent: <Text style={styles.devCredMono}>KSPX-P-0001 / ParentPass!2026</Text>
                </Text>
                <Text style={styles.devCredLine}>
                  Teacher: <Text style={styles.devCredMono}>KSPX-T-0001 / TeacherPass!2026</Text>
                </Text>
                <View style={styles.devBtnRow}>
                  <AppButton
                    label="Owner"
                    variant="secondary"
                    onPress={fillOwnerCredentials}
                    style={[styles.fillBtn, styles.flexBtn]}
                  />
                  <AppButton
                    label="Teacher"
                    variant="secondary"
                    onPress={fillTeacherCredentials}
                    style={[styles.fillBtn, styles.flexBtn]}
                  />
                  <AppButton
                    label="Student"
                    variant="secondary"
                    onPress={fillStudentCredentials}
                    style={[styles.fillBtn, styles.flexBtn]}
                  />
                  <AppButton
                    label="Parent"
                    variant="secondary"
                    onPress={fillParentCredentials}
                    style={[styles.fillBtn, styles.flexBtn]}
                  />
                </View>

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
    flex: 1,
    width: '100%'
  },
  decorLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden'
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.xl
  },
  innerColumn: {
    width: '100%',
    gap: Spacing.lg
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
    minHeight: 40,
    paddingHorizontal: Spacing.sm
  },
  devBtnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm
  },
  flexBtn: {
    flex: 1,
    minWidth: 88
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
