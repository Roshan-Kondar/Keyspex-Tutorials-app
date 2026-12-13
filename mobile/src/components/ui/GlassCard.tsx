import { BlurView } from 'expo-blur';
import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Palette, Radii, Shadows, Spacing } from '@/theme/tokens';

interface GlassCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  variant?: 'light' | 'blue';
  intensity?: number;
}

/**
 * Selective glassmorphism container for elevated summaries and highlighted panels.
 * Maintains strong foreground contrast across iOS, Android, and Web.
 */
export function GlassCard({
  children,
  style,
  variant = 'light',
  intensity = 28
}: GlassCardProps) {
  const isBlue = variant === 'blue';
  return (
    <View
      style={[
        styles.wrapper,
        isBlue ? styles.blueBorder : styles.lightBorder,
        Shadows.elevated,
        style
      ]}
    >
      {Platform.OS !== 'web' ? (
        <BlurView
          intensity={intensity}
          tint="light"
          style={[styles.inner, isBlue ? styles.blueSurface : styles.lightSurface]}
        >
          {children}
        </BlurView>
      ) : (
        <View style={[styles.inner, isBlue ? styles.blueSurface : styles.lightSurface]}>
          {children}
        </View>
      )}
    </View>
  );
}

interface SurfaceCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function SurfaceCard({ children, style }: SurfaceCardProps) {
  return <View style={[styles.surfaceCard, Shadows.card, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  wrapper: {
    borderRadius: Radii.lg,
    overflow: 'hidden',
    borderWidth: 1
  },
  lightBorder: {
    borderColor: Palette.border
  },
  blueBorder: {
    borderColor: Palette.deepBlue
  },
  inner: {
    padding: Spacing.lg
  },
  lightSurface: {
    backgroundColor: Palette.glassSurface
  },
  blueSurface: {
    backgroundColor: Palette.primaryBlue
  },
  surfaceCard: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg
  }
});
