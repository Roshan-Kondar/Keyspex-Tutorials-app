import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import {
  AlertCircle,
  Award,
  Bell,
  BookOpenText,
  CalendarCheck2,
  CalendarDays,
  CheckCheck,
  ExternalLink,
  MessageSquareText
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { AppButton } from '@/components/ui/AppButton';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import {
  usePortalNotificationMutations,
  usePortalNotifications,
  usePortalSession
} from '@/hooks/usePortalData';
import { getErrorMessage } from '@/lib/apiClient';
import { useAuthStore } from '@/store/authStore';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { PortalNotificationItem, PortalNotificationType } from '@/types/api';
import { formatDateShort } from '@/utils/format';

function NotificationIcon({ type }: { type: PortalNotificationType }) {
  switch (type) {
    case 'FEE_OVERDUE':
      return <AlertCircle size={18} color={Palette.error} />;
    case 'FEE_DUE':
      return <AlertCircle size={18} color={Palette.deepOrange} />;
    case 'ATTENDANCE_ABSENT':
      return <CalendarCheck2 size={18} color={Palette.error} />;
    case 'MARKS_PUBLISHED':
      return <Award size={18} color={Palette.primaryBlue} />;
    case 'FEEDBACK_ADDED':
      return <MessageSquareText size={18} color={Palette.primaryBlue} />;
    case 'NOTE_ADDED':
      return <BookOpenText size={18} color={Palette.primaryBlue} />;
    case 'TIMETABLE_UPDATED':
      return <CalendarDays size={18} color={Palette.primaryBlue} />;
  }
}

export default function PortalNotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { canPayFees, hasChildSwitcher } = usePortalSession();
  const setSelectedChildId = useAuthStore((s) => s.setSelectedChildId);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const { data, isLoading, isError, error, refetch, isRefetching } = usePortalNotifications({
    unreadOnly,
    limit: 50
  });
  const { markRead, markAllRead } = usePortalNotificationMutations();

  const handleOpenNotification = (item: PortalNotificationItem) => {
    if (!item.isRead) {
      void markRead.mutateAsync(item.id).catch(() => {});
    }
    if (hasChildSwitcher && item.studentId) {
      setSelectedChildId(item.studentId);
    }

    switch (item.type) {
      case 'FEE_DUE':
      case 'FEE_OVERDUE':
        router.push(canPayFees ? '/(portal)/(tabs)/fees' : '/(portal)/(tabs)');
        return;
      case 'ATTENDANCE_ABSENT':
        router.push('/(portal)/(tabs)/calendar');
        return;
      case 'NOTE_ADDED':
        router.push('/(portal)/(tabs)/notes');
        return;
      case 'MARKS_PUBLISHED':
      case 'FEEDBACK_ADDED':
      case 'TIMETABLE_UPDATED':
        router.push('/(portal)/(tabs)/academics');
        return;
    }
  };

  const handleUpiQuickPay = async (item: PortalNotificationItem) => {
    if (!canPayFees || !item.upiLink) return;
    if (!item.isRead) {
      void markRead.mutateAsync(item.id).catch(() => {});
    }
    try {
      const supported = await Linking.canOpenURL(item.upiLink);
      if (!supported) {
        Alert.alert('UPI Link Ready', item.upiLink);
        return;
      }
      await Linking.openURL(item.upiLink);
    } catch {
      Alert.alert('UPI Link Ready', item.upiLink);
    }
  };

  if (isLoading) {
    return (
      <View style={styles.pad}>
        <LoadingSkeleton count={4} />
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

  const renderItem = ({ item }: { item: PortalNotificationItem }) => (
    <AnimatedPressable onPress={() => handleOpenNotification(item)}>
      <SurfaceCard style={[styles.card, !item.isRead && styles.unreadCard]}>
        <View style={styles.rowTop}>
          <View style={styles.iconWrap}>
            <NotificationIcon type={item.type} />
          </View>
          <View style={styles.bodyCol}>
            <View style={styles.titleRow}>
              <Text style={styles.title}>{item.title}</Text>
              {!item.isRead ? <View style={styles.unreadDot} /> : null}
            </View>
            {item.studentName ? (
              <Text style={styles.childTag}>
                {item.studentName}
                {item.studentCode ? ` (${item.studentCode})` : ''}
              </Text>
            ) : null}
            <Text style={styles.body}>{item.body}</Text>
            <Text style={styles.date}>{formatDateShort(item.createdAt)}</Text>
          </View>
        </View>

        {canPayFees && item.upiLink ? (
          <AppButton
            label="Pay via UPI App"
            variant="orange"
            icon={<ExternalLink size={14} color={Palette.white} />}
            onPress={() => void handleUpiQuickPay(item)}
            style={styles.upiBtn}
          />
        ) : null}
      </SurfaceCard>
    </AnimatedPressable>
  );

  return (
    <FlatList
      style={styles.list}
      data={data.items}
      keyExtractor={(item) => item.id}
      renderItem={renderItem}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: Spacing.xxxl + insets.bottom }
      ]}
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={() => void refetch()}
          tintColor={Palette.primaryBlue}
        />
      }
      ListHeaderComponent={
        <View style={styles.headerStack}>
          <GlassCard variant="blue">
            <View style={styles.headerRow}>
              <View style={styles.headerLeft}>
                <View style={styles.pill}>
                  <Bell size={13} color={Palette.white} />
                  <Text style={styles.pillText}>Portal Inbox</Text>
                </View>
                <Text style={styles.headerCount}>
                  {data.unreadCount} Unread {data.unreadCount === 1 ? 'Alert' : 'Alerts'}
                </Text>
              </View>
              {data.unreadCount > 0 ? (
                <AppButton
                  label="Mark all read"
                  variant="secondary"
                  loading={markAllRead.isPending}
                  icon={<CheckCheck size={14} color={Palette.primaryBlue} />}
                  onPress={() => void markAllRead.mutateAsync()}
                  style={styles.markAllBtn}
                />
              ) : null}
            </View>
          </GlassCard>

          <View style={styles.filterRow}>
            {(
              [
                { value: false, label: 'All' },
                { value: true, label: 'Unread' }
              ] as const
            ).map((opt) => {
              const active = unreadOnly === opt.value;
              return (
                <AnimatedPressable
                  key={opt.label}
                  onPress={() => setUnreadOnly(opt.value)}
                  style={[styles.filterChip, active && styles.filterChipActive]}
                >
                  <Text style={[styles.filterText, active && styles.filterTextActive]}>
                    {opt.label}
                  </Text>
                </AnimatedPressable>
              );
            })}
          </View>
        </View>
      }
      ListEmptyComponent={
        <EmptyState
          title="You're all caught up"
          message="Attendance alerts, exam results, study notes, and teacher reviews will appear here."
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: Palette.background },
  pad: { flex: 1, padding: Spacing.lg, backgroundColor: Palette.background },
  content: { padding: Spacing.lg, paddingBottom: 40, gap: Spacing.sm },
  headerStack: { gap: Spacing.md, marginBottom: Spacing.xs },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm },
  headerLeft: { flex: 1, minWidth: 0, gap: 4 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radii.pill
  },
  pillText: { ...Typography.micro, color: Palette.white },
  headerCount: { ...Typography.title, color: Palette.white },
  markAllBtn: { minHeight: 36, paddingHorizontal: Spacing.md, flexShrink: 0 },
  filterRow: { flexDirection: 'row', gap: Spacing.sm },
  filterChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border
  },
  filterChipActive: { backgroundColor: Palette.primaryBlue, borderColor: Palette.primaryBlue },
  filterText: { ...Typography.bodyStrong, fontSize: 13, color: Palette.textSecondary },
  filterTextActive: { color: Palette.white, fontWeight: '700' },
  card: { gap: Spacing.sm },
  unreadCard: { borderColor: Palette.blueBorder, backgroundColor: '#F8FBFF' },
  rowTop: { flexDirection: 'row', gap: Spacing.md, alignItems: 'flex-start' },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Palette.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  bodyCol: { flex: 1, minWidth: 0, gap: 3 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  title: { ...Typography.bodyStrong, color: Palette.textPrimary, flex: 1 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Palette.orange },
  childTag: { ...Typography.micro, color: Palette.primaryBlue },
  body: { ...Typography.body, color: Palette.textSecondary },
  date: { ...Typography.micro, color: Palette.textMuted, marginTop: 2 },
  upiBtn: { minHeight: 38 }
});
