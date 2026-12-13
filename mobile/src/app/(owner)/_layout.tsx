import { Redirect, Stack } from 'expo-router';
import React from 'react';
import { useAuthStore } from '@/store/authStore';
import { Palette } from '@/theme/tokens';

export default function OwnerLayout() {
  const initialized = useAuthStore((s) => s.initialized);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);

  if (initialized && (!isAuthenticated || user?.role !== 'OWNER')) {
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
      <Stack.Screen name="branches/index" options={{ title: 'Branches' }} />
      <Stack.Screen name="branches/[branchId]" options={{ title: 'Branch Details' }} />
      <Stack.Screen name="students/new" options={{ title: 'Add Student' }} />
      <Stack.Screen name="students/import" options={{ title: 'Bulk Student Import' }} />
      <Stack.Screen name="students/[studentId]" options={{ title: 'Student Profile' }} />
      <Stack.Screen name="teachers/index" options={{ title: 'Teachers' }} />
      <Stack.Screen name="teachers/[teacherId]" options={{ title: 'Teacher Assignments' }} />
      <Stack.Screen name="classes/index" options={{ title: 'Classes & Subjects' }} />
      <Stack.Screen name="timetable/index" options={{ title: 'Timetable' }} />
      <Stack.Screen name="fees/plans" options={{ title: 'Standard Fee Plans' }} />
      <Stack.Screen name="fees/assign" options={{ title: 'Assign Student Fee' }} />
      <Stack.Screen name="fees/record-payment" options={{ title: 'Record Payment' }} />
    </Stack>
  );
}
