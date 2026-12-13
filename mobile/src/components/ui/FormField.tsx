import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';

interface FormFieldProps extends TextInputProps {
  label: string;
  error?: string;
  helperText?: string;
  required?: boolean;
}

export function FormField({
  label,
  error,
  helperText,
  required,
  style,
  onFocus,
  onBlur,
  ...rest
}: FormFieldProps) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.container}>
      <Text style={styles.label}>
        {label}
        {required ? <Text style={styles.required}> *</Text> : null}
      </Text>
      <TextInput
        placeholderTextColor={Palette.textMuted}
        style={[
          styles.input,
          focused && styles.inputFocused,
          error ? styles.inputError : null,
          rest.multiline ? styles.multiline : null,
          style
        ]}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        {...rest}
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {!error && helperText ? <Text style={styles.helperText}>{helperText}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 6
  },
  label: {
    ...Typography.caption,
    color: Palette.textPrimary,
    fontWeight: '600'
  },
  required: {
    color: Palette.orange
  },
  input: {
    minHeight: 46,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    color: Palette.textPrimary,
    ...Typography.body
  },
  multiline: {
    minHeight: 84,
    textAlignVertical: 'top'
  },
  inputFocused: {
    borderColor: Palette.primaryBlue,
    borderWidth: 1.5
  },
  inputError: {
    borderColor: Palette.error
  },
  errorText: {
    ...Typography.caption,
    color: Palette.error
  },
  helperText: {
    ...Typography.caption,
    color: Palette.textSecondary
  }
});
