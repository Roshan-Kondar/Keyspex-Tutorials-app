import { Stack } from 'expo-router';
import React from 'react';
import { Palette } from '@/theme/tokens';

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: Palette.background }
      }}
    />
  );
}
