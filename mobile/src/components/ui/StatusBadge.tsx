import {
  AlertCircle,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock
} from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';

export type BadgeTone = 'success' | 'info' | 'warning' | 'error' | 'neutral';

interface StatusBadgeProps {
  label: string;
  tone: BadgeTone;
}

/**
 * Displays semantic status with both an icon and explicit text label
 * so status is never communicated by color alone (Context.md §7).
 */
export function StatusBadge({ label, tone }: StatusBadgeProps) {
  const config = TONE_STYLES[tone];
  const Icon = config.icon;

  return (
    <View
      style={[styles.badge, { backgroundColor: config.bg, borderColor: config.border }]}
      accessibilityLabel={`Status: ${label}`}
    >
      <Icon size={13} color={config.fg} />
      <Text style={[styles.text, { color: config.fg }]}>{label}</Text>
    </View>
  );
}

const TONE_STYLES: Record<
  BadgeTone,
  { bg: string; fg: string; border: string; icon: typeof CheckCircle2 }
> = {
  success: {
    bg: Palette.successSoft,
    fg: Palette.success,
    border: '#BDE7D4',
    icon: CheckCircle2
  },
  info: {
    bg: Palette.softBlue,
    fg: Palette.primaryBlue,
    border: Palette.blueBorder,
    icon: Clock
  },
  warning: {
    bg: Palette.softOrange,
    fg: Palette.deepOrange,
    border: Palette.orangeBorder,
    icon: AlertCircle
  },
  error: {
    bg: Palette.errorSoft,
    fg: Palette.error,
    border: '#F7C2C2',
    icon: AlertTriangle
  },
  neutral: {
    bg: Palette.surfaceMuted,
    fg: Palette.textSecondary,
    border: Palette.border,
    icon: Archive
  }
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexShrink: 0,
    gap: 5,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    borderWidth: 1
  },
  text: {
    ...Typography.micro
  }
});
