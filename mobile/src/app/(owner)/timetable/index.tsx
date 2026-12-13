import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { AppButton } from '@/components/ui/AppButton';
import { FormField } from '@/components/ui/FormField';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import {
  useBranches,
  useClasses,
  useOwnerMutations,
  useSubjects,
  useTeachers,
  useTimetable
} from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { DayOfWeek } from '@/types/api';

const DAYS: DayOfWeek[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY'
];

export default function TimetableScreen() {
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>('MONDAY');
  const [showAdd, setShowAdd] = useState(false);

  const { data: branches } = useBranches('ACTIVE');
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const branchId = selectedBranchId ?? branches?.[0]?.id ?? '';
  const { data: classes } = useClasses(branchId || 'ALL');
  const { data: subjects } = useSubjects();
  const { data: teachers } = useTeachers(branchId || 'ALL');
  const { data: entries, isLoading, isError, error, refetch } = useTimetable(selectedDay);
  const { createTimetableEntry } = useOwnerMutations();

  const [classBatchId, setClassBatchId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [room, setRoom] = useState('R101');
  const [periodLabel, setPeriodLabel] = useState('Term-1');
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);

  const handleCreate = async () => {
    setConflictMsg(null);
    if (!branchId || !classBatchId || !subjectId || !teacherId) {
      Alert.alert('Missing Fields', 'Select branch, batch, subject, and teacher.');
      return;
    }

    try {
      await createTimetableEntry.mutateAsync({
        branchId,
        classBatchId,
        subjectId,
        teacherId,
        dayOfWeek: selectedDay,
        startTime: startTime.trim(),
        endTime: endTime.trim(),
        room: room.trim() || undefined,
        periodLabel: periodLabel.trim() || 'Current Term'
      });
      setShowAdd(false);
    } catch (err) {
      const msg = getErrorMessage(err);
      setConflictMsg(msg);
      Alert.alert('Schedule Conflict / Error', msg);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.topRow}>
          <Text style={styles.subtitle}>Weekly view & overlap conflict check</Text>
          <AppButton
            label={showAdd ? 'Close' : 'Add Slot'}
            variant={showAdd ? 'secondary' : 'primary'}
            onPress={() => {
              setConflictMsg(null);
              setShowAdd((p) => !p);
            }}
            style={styles.topBtn}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayRow}>
          {DAYS.map((day) => {
            const active = selectedDay === day;
            return (
              <TouchableOpacity
                key={day}
                onPress={() => setSelectedDay(day)}
                style={[styles.dayChip, active && styles.dayChipActive]}
              >
                <Text style={[styles.dayText, active && styles.dayTextActive]}>
                  {day.slice(0, 3)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {showAdd ? (
          <SurfaceCard style={styles.card}>
            <Text style={styles.sectionTitle}>Add Session for {selectedDay}</Text>
            {conflictMsg ? (
              <View style={styles.conflictBox}>
                <Text style={styles.conflictText}>{conflictMsg}</Text>
              </View>
            ) : null}

            <Text style={styles.label}>Branch *</Text>
            <View style={styles.chipWrap}>
              {(branches ?? []).map((b) => (
                <TouchableOpacity
                  key={b.id}
                  onPress={() => {
                    setSelectedBranchId(b.id);
                    setClassBatchId('');
                  }}
                  style={[styles.chip, branchId === b.id && styles.chipActive]}
                >
                  <Text style={[styles.chipText, branchId === b.id && styles.chipTextActive]}>
                    {b.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Class / Batch *</Text>
            <View style={styles.chipWrap}>
              {(classes ?? [])
                .filter((c) => c.branchId === branchId)
                .map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    onPress={() => setClassBatchId(c.id)}
                    style={[styles.chip, classBatchId === c.id && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, classBatchId === c.id && styles.chipTextActive]}>
                      {c.name}
                    </Text>
                  </TouchableOpacity>
                ))}
            </View>

            <Text style={styles.label}>Subject *</Text>
            <View style={styles.chipWrap}>
              {(subjects ?? []).map((s) => (
                <TouchableOpacity
                  key={s.id}
                  onPress={() => setSubjectId(s.id)}
                  style={[styles.chip, subjectId === s.id && styles.chipActive]}
                >
                  <Text style={[styles.chipText, subjectId === s.id && styles.chipTextActive]}>
                    {s.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Teacher *</Text>
            <View style={styles.chipWrap}>
              {(teachers ?? []).map((t) => (
                <TouchableOpacity
                  key={t.id}
                  onPress={() => setTeacherId(t.id)}
                  style={[styles.chip, teacherId === t.id && styles.chipActive]}
                >
                  <Text style={[styles.chipText, teacherId === t.id && styles.chipTextActive]}>
                    {t.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.timeRow}>
              <View style={styles.flex}>
                <FormField label="Start (HH:mm)" required value={startTime} onChangeText={setStartTime} />
              </View>
              <View style={styles.flex}>
                <FormField label="End (HH:mm)" required value={endTime} onChangeText={setEndTime} />
              </View>
            </View>

            <FormField label="Room (Optional)" value={room} onChangeText={setRoom} placeholder="R101" />
            <FormField
              label="Timetable Period"
              required
              value={periodLabel}
              onChangeText={setPeriodLabel}
              placeholder="Term-1"
            />

            <AppButton
              label="Save Timetable Entry"
              onPress={() => void handleCreate()}
              loading={createTimetableEntry.isPending}
            />
          </SurfaceCard>
        ) : null}

        {isLoading ? (
          <LoadingSkeleton count={3} />
        ) : isError ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        ) : (entries ?? []).length === 0 ? (
          <EmptyState
            title={`No sessions on ${selectedDay}`}
            message="Add a class session to verify teacher, batch, and room availability automatically."
            actionLabel="Add Slot"
            onAction={() => setShowAdd(true)}
          />
        ) : (
          (entries ?? []).map((item) => (
            <SurfaceCard key={item.id} style={styles.entryCard}>
              <View style={styles.entryHeader}>
                <Text style={styles.timeSlot}>
                  {item.startTime} – {item.endTime}
                </Text>
                <StatusBadge label={item.periodLabel} tone="info" />
              </View>
              <Text style={styles.subjectTitle}>
                {item.subjectName ?? 'Subject'} • {item.classBatchName ?? 'Batch'}
              </Text>
              <Text style={styles.entryMeta}>
                {item.teacherName ?? 'Teacher'} • {item.branchName ?? 'Branch'}
                {item.room ? ` • Room ${item.room}` : ''}
              </Text>
            </SurfaceCard>
          ))
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Palette.background },
  container: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxxl },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  subtitle: { ...Typography.body, color: Palette.textSecondary, flex: 1 },
  topBtn: { minHeight: 38, paddingHorizontal: Spacing.md },
  dayRow: { gap: Spacing.sm },
  dayChip: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: 9,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border
  },
  dayChipActive: { backgroundColor: Palette.primaryBlue, borderColor: Palette.deepBlue },
  dayText: { ...Typography.caption, color: Palette.textPrimary, fontWeight: '700' },
  dayTextActive: { color: Palette.white },
  card: { gap: Spacing.md },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  conflictBox: {
    backgroundColor: Palette.errorSoft,
    borderWidth: 1,
    borderColor: '#F5B8B8',
    borderRadius: Radii.md,
    padding: Spacing.md
  },
  conflictText: { ...Typography.caption, color: Palette.error },
  label: { ...Typography.caption, color: Palette.textPrimary, fontWeight: '600' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.border
  },
  chipActive: { backgroundColor: Palette.primaryBlue, borderColor: Palette.deepBlue },
  chipText: { ...Typography.caption, color: Palette.textPrimary, fontWeight: '600' },
  chipTextActive: { color: Palette.white },
  timeRow: { flexDirection: 'row', gap: Spacing.md },
  entryCard: { gap: 4 },
  entryHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  timeSlot: { ...Typography.bodyStrong, color: Palette.primaryBlue },
  subjectTitle: { ...Typography.section, color: Palette.textPrimary },
  entryMeta: { ...Typography.caption, color: Palette.textSecondary }
});
