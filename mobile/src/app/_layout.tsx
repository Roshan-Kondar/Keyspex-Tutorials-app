import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { queryClient } from '@/lib/queryClient';
import { credentialStorage } from '@/lib/storage';
import { ownerApi } from '@/services/ownerApi';
import { isPortalRoleSupported, useAuthStore } from '@/store/authStore';
import { Palette } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const setSession = useAuthStore((s) => s.setSession);
  const clearSession = useAuthStore((s) => s.clearSession);

  useEffect(() => {
    let active = true;

    async function bootstrapSession() {
      try {
        const { accessToken, refreshToken } = await credentialStorage.getTokens();
        if (!accessToken && !refreshToken) {
          if (active) clearSession();
          return;
        }
        if (refreshToken) {
          const refreshed = await ownerApi.refresh(refreshToken);
          if (!isPortalRoleSupported(refreshed.user.role)) {
            await credentialStorage.clearTokens();
            if (active) clearSession();
            return;
          }
          await credentialStorage.saveTokens(refreshed.accessToken, refreshed.refreshToken);
          if (active) setSession(refreshed.user);
          return;
        }
        const profile = await ownerApi.getOwnerProfile();
        if (active) {
          setSession({
            id: profile.owner.id,
            name: profile.owner.name,
            email: profile.owner.email,
            role: profile.owner.role,
            instituteId: profile.institute.id,
            instituteName: profile.institute.name,
            currency: profile.institute.currency,
            mustChangePassword: false
          });
        }
      } catch {
        await credentialStorage.clearTokens();
        if (active) clearSession();
      } finally {
        SplashScreen.hideAsync().catch(() => {});
      }
    }

    void bootstrapSession();
    return () => {
      active = false;
    };
  }, [clearSession, setSession]);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Palette.background } }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(owner)" />
          <Stack.Screen name="(student)" />
          <Stack.Screen name="(parent)" />
        </Stack>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
