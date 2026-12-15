import { Redirect, Stack } from 'expo-router';
import React from 'react';
import { useAuthStore } from '@/store/authStore';
import { Palette } from '@/theme/tokens';

export default function StudentLayout() {
  const initialized = useAuthStore((s) => s.initialized);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);

  if (initialized && (!isAuthenticated || user?.role !== 'STUDENT')) {
    return <Redirect href="/(auth)/login" />;
  }

  if (initialized && user?.mustChangePassword) {
    return <Redirect href="/(auth)/change-password" />;
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: Palette.white },
        headerTintColor: Palette.primaryBlue,
        headerTitleStyle: { color: Palette.textPrimary, fontWeight: '700' },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: Palette.background }
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="calendar" options={{ title: 'Academic Calendar' }} />
      <Stack.Screen name="fees" options={{ title: 'Fees & Dues' }} />
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="profile" options={{ title: 'My Profile' }} />
    </Stack>
  );
}
