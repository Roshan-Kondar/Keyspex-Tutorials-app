import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import {
  AlertCircle,
  Award,
  Bell,
  BookOpenText,
  CalendarDays,
  CheckCheck,
  ExternalLink
} from 'lucide-react-native';
import React from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { AppButton } from '@/components/ui/AppButton';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { useStudentNotificationMutations, useStudentNotifications } from '@/hooks/useStudentData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { StudentNotificationItem, StudentNotificationType } from '@/types/api';
import { formatDateShort } from '@/utils/format';

function NotificationIcon({ type }: { type: StudentNotificationType }) {
  switch (type) {
    case 'FEE_OVERDUE':
      return <AlertCircle size={18} color={Palette.error} />;
    case 'FEE_DUE':
      return <AlertCircle size={18} color={Palette.deepOrange} />;
    case 'MARKS_PUBLISHED':
      return <Award size={18} color={Palette.primaryBlue} />;
    case 'NOTE_ADDED':
      return <BookOpenText size={18} color={Palette.primaryBlue} />;
    case 'TIMETABLE_UPDATED':
      return <CalendarDays size={18} color={Palette.primaryBlue} />;
  }
}

export default function StudentNotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { data, isLoading, isError, error, refetch, isRefetching } = useStudentNotifications({
    limit: 50
  });
  const { markRead, markAllRead } = useStudentNotificationMutations();

  const handleOpenNotification = (item: StudentNotificationItem) => {
    if (!item.isRead) {
      void markRead.mutateAsync(item.id).catch(() => {});
    }

    switch (item.type) {
      case 'FEE_DUE':
      case 'FEE_OVERDUE':
        router.push('/(student)/fees');
        return;
      case 'MARKS_PUBLISHED':
        router.push('/(student)/(tabs)/marks');
        return;
      case 'NOTE_ADDED':
        router.push('/(student)/(tabs)/notes');
        return;
      case 'TIMETABLE_UPDATED':
        router.push('/(student)/(tabs)/timetable');
        return;
    }
  };

  const handleUpiQuickPay = async (item: StudentNotificationItem) => {
    if (!item.upiLink) return;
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

  const renderItem = ({ item }: { item: StudentNotificationItem }) => (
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
            <Text style={styles.body}>{item.body}</Text>
            <Text style={styles.date}>{formatDateShort(item.createdAt)}</Text>
          </View>
        </View>

        {item.upiLink ? (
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
      style={styles.listBg}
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
        <GlassCard style={styles.headerCard}>
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <Bell size={18} color={Palette.primaryBlue} />
              <Text style={styles.headerText}>
                {data.unreadCount > 0 ? `${data.unreadCount} unread alerts` : 'All caught up'}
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
      }
      ListEmptyComponent={
        <EmptyState
          title="No notifications yet"
          message="Fee reminders, published test marks, and new study notes will appear here."
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  pad: { flex: 1, backgroundColor: Palette.background, padding: Spacing.lg },
  listBg: { flex: 1, backgroundColor: Palette.background },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxxl, gap: Spacing.md },
  headerCard: { padding: Spacing.md },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flex: 1, minWidth: 0 },
  headerText: { ...Typography.bodyStrong, color: Palette.textPrimary },
  markAllBtn: { minHeight: 36, paddingHorizontal: Spacing.md, flexShrink: 0 },
  card: { gap: Spacing.sm },
  unreadCard: { borderColor: Palette.blueBorder, backgroundColor: '#FBFDFF' },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: Radii.md,
    backgroundColor: Palette.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  bodyCol: { flex: 1, minWidth: 0, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  title: { ...Typography.bodyStrong, color: Palette.textPrimary, flex: 1 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Palette.orange },
  body: { ...Typography.body, color: Palette.textSecondary },
  date: { ...Typography.micro, color: Palette.textMuted, marginTop: 2 },
  upiBtn: { minHeight: 38, marginTop: Spacing.xs }
});
