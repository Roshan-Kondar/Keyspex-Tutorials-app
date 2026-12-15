import { useRouter } from 'expo-router';
import { Bell, CalendarDays, User } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { useStudentHome } from '@/hooks/useStudentData';
import { useAuthStore } from '@/store/authStore';
import { Palette, Radii, Shadows, Spacing } from '@/theme/tokens';

interface StudentHeaderProps {
  title: string;
  subtitle?: string;
  showCalendarButton?: boolean;
}

export function StudentHeader({
  title,
  subtitle,
  showCalendarButton = true
}: StudentHeaderProps) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const { data: home } = useStudentHome();
  const unreadCount = home?.unreadNotificationsCount ?? 0;

  return (
    <View style={styles.row}>
      <View style={styles.titleCol}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle ??
            (user?.loginId
              ? `${user.loginId} • ${user.instituteName ?? 'Keyspex'}`
              : 'Student Portal')}
        </Text>
      </View>

      <View style={styles.actions}>
        {showCalendarButton ? (
          <AnimatedPressable
            onPress={() => router.push('/(student)/calendar')}
            accessibilityRole="button"
            accessibilityLabel="Academic calendar"
            style={[styles.iconButton, Shadows.card]}
          >
            <CalendarDays size={18} color={Palette.primaryBlue} />
          </AnimatedPressable>
        ) : null}

        <AnimatedPressable
          onPress={() => router.push('/(student)/notifications')}
          accessibilityRole="button"
          accessibilityLabel={`Notifications, ${unreadCount} unread`}
          style={[styles.iconButton, Shadows.card]}
        >
          <Bell size={18} color={Palette.primaryBlue} />
          {unreadCount > 0 ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
            </View>
          ) : null}
        </AnimatedPressable>

        <AnimatedPressable
          onPress={() => router.push('/(student)/profile')}
          accessibilityRole="button"
          accessibilityLabel="Student profile"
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
    marginBottom: Spacing.md
  },
  titleCol: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: Palette.textPrimary },
  subtitle: { fontSize: 13, lineHeight: 18, fontWeight: '500', color: Palette.textSecondary },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexShrink: 0 },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: Radii.pill,
    backgroundColor: Palette.glassSurface,
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    justifyContent: 'center'
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Palette.orange,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: Palette.white
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: Palette.white
  }
});
