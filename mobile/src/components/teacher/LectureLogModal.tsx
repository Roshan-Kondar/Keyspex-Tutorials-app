import { BookCheck, X } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { AppButton } from '@/components/ui/AppButton';
import { useTeacherMutations } from '@/hooks/useTeacherData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { TeacherPortalAssignment, TeacherTimetableSlot } from '@/types/api';

interface LectureLogModalProps {
  visible: boolean;
  onClose: () => void;
  assignments: TeacherPortalAssignment[];
  prefillSlot?: TeacherTimetableSlot | null;
  defaultDateKey?: string;
}

function LectureLogFormContent({
  onClose,
  assignments,
  prefillSlot,
  defaultDateKey
}: Omit<LectureLogModalProps, 'visible'>) {
  const { createLecture } = useTeacherMutations();
  const initialAssignmentId =
    (prefillSlot
      ? assignments.find(
          (a) =>
            a.classBatchId === prefillSlot.classBatchId && a.subjectId === prefillSlot.subjectId
        )?.id
      : undefined) ??
    assignments[0]?.id ??
    '';

  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>(initialAssignmentId);
  const [dateKey, setDateKey] = useState(
    defaultDateKey ?? new Date().toISOString().slice(0, 10)
  );
  const [durationText, setDurationText] = useState(
    String(prefillSlot?.durationMinutes || 60)
  );
  const [topicCovered, setTopicCovered] = useState('');
  const [notes, setNotes] = useState('');

  const activeAssignment =
    assignments.find((a) => a.id === selectedAssignmentId) ?? assignments[0] ?? null;

  const handleSave = async () => {
    const classBatchId = prefillSlot?.classBatchId ?? activeAssignment?.classBatchId;
    const subjectId = prefillSlot?.subjectId ?? activeAssignment?.subjectId;
    if (!classBatchId || !subjectId) {
      Alert.alert('Assignment Required', 'Select an assigned class and subject.');
      return;
    }
    if (topicCovered.trim().length < 2) {
      Alert.alert('Topic Required', 'Enter the topic covered in this lecture.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey.trim())) {
      Alert.alert('Invalid Date', 'Date must be in YYYY-MM-DD format.');
      return;
    }
    const duration = Number.parseInt(durationText, 10);
    if (!Number.isFinite(duration) || duration < 5 || duration > 480) {
      Alert.alert('Invalid Duration', 'Duration must be between 5 and 480 minutes.');
      return;
    }

    try {
      await createLecture.mutateAsync({
        classBatchId,
        subjectId,
        timetableEntryId: prefillSlot?.id ?? null,
        dateKey: dateKey.trim(),
        startTime: prefillSlot?.startTime,
        endTime: prefillSlot?.endTime,
        durationMinutes: duration,
        topicCovered: topicCovered.trim(),
        notes: notes.trim() || undefined
      });
      onClose();
    } catch (err) {
      Alert.alert('Could Not Log Lecture', getErrorMessage(err));
    }
  };

  return (
    <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <BookCheck size={18} color={Palette.primaryBlue} />
          <Text style={styles.title}>Log Conducted Lecture</Text>
        </View>
        <TouchableOpacity onPress={onClose} hitSlop={8}>
          <X size={18} color={Palette.textSecondary} />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.bodyScroll} contentContainerStyle={styles.bodyContent}>
        {prefillSlot ? (
          <View style={styles.slotBanner}>
            <Text style={styles.slotTitle}>
              {prefillSlot.subjectName} • {prefillSlot.classBatchName}
            </Text>
            <Text style={styles.slotMeta}>
              {prefillSlot.startTime} – {prefillSlot.endTime}
              {prefillSlot.room ? ` • Room ${prefillSlot.room}` : ''}
            </Text>
          </View>
        ) : (
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Class & Subject *</Text>
            <View style={styles.chipWrap}>
              {assignments.map((a) => {
                const active = a.id === activeAssignment?.id;
                return (
                  <TouchableOpacity
                    key={a.id}
                    onPress={() => setSelectedAssignmentId(a.id)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {a.classBatchName} • {a.subjectCode || a.subjectName}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        <View style={styles.rowFields}>
          <View style={styles.halfField}>
            <Text style={styles.label}>Date (YYYY-MM-DD) *</Text>
            <TextInput
              value={dateKey}
              onChangeText={setDateKey}
              placeholder="2026-12-16"
              placeholderTextColor={Palette.textMuted}
              style={styles.input}
            />
          </View>
          <View style={styles.halfField}>
            <Text style={styles.label}>Duration (mins) *</Text>
            <TextInput
              value={durationText}
              onChangeText={setDurationText}
              keyboardType="number-pad"
              placeholder="60"
              placeholderTextColor={Palette.textMuted}
              style={styles.input}
            />
          </View>
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Topic Covered *</Text>
          <TextInput
            value={topicCovered}
            onChangeText={setTopicCovered}
            placeholder="e.g. Quadratic Formula & Discriminant"
            placeholderTextColor={Palette.textMuted}
            style={styles.input}
          />
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Session Notes (Optional)</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="Homework assigned, key concepts revised..."
            placeholderTextColor={Palette.textMuted}
            multiline
            numberOfLines={3}
            style={[styles.input, styles.textArea]}
          />
        </View>
      </ScrollView>

      <AppButton
        label="Save Lecture Log"
        loading={createLecture.isPending}
        onPress={() => void handleSave()}
      />
    </Pressable>
  );
}

export function LectureLogModal({
  visible,
  onClose,
  assignments,
  prefillSlot,
  defaultDateKey
}: LectureLogModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        {visible ? (
          <LectureLogFormContent
            key={`${prefillSlot?.id ?? 'manual'}-${defaultDateKey ?? 'today'}`}
            onClose={onClose}
            assignments={assignments}
            prefillSlot={prefillSlot}
            defaultDateKey={defaultDateKey}
          />
        ) : null}
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 36, 66, 0.45)',
    justifyContent: 'center',
    padding: Spacing.lg
  },
  card: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: Spacing.lg,
    gap: Spacing.md,
    maxHeight: '85%'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  title: {
    ...Typography.section,
    color: Palette.textPrimary
  },
  bodyScroll: {
    flexGrow: 0
  },
  bodyContent: {
    gap: Spacing.md
  },
  slotBanner: {
    backgroundColor: Palette.softBlue,
    borderWidth: 1,
    borderColor: Palette.blueBorder,
    borderRadius: Radii.md,
    padding: Spacing.md,
    gap: 2
  },
  slotTitle: {
    ...Typography.bodyStrong,
    color: Palette.primaryBlue
  },
  slotMeta: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  fieldGroup: {
    gap: 6
  },
  label: {
    ...Typography.caption,
    color: Palette.textSecondary,
    fontWeight: '600'
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm
  },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.border
  },
  chipActive: {
    backgroundColor: Palette.primaryBlue,
    borderColor: Palette.deepBlue
  },
  chipText: {
    ...Typography.caption,
    color: Palette.textPrimary,
    fontWeight: '600'
  },
  chipTextActive: {
    color: Palette.white
  },
  rowFields: {
    flexDirection: 'row',
    gap: Spacing.sm
  },
  halfField: {
    flex: 1,
    gap: 6
  },
  input: {
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.md,
    backgroundColor: Palette.background,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    ...Typography.body,
    color: Palette.textPrimary
  },
  textArea: {
    minHeight: 76,
    textAlignVertical: 'top'
  }
});
