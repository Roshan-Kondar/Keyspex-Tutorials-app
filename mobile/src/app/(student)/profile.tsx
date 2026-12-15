import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Building2, KeyRound, LogOut, Phone, Shield, UserCheck } from 'lucide-react-native';
import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '@/components/ui/AppButton';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useStudentProfile } from '@/hooks/useStudentData';
import { getErrorMessage } from '@/lib/apiClient';
import { credentialStorage } from '@/lib/storage';
import { ownerApi } from '@/services/ownerApi';
import { useAuthStore } from '@/store/authStore';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import { formatDateShort } from '@/utils/format';

export default function StudentProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const clearSession = useAuthStore((s) => s.clearSession);
  const { data, isLoading, isError, error, refetch, isRefetching } = useStudentProfile();

  const handleSignOut = async () => {
    try {
      const { refreshToken } = await credentialStorage.getTokens();
      if (refreshToken) {
        await ownerApi.logout(refreshToken);
      }
    } catch {
      // Clear local session regardless of server logout reachability
    } finally {
      await credentialStorage.clearTokens();
      qc.clear();
      clearSession();
      router.replace('/(auth)/login');
    }
  };

  if (isLoading) {
    return (
      <View style={styles.pad}>
        <LoadingSkeleton count={3} />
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

  const { student, institute, branch, classBatch } = data;
  const initials = student.fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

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
        <View style={styles.heroRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials || 'ST'}</Text>
          </View>
          <View style={styles.heroCol}>
            <Text style={styles.heroName}>{student.fullName}</Text>
            <Text style={styles.heroCode}>{student.studentCode}</Text>
          </View>
          <StatusBadge
            label={student.enrollmentStatus}
            tone={student.enrollmentStatus === 'ACTIVE' ? 'success' : 'neutral'}
          />
        </View>
      </GlassCard>

      <SurfaceCard style={styles.card}>
        <View style={styles.sectionHeader}>
          <Building2 size={16} color={Palette.primaryBlue} />
          <Text style={styles.sectionTitle}>Institute & Batch</Text>
        </View>
        <Text style={styles.infoStrong}>{institute.name}</Text>
        <Text style={styles.infoSub}>
          Branch: {branch.name} ({branch.code})
        </Text>
        <Text style={styles.infoSub}>{branch.address}</Text>
        <Text style={styles.infoSub}>
          Class / Batch: {classBatch ? `${classBatch.name} (${classBatch.code})` : 'Not assigned'}
        </Text>
        <Text style={styles.infoSub}>Admitted: {formatDateShort(student.admissionDate)}</Text>
      </SurfaceCard>

      <SurfaceCard style={styles.card}>
        <View style={styles.sectionHeader}>
          <Phone size={16} color={Palette.primaryBlue} />
          <Text style={styles.sectionTitle}>Contact & Guardian</Text>
        </View>
        <Text style={styles.infoSub}>Phone: {student.phone}</Text>
        {student.email ? <Text style={styles.infoSub}>Email: {student.email}</Text> : null}
        <View style={styles.guardianBox}>
          <View style={styles.sectionHeader}>
            <UserCheck size={14} color={Palette.deepBlue} />
            <Text style={styles.infoStrong}>{student.guardianName}</Text>
          </View>
          <Text style={styles.infoSub}>
            {student.guardianPhone}
            {student.guardianRelation ? ` • ${student.guardianRelation}` : ''}
          </Text>
        </View>
      </SurfaceCard>

      <SurfaceCard style={styles.card}>
        <View style={styles.sectionHeader}>
          <Shield size={16} color={Palette.primaryBlue} />
          <Text style={styles.sectionTitle}>Account Security</Text>
        </View>
        <AppButton
          label="Change Password"
          variant="secondary"
          icon={<KeyRound size={16} color={Palette.primaryBlue} />}
          onPress={() => router.push('/(auth)/change-password')}
        />
        <AppButton
          label="Sign Out"
          variant="danger"
          icon={<LogOut size={16} color={Palette.white} />}
          onPress={() => void handleSignOut()}
        />
      </SurfaceCard>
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
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderWidth: 1.5,
    borderColor: Palette.orange,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  avatarText: { ...Typography.section, color: Palette.white, fontWeight: '700' },
  heroCol: { flex: 1, minWidth: 0, gap: 2 },
  heroName: { ...Typography.title, color: Palette.white },
  heroCode: { ...Typography.caption, color: '#FFE0B8', fontWeight: '700' },
  card: { gap: Spacing.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  infoStrong: { ...Typography.bodyStrong, color: Palette.textPrimary },
  infoSub: { ...Typography.body, color: Palette.textSecondary },
  guardianBox: {
    backgroundColor: Palette.background,
    borderRadius: Radii.md,
    padding: Spacing.md,
    gap: 4,
    marginTop: Spacing.xs
  }
});
