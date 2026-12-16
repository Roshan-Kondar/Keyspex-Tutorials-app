import { useRouter } from 'expo-router';
import { Bell, Check, ChevronDown, User, Users } from 'lucide-react-native';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { usePortalSession } from '@/hooks/usePortalData';
import { Palette, Radii, Shadows, Spacing, Typography } from '@/theme/tokens';

interface PortalHeaderProps {
  title: string;
  subtitle?: string;
}

function getInitials(name: string, fallback: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) return (parts[0]?.[0] ?? fallback).toUpperCase();
  return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
}

export function PortalHeader({ title, subtitle }: PortalHeaderProps) {
  const router = useRouter();
  const {
    user,
    hasChildSwitcher,
    children,
    activeChild,
    unreadNotificationsCount,
    setSelectedChildId
  } = usePortalSession();
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const hasMultipleChildren = hasChildSwitcher && children.length > 1;
  const displayName = hasChildSwitcher ? activeChild?.fullName ?? title : title;
  const avatarText = hasChildSwitcher
    ? getInitials(activeChild?.fullName ?? '', 'P')
    : getInitials(user?.name ?? '', 'S');

  const resolvedSubtitle = hasChildSwitcher
    ? activeChild
      ? `${activeChild.studentCode}${activeChild.classBatchName ? ` • ${activeChild.classBatchName}` : ` • ${activeChild.branchName}`}`
      : subtitle ?? 'Parent Portal'
    : subtitle ??
      (user?.loginId
        ? `${user.loginId} • ${user.instituteName ?? 'Keyspex'}`
        : 'Student Portal');

  return (
    <>
      <View style={styles.row}>
        <AnimatedPressable
          onPress={() => {
            if (hasChildSwitcher && children.length > 0) {
              setSwitcherOpen(true);
            }
          }}
          disabled={!hasChildSwitcher || children.length === 0}
          accessibilityRole={hasChildSwitcher ? 'button' : undefined}
          accessibilityLabel={hasChildSwitcher ? 'Switch linked child' : undefined}
          style={styles.identityBlock}
        >
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{avatarText}</Text>
          </View>
          <View style={styles.titleCol}>
            <View style={styles.titleRow}>
              <Text style={styles.title} numberOfLines={1}>
                {displayName}
              </Text>
              {hasMultipleChildren ? (
                <ChevronDown size={15} color={Palette.primaryBlue} />
              ) : null}
            </View>
            <Text style={styles.subtitle} numberOfLines={1}>
              {resolvedSubtitle}
            </Text>
          </View>
        </AnimatedPressable>

        <View style={styles.actions}>
          <AnimatedPressable
            onPress={() => router.push('/(portal)/notifications')}
            accessibilityRole="button"
            accessibilityLabel={`Notifications, ${unreadNotificationsCount} unread`}
            style={[styles.iconButton, Shadows.card]}
          >
            <Bell size={18} color={Palette.primaryBlue} />
            {unreadNotificationsCount > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </Text>
              </View>
            ) : null}
          </AnimatedPressable>

          <AnimatedPressable
            onPress={() => router.push('/(portal)/profile')}
            accessibilityRole="button"
            accessibilityLabel={hasChildSwitcher ? 'Parent profile' : 'Student profile'}
            style={[styles.iconButton, Shadows.card]}
          >
            <User size={18} color={Palette.primaryBlue} />
          </AnimatedPressable>
        </View>
      </View>

      {hasChildSwitcher ? (
        <Modal
          visible={switcherOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setSwitcherOpen(false)}
        >
          <Pressable style={styles.modalBackdrop} onPress={() => setSwitcherOpen(false)}>
            <Pressable style={styles.sheetContainer} onPress={(e) => e.stopPropagation()}>
              <SurfaceCard style={styles.sheetCard}>
                <View style={styles.sheetHeader}>
                  <View style={styles.sheetTitleRow}>
                    <Users size={18} color={Palette.primaryBlue} />
                    <Text style={styles.sheetTitle}>Select Child</Text>
                  </View>
                  <Text style={styles.sheetHint}>
                    {children.length} {children.length === 1 ? 'child' : 'children'} linked to your
                    account
                  </Text>
                </View>

                <ScrollView style={styles.sheetList} contentContainerStyle={styles.sheetListContent}>
                  {children.map((child) => {
                    const selected = activeChild?.id === child.id;
                    return (
                      <AnimatedPressable
                        key={child.id}
                        onPress={() => {
                          setSelectedChildId(child.id);
                          setSwitcherOpen(false);
                        }}
                        style={[styles.childOption, selected && styles.childOptionActive]}
                      >
                        <View style={styles.childOptionAvatar}>
                          <Text style={styles.childOptionAvatarText}>
                            {getInitials(child.fullName, 'C')}
                          </Text>
                        </View>
                        <View style={styles.childOptionBody}>
                          <Text style={styles.childOptionName}>{child.fullName}</Text>
                          <Text style={styles.childOptionMeta}>
                            {child.studentCode} • {child.branchName}
                            {child.classBatchName ? ` • ${child.classBatchName}` : ''}
                          </Text>
                        </View>
                        <View style={styles.childOptionRight}>
                          {child.enrollmentStatus !== 'ACTIVE' ? (
                            <StatusBadge label={child.enrollmentStatus} tone="neutral" />
                          ) : selected ? (
                            <View style={styles.checkBadge}>
                              <Check size={14} color={Palette.white} />
                            </View>
                          ) : null}
                        </View>
                      </AnimatedPressable>
                    );
                  })}
                </ScrollView>
              </SurfaceCard>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </>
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
  identityBlock: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.primaryBlue,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: Palette.orange
  },
  avatarText: {
    ...Typography.bodyStrong,
    color: Palette.white
  },
  titleCol: { flex: 1, minWidth: 0, gap: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    color: Palette.textPrimary,
    flexShrink: 1
  },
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
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 74, 156, 0.28)',
    justifyContent: 'flex-end',
    padding: Spacing.lg
  },
  sheetContainer: {
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center'
  },
  sheetCard: {
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    gap: Spacing.md
  },
  sheetHeader: {
    gap: 2
  },
  sheetTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs
  },
  sheetTitle: {
    ...Typography.title,
    color: Palette.textPrimary
  },
  sheetHint: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  sheetList: {
    maxHeight: 320
  },
  sheetListContent: {
    gap: Spacing.sm
  },
  childOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.background
  },
  childOptionActive: {
    backgroundColor: Palette.softBlue,
    borderColor: Palette.blueBorder
  },
  childOptionAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.primaryBlue,
    alignItems: 'center',
    justifyContent: 'center'
  },
  childOptionAvatarText: {
    ...Typography.caption,
    fontWeight: '700',
    color: Palette.white
  },
  childOptionBody: {
    flex: 1,
    minWidth: 0,
    gap: 2
  },
  childOptionName: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary
  },
  childOptionMeta: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  childOptionRight: {
    alignItems: 'flex-end'
  },
  checkBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Palette.primaryBlue,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
