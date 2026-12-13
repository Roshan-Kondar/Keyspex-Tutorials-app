import { AlertTriangle, Inbox } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import { AppButton } from './AppButton';
import { SurfaceCard } from './GlassCard';

export function LoadingSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View style={styles.stack} accessibilityLabel="Loading content">
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={styles.skeletonCard}>
          <View style={[styles.skeletonLine, { width: '52%', height: 16 }]} />
          <View style={[styles.skeletonLine, { width: '84%', height: 12 }]} />
          <View style={[styles.skeletonLine, { width: '38%', height: 12 }]} />
        </View>
      ))}
    </View>
  );
}

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <SurfaceCard style={styles.centerCard}>
      <View style={styles.iconCircleBlue}>
        <Inbox size={24} color={Palette.primaryBlue} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      {actionLabel && onAction ? (
        <AppButton label={actionLabel} onPress={onAction} style={styles.cta} />
      ) : null}
    </SurfaceCard>
  );
}

export function ErrorState({
  title = 'Could not load data',
  message,
  onRetry
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <SurfaceCard style={styles.centerCard}>
      <View style={styles.iconCircleRed}>
        <AlertTriangle size={24} color={Palette.error} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      {onRetry ? (
        <AppButton label="Try Again" onPress={onRetry} variant="secondary" style={styles.cta} />
      ) : null}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: Spacing.md
  },
  skeletonCard: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.sm
  },
  skeletonLine: {
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radii.sm
  },
  centerCard: {
    alignItems: 'center',
    paddingVertical: Spacing.xxl,
    gap: Spacing.sm
  },
  iconCircleBlue: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Palette.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs
  },
  iconCircleRed: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Palette.errorSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs
  },
  title: {
    ...Typography.section,
    color: Palette.textPrimary,
    textAlign: 'center'
  },
  message: {
    ...Typography.body,
    color: Palette.textSecondary,
    textAlign: 'center',
    maxWidth: 320
  },
  cta: {
    marginTop: Spacing.sm,
    minWidth: 160
  }
});
