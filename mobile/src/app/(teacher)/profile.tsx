import { useRouter } from 'expo-router';
import { BookOpen, Building2, KeyRound, LogOut, Mail, Phone, UserCheck } from 'lucide-react-native';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppButton } from '@/components/ui/AppButton';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTeacherProfile } from '@/hooks/useTeacherData';
import { getErrorMessage } from '@/lib/apiClient';
import { queryClient } from '@/lib/queryClient';
import { credentialStorage } from '@/lib/storage';
import { ownerApi } from '@/services/ownerApi';
import { useAuthStore } from '@/store/authStore';
import { Palette, Spacing, Typography } from '@/theme/tokens';

export default function TeacherProfileScreen() {
  const router = useRouter();
  const clearSession = useAuthStore((s) => s.clearSession);
  const { data, isLoading, isError, error, refetch } = useTeacherProfile();

  const handleSignOut = async () => {
    try {
      const { refreshToken } = await credentialStorage.getTokens();
      if (refreshToken) {
        await ownerApi.logout(refreshToken);
      }
    } catch {
      // Clear local credentials even if network fails
    } finally {
      await credentialStorage.clearTokens();
      queryClient.clear();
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

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <GlassCard variant="blue" style={styles.heroCard}>
        <View style={styles.heroTop}>
          <View style={styles.avatar}>
            <UserCheck size={24} color={Palette.primaryBlue} />
          </View>
          <View style={styles.heroInfo}>
            <Text style={styles.name}>{data.teacher.name}</Text>
            <Text style={styles.loginMeta}>
              Teacher ID: {data.teacher.loginId ?? '—'} • {data.institute.name}
            </Text>
          </View>
          <StatusBadge label={data.teacher.status} tone="success" />
        </View>
        {data.teacher.qualification ? (
          <Text style={styles.qualification}>Qualification: {data.teacher.qualification}</Text>
        ) : null}
      </GlassCard>

      <SurfaceCard style={styles.card}>
        <Text style={styles.sectionTitle}>Account Details</Text>
        <View style={styles.detailRow}>
          <Mail size={16} color={Palette.primaryBlue} />
          <Text style={styles.detailText}>{data.teacher.email ?? 'No email set'}</Text>
        </View>
        {data.teacher.phone ? (
          <View style={styles.detailRow}>
            <Phone size={16} color={Palette.primaryBlue} />
            <Text style={styles.detailText}>{data.teacher.phone}</Text>
          </View>
        ) : null}
        <View style={styles.detailRow}>
          <Building2 size={16} color={Palette.primaryBlue} />
          <Text style={styles.detailText}>
            Branches: {data.branches.map((b) => b.name).join(', ') || 'None'}
          </Text>
        </View>
      </SurfaceCard>

      <SurfaceCard style={styles.card}>
        <Text style={styles.sectionTitle}>
          Assigned Classes & Subjects ({data.assignments.length})
        </Text>
        {data.assignments.length === 0 ? (
          <Text style={styles.emptyText}>
            No classes or subjects assigned yet. Contact your institute owner.
          </Text>
        ) : (
          data.assignments.map((a) => (
            <View key={a.id} style={styles.assignmentRow}>
              <BookOpen size={15} color={Palette.primaryBlue} />
              <View style={styles.assignmentCol}>
                <Text style={styles.assignmentTitle}>
                  {a.subjectName} ({a.subjectCode})
                </Text>
                <Text style={styles.assignmentSub}>
                  {a.classBatchName} • {a.branchName}
                </Text>
              </View>
            </View>
          ))
        )}
      </SurfaceCard>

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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: {
    padding: Spacing.lg
  },
  container: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxxl
  },
  heroCard: {
    gap: Spacing.sm
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center'
  },
  heroInfo: {
    flex: 1,
    gap: 2
  },
  name: {
    ...Typography.title,
    color: Palette.white
  },
  loginMeta: {
    ...Typography.caption,
    color: 'rgba(255,255,255,0.88)'
  },
  qualification: {
    ...Typography.caption,
    color: 'rgba(255,255,255,0.92)'
  },
  card: {
    gap: Spacing.sm
  },
  sectionTitle: {
    ...Typography.section,
    color: Palette.textPrimary
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm
  },
  detailText: {
    ...Typography.body,
    color: Palette.textPrimary,
    flex: 1
  },
  emptyText: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  assignmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: Palette.border
  },
  assignmentCol: {
    flex: 1,
    gap: 2
  },
  assignmentTitle: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary
  },
  assignmentSub: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  actions: {
    gap: Spacing.sm,
    marginTop: Spacing.sm
  }
});
