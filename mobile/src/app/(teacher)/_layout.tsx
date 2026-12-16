import { Redirect, Stack } from 'expo-router';
import React from 'react';
import { useAuthStore } from '@/store/authStore';
import { Palette } from '@/theme/tokens';

export default function TeacherLayout() {
  const initialized = useAuthStore((s) => s.initialized);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);

  if (initialized && (!isAuthenticated || user?.role !== 'TEACHER')) {
    return <Redirect href="/(auth)/login" />;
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
      <Stack.Screen name="assessments/index" options={{ title: 'Class Tests & Exams' }} />
      <Stack.Screen name="assessments/new" options={{ title: 'Create Class Test' }} />
      <Stack.Screen name="assessments/[assessmentId]" options={{ title: 'Enter Marks' }} />
      <Stack.Screen name="students/import" options={{ title: 'Bulk Student Import' }} />
      <Stack.Screen name="students/[studentId]" options={{ title: 'Student Progress' }} />
      <Stack.Screen name="lectures/index" options={{ title: 'Lectures Conducted' }} />
      <Stack.Screen name="profile" options={{ title: 'Teacher Profile' }} />
    </Stack>
  );
}
