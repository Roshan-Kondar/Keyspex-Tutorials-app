import { useRouter } from 'expo-router';
import { BookCheck, User } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { useAuthStore } from '@/store/authStore';
import { Palette, Shadows, Spacing, Typography } from '@/theme/tokens';

interface TeacherHeaderProps {
  title: string;
  subtitle?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'T';
  if (parts.length === 1) return (parts[0]?.[0] ?? 'T').toUpperCase();
  return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
}

export function TeacherHeader({ title, subtitle }: TeacherHeaderProps) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const initials = getInitials(user?.name ?? title);
  const resolvedSubtitle =
    subtitle ??
    [user?.loginId ?? user?.email, user?.instituteName ?? 'Keyspex Tutorials']
      .filter(Boolean)
      .join(' • ');

  return (
    <View style={styles.row}>
      <View style={styles.identityBlock}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <View style={styles.titleCol}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {resolvedSubtitle}
          </Text>
        </View>
      </View>

      <View style={styles.actions}>
        <AnimatedPressable
          onPress={() => router.push('/(teacher)/lectures')}
          accessibilityRole="button"
          accessibilityLabel="Lecture history and counter"
          style={[styles.iconButton, Shadows.card]}
        >
          <BookCheck size={18} color={Palette.primaryBlue} />
        </AnimatedPressable>

        <AnimatedPressable
          onPress={() => router.push('/(teacher)/profile')}
          accessibilityRole="button"
          accessibilityLabel="Teacher profile"
          style={[styles.iconButton, Shadows.card]}
        >
          <User size={18} color={Palette.primaryBlue} />
        </AnimatedPressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.sm
  },
  identityBlock: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Palette.primaryBlue,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Palette.orange
  },
  avatarText: {
    ...Typography.bodyStrong,
    color: Palette.white,
    fontWeight: '700'
  },
  titleCol: {
    flex: 1,
    gap: 2
  },
  title: {
    ...Typography.title,
    color: Palette.textPrimary
  },
  subtitle: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
