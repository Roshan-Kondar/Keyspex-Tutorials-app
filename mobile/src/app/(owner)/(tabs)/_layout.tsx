import { Tabs } from 'expo-router';
import {
  BarChart3,
  BookOpen,
  CreditCard,
  LayoutDashboard,
  ShieldCheck,
  Users
} from 'lucide-react-native';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Palette } from '@/theme/tokens';

export default function OwnerTabsLayout() {
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Palette.primaryBlue,
        tabBarInactiveTintColor: Palette.textSecondary,
        tabBarLabelPosition: 'below-icon',
        tabBarIconStyle: {
          width: 24,
          height: 22,
          marginBottom: 2
        },
        tabBarStyle: {
          backgroundColor: Palette.white,
          borderTopColor: Palette.border,
          height: 64 + insets.bottom,
          paddingBottom: Math.max(8, insets.bottom),
          paddingTop: 6
        },
        tabBarLabelStyle: {
          fontSize: 10,
          lineHeight: 13,
          fontWeight: '600'
        }
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Dashboard',
          tabBarIcon: ({ color }) => <LayoutDashboard size={21} color={color} />
        }}
      />
      <Tabs.Screen
        name="students"
        options={{
          title: 'Students',
          tabBarIcon: ({ color }) => <Users size={21} color={color} />
        }}
      />
      <Tabs.Screen
        name="academics"
        options={{
          title: 'Academics',
          tabBarIcon: ({ color }) => <BookOpen size={21} color={color} />
        }}
      />
      <Tabs.Screen
        name="fees"
        options={{
          title: 'Fees',
          tabBarIcon: ({ color }) => <CreditCard size={21} color={color} />
        }}
      />
      <Tabs.Screen
        name="analytics"
        options={{
          title: 'Analytics',
          tabBarIcon: ({ color }) => <BarChart3 size={21} color={color} />
        }}
      />
      <Tabs.Screen
        name="users"
        options={{
          title: 'User Mgmt',
          tabBarIcon: ({ color }) => <ShieldCheck size={21} color={color} />
        }}
      />
    </Tabs>
  );
}
