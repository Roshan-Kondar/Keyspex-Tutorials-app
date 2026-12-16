import { Redirect, Stack } from 'expo-router';
import React from 'react';
import { useAuthStore } from '@/store/authStore';
import { Palette } from '@/theme/tokens';

export default function PortalLayout() {
  const initialized = useAuthStore((s) => s.initialized);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);

  const isPortalUser = user?.role === 'STUDENT' || user?.role === 'PARENT';

  if (initialized && (!isAuthenticated || !isPortalUser)) {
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
      <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen
        name="profile"
        options={{ title: user?.role === 'PARENT' ? 'Parent Profile' : 'My Profile' }}
      />
    </Stack>
  );
}
