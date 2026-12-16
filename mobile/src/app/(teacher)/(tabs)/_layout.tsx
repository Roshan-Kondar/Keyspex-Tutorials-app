import { BlurView } from 'expo-blur';
import { Tabs } from 'expo-router';
import { BookOpenText, CalendarClock, Home, TrendingUp } from 'lucide-react-native';
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Palette, Radii, Shadows } from '@/theme/tokens';

function TeacherTabBarBackground() {
  if (Platform.OS !== 'web') {
    return <BlurView intensity={45} tint="light" style={styles.blurFill} />;
  }
  return <View style={styles.webGlassFill} />;
}

export default function TeacherTabsLayout() {
  const insets = useSafeAreaInsets();
  const bottomOffset = Math.max(12, insets.bottom + 6);

  return (
    <Tabs
      safeAreaInsets={{ bottom: 0 }}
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
        tabBarLabelStyle: {
          fontSize: 11,
          lineHeight: 14,
          fontWeight: '600'
        },
        tabBarStyle: [styles.tabBar, Shadows.elevated, { bottom: bottomOffset }],
        tabBarBackground: TeacherTabBarBackground
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => <Home size={21} color={color} />
        }}
      />
      <Tabs.Screen
        name="timetable"
        options={{
          title: 'Timetable',
          tabBarIcon: ({ color }) => <CalendarClock size={21} color={color} />
        }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          title: 'Progress',
          tabBarIcon: ({ color }) => <TrendingUp size={21} color={color} />
        }}
      />
      <Tabs.Screen
        name="materials"
        options={{
          title: 'Materials',
          tabBarIcon: ({ color }) => <BookOpenText size={21} color={color} />
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 14,
    height: 66,
    paddingTop: 6,
    paddingBottom: 6,
    borderRadius: Radii.xl,
    borderTopWidth: 1,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: 'transparent'
  },
  blurFill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: Radii.xl,
    overflow: 'hidden',
    backgroundColor: Palette.glassSurface
  },
  webGlassFill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: Radii.xl,
    backgroundColor: Palette.glassSurface
  }
});
