import { useRouter } from 'expo-router';
import {
  BookOpen,
  Building2,
  CalendarClock,
  ChevronRight,
  GraduationCap,
  Layers
} from 'lucide-react-native';
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { BranchFilterBar } from '@/components/ui/BranchFilterBar';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { StatusBadge } from '@/components/ui/StatusBadge';
import {
  useBranches,
  useClasses,
  useSubjects,
  useTeachers,
  useTimetable
} from '@/hooks/useOwnerData';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';

export default function AcademicsTabScreen() {
  const router = useRouter();
  const { data: branches } = useBranches('ACTIVE');
  const { data: teachers } = useTeachers();
  const { data: classes } = useClasses();
  const { data: subjects } = useSubjects();
  const { data: timetable } = useTimetable();

  const modules = [
    {
      title: 'Teachers & Multi-Subject Assignments',
      subtitle: `${teachers?.length ?? 0} teachers provisioned across branches`,
      icon: GraduationCap,
      tint: Palette.softBlue,
      color: Palette.primaryBlue,
      onPress: () => router.push('/(owner)/teachers')
    },
    {
      title: 'Classes, Batches & Subjects',
      subtitle: `${classes?.length ?? 0} batches • ${subjects?.length ?? 0} subjects`,
      icon: Layers,
      tint: Palette.softOrange,
      color: Palette.deepOrange,
      onPress: () => router.push('/(owner)/classes')
    },
    {
      title: 'Weekly Timetable & Conflict Check',
      subtitle: `${timetable?.length ?? 0} active scheduled lectures`,
      icon: CalendarClock,
      tint: Palette.softBlue,
      color: Palette.primaryBlue,
      onPress: () => router.push('/(owner)/timetable')
    },
    {
      title: 'Branches & Locations',
      subtitle: `${branches?.length ?? 0} active institute branches`,
      icon: Building2,
      tint: Palette.softOrange,
      color: Palette.deepOrange,
      onPress: () => router.push('/(owner)/branches')
    }
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <Text style={styles.title}>Academics & Operations</Text>
          <Text style={styles.subtitle}>
            Manage teachers, subjects, batches, branches, and conflict-free schedules.
          </Text>
        </View>

        <BranchFilterBar />

        <View style={styles.cards}>
          {modules.map((mod) => {
            const Icon = mod.icon;
            return (
              <AnimatedPressable key={mod.title} onPress={mod.onPress}>
                <SurfaceCard style={styles.navCard}>
                  <View style={[styles.iconBox, { backgroundColor: mod.tint }]}>
                    <Icon size={22} color={mod.color} />
                  </View>
                  <View style={styles.navBody}>
                    <Text style={styles.navTitle}>{mod.title}</Text>
                    <Text style={styles.navSub}>{mod.subtitle}</Text>
                  </View>
                  <ChevronRight size={18} color={Palette.textSecondary} />
                </SurfaceCard>
              </AnimatedPressable>
            );
          })}
        </View>

        <View style={styles.previewSection}>
          <View style={styles.previewHeader}>
            <BookOpen size={16} color={Palette.primaryBlue} />
            <Text style={styles.previewTitle}>Upcoming Scheduled Sessions</Text>
          </View>
          {(timetable ?? []).slice(0, 5).length === 0 ? (
            <SurfaceCard>
              <Text style={styles.emptyText}>
                No active timetable entries for this branch filter yet.
              </Text>
            </SurfaceCard>
          ) : (
            <SurfaceCard style={styles.previewList}>
              {(timetable ?? []).slice(0, 5).map((entry, idx) => (
                <View key={entry.id} style={[styles.entryRow, idx > 0 && styles.entryBorder]}>
                  <View style={styles.entryLeft}>
                    <Text style={styles.entryTitle}>
                      {entry.subjectName ?? 'Subject'} • {entry.classBatchName ?? 'Batch'}
                    </Text>
                    <Text style={styles.entrySub}>
                      {entry.dayOfWeek} {entry.startTime}–{entry.endTime} •{' '}
                      {entry.teacherName ?? 'Teacher'}
                      {entry.room ? ` • Room ${entry.room}` : ''}
                    </Text>
                  </View>
                  <StatusBadge label={entry.periodLabel} tone="info" />
                </View>
              ))}
            </SurfaceCard>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.background
  },
  scrollContent: {
    paddingBottom: Spacing.xxxl
  },
  header: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.md,
    gap: 4
  },
  title: {
    ...Typography.hero,
    color: Palette.textPrimary
  },
  subtitle: {
    ...Typography.body,
    color: Palette.textSecondary
  },
  cards: {
    padding: Spacing.lg,
    gap: Spacing.md
  },
  navCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: Radii.md,
    alignItems: 'center',
    justifyContent: 'center'
  },
  navBody: {
    flex: 1,
    gap: 2
  },
  navTitle: {
    ...Typography.section,
    color: Palette.textPrimary
  },
  navSub: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  previewSection: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs
  },
  previewTitle: {
    ...Typography.section,
    color: Palette.textPrimary
  },
  previewList: {
    paddingVertical: Spacing.xs
  },
  entryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    gap: Spacing.sm
  },
  entryBorder: {
    borderTopWidth: 1,
    borderTopColor: Palette.border
  },
  entryLeft: {
    flex: 1,
    gap: 2
  },
  entryTitle: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary
  },
  entrySub: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  emptyText: {
    ...Typography.body,
    color: Palette.textSecondary
  }
});
