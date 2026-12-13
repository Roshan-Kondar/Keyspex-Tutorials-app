import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle
} from 'react-native';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import { AnimatedPressable } from './AnimatedPressable';

type ButtonVariant = 'primary' | 'secondary' | 'orange' | 'danger' | 'ghost';

interface AppButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function AppButton({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  icon,
  style,
  accessibilityLabel
}: AppButtonProps) {
  const isDisabled = disabled || loading;

  const containerStyle = [
    styles.base,
    variant === 'primary' && styles.primary,
    variant === 'secondary' && styles.secondary,
    variant === 'orange' && styles.orange,
    variant === 'danger' && styles.danger,
    variant === 'ghost' && styles.ghost,
    isDisabled && styles.disabled,
    style
  ];

  const textStyle = [
    styles.textBase,
    (variant === 'primary' || variant === 'orange' || variant === 'danger') && styles.textLight,
    variant === 'secondary' && styles.textBlue,
    variant === 'ghost' && styles.textPrimary
  ];

  const spinnerColor =
    variant === 'secondary' || variant === 'ghost' ? Palette.primaryBlue : Palette.white;

  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={containerStyle}
    >
      {loading ? (
        <ActivityIndicator size="small" color={spinnerColor} />
      ) : (
        <View style={styles.content}>
          {icon}
          <Text style={textStyle}>{label}</Text>
        </View>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 46,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    alignItems: 'center',
    justifyContent: 'center'
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm
  },
  primary: {
    backgroundColor: Palette.primaryBlue
  },
  secondary: {
    backgroundColor: Palette.softBlue,
    borderWidth: 1,
    borderColor: Palette.blueBorder
  },
  orange: {
    backgroundColor: Palette.orange
  },
  danger: {
    backgroundColor: Palette.error
  },
  ghost: {
    backgroundColor: 'transparent'
  },
  disabled: {
    opacity: 0.55
  },
  textBase: {
    ...Typography.bodyStrong,
    textAlign: 'center',
    flexShrink: 1
  },
  textLight: {
    color: Palette.white
  },
  textBlue: {
    color: Palette.primaryBlue
  },
  textPrimary: {
    color: Palette.textPrimary
  }
});
