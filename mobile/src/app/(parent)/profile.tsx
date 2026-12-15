import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Building2, KeyRound, LogOut, Phone, Shield, Users } from 'lucide-react-native';
import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { AppButton } from '@/components/ui/AppButton';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useParentProfile } from '@/hooks/useParentData';
import { getErrorMessage } from '@/lib/apiClient';
import { credentialStorage } from '@/lib/storage';
import { ownerApi } from '@/services/ownerApi';
import { useAuthStore } from '@/store/authStore';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import { formatDateShort } from '@/utils/format';

export default function ParentProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const clearSession = useAuthStore((s) => s.clearSession);
  const selectedChildId = useAuthStore((s) => s.selectedChildId);
  const setSelectedChildId = useAuthStore((s) => s.setSelectedChildId);
  const { data, isLoading, isError, error, refetch, isRefetching } = useParentProfile();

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

  const { parent, institute, children } = data;
  const initials = parent.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <ScrollView
      style={styles.containerScroll}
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
            <Text style={styles.avatarText}>{initials || 'PR'}</Text>
          </View>
          <View style={styles.heroCol}>
            <Text style={styles.heroName}>{parent.name}</Text>
            <Text style={styles.heroCode}>{parent.loginId ?? 'Parent Account'}</Text>
            {parent.lastLoginAt ? (
              <Text style={styles.heroMeta}>Last sign-in: {formatDateShort(parent.lastLoginAt)}</Text>
            ) : null}
          </View>
          <StatusBadge label="PARENT" tone="info" />
        </View>
      </GlassCard>

      <SurfaceCard style={styles.card}>
        <View style={styles.sectionHeader}>
          <Users size={16} color={Palette.primaryBlue} />
          <Text style={styles.sectionTitle}>Linked Children ({children.length})</Text>
        </View>
        {children.map((child, idx) => {
          const isSelected = selectedChildId === child.id;
          return (
            <AnimatedPressable
              key={child.id}
              onPress={() => {
                setSelectedChildId(child.id);
                router.replace('/(parent)/(tabs)');
              }}
              style={[
                styles.childRow,
                idx > 0 && styles.rowBorder,
                isSelected && styles.childRowSelected
              ]}
            >
              <View style={styles.childCol}>
                <Text style={styles.infoStrong}>{child.fullName}</Text>
                <Text style={styles.infoSub}>
                  {child.studentCode} • {child.branchName}
                  {child.classBatchName ? ` • ${child.classBatchName}` : ''}
                </Text>
              </View>
              <StatusBadge
                label={child.enrollmentStatus}
                tone={child.enrollmentStatus === 'ACTIVE' ? 'success' : 'neutral'}
              />
            </AnimatedPressable>
          );
        })}
      </SurfaceCard>

      <SurfaceCard style={styles.card}>
        <View style={styles.sectionHeader}>
          <Building2 size={16} color={Palette.primaryBlue} />
          <Text style={styles.sectionTitle}>Coaching Institute</Text>
        </View>
        <Text style={styles.infoStrong}>{institute.name}</Text>
        {institute.address ? <Text style={styles.infoSub}>{institute.address}</Text> : null}
        {institute.contactPhone ? (
          <View style={styles.contactRow}>
            <Phone size={14} color={Palette.textSecondary} />
            <Text style={styles.infoSub}>{institute.contactPhone}</Text>
          </View>
        ) : null}
        {parent.phone ? <Text style={styles.infoSub}>Registered Mobile: {parent.phone}</Text> : null}
      </SurfaceCard>

      <SurfaceCard style={styles.card}>
        <View style={styles.sectionHeader}>
          <Shield size={16} color={Palette.primaryBlue} />
          <Text style={styles.sectionTitle}>Account Security</Text>
        </View>
        <View style={styles.actions}>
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
        </View>
      </SurfaceCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  containerScroll: { flex: 1, backgroundColor: Palette.background },
  pad: { flex: 1, backgroundColor: Palette.background, padding: Spacing.lg },
  container: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: 40 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFE0B8',
    flexShrink: 0
  },
  avatarText: { ...Typography.title, color: Palette.white },
  heroCol: { flex: 1, minWidth: 0, gap: 2 },
  heroName: { ...Typography.title, color: Palette.white },
  heroCode: { ...Typography.caption, color: '#FFE0B8', fontWeight: '700' },
  heroMeta: { ...Typography.micro, color: 'rgba(255,255,255,0.8)' },
  card: { gap: Spacing.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  infoStrong: { ...Typography.bodyStrong, color: Palette.textPrimary },
  infoSub: { ...Typography.body, color: Palette.textSecondary },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  childRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radii.md
  },
  childRowSelected: {
    backgroundColor: Palette.softBlue
  },
  rowBorder: { borderTopWidth: 1, borderTopColor: Palette.border },
  childCol: { flex: 1, minWidth: 0, gap: 2 },
  actions: { gap: Spacing.sm, marginTop: Spacing.xs }
});
