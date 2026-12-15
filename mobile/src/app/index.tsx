import { Redirect } from 'expo-router';
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { getPortalHomeRoute, isPortalRoleSupported, useAuthStore } from '@/store/authStore';
import { Brand, Palette, Spacing, Typography } from '@/theme/tokens';

export default function IndexGate() {
  const initialized = useAuthStore((s) => s.initialized);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);

  if (!initialized) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color={Palette.primaryBlue} />
        <Text style={styles.title}>{Brand.name}</Text>
        <Text style={styles.subtitle}>Preparing your workspace...</Text>
      </View>
    );
  }

  if (isAuthenticated && user?.mustChangePassword) {
    return <Redirect href="/(auth)/change-password" />;
  }

  if (isAuthenticated && user && isPortalRoleSupported(user.role)) {
    return <Redirect href={getPortalHomeRoute(user.role)} />;
  }

  return <Redirect href="/(auth)/login" />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    padding: Spacing.xxl
  },
  title: {
    ...Typography.title,
    color: Palette.primaryBlue
  },
  subtitle: {
    ...Typography.body,
    color: Palette.textSecondary
  }
});
