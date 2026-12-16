import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { AppButton } from '@/components/ui/AppButton';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTeacherHome } from '@/hooks/useTeacherData';
import { getErrorMessage } from '@/lib/apiClient';
import { queryClient } from '@/lib/queryClient';
import type { ImportJobResult } from '@/services/ownerApi';
import { teacherApi } from '@/services/teacherApi';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import { createIdempotencyKey } from '@/utils/format';

const STUDENT_TARGET_FIELDS = [
  { key: 'fullName', label: 'Student Name *' },
  { key: 'phone', label: 'Student Phone *' },
  { key: 'guardianName', label: 'Guardian Name *' },
  { key: 'guardianPhone', label: 'Guardian Phone *' },
  { key: 'studentCode', label: 'Student Code' },
  { key: 'email', label: 'Email' },
  { key: 'guardianRelation', label: 'Relation' },
  { key: 'admissionDate', label: 'Admission Date' },
  { key: 'notes', label: 'Notes' }
] as const;

function triggerWebBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function TeacherStudentImportScreen() {
  const homeQuery = useTeacherHome();

  const assignedBatches = useMemo(() => {
    const map = new Map<string, { id: string; name: string; branchName: string }>();
    for (const a of homeQuery.data?.assignments ?? []) {
      if (!map.has(a.classBatchId)) {
        map.set(a.classBatchId, {
          id: a.classBatchId,
          name: a.classBatchName,
          branchName: a.branchName
        });
      }
    }
    return Array.from(map.values());
  }, [homeQuery.data?.assignments]);

  const [selectedBatchId, setSelectedBatchId] = useState('');
  const activeBatchId = selectedBatchId || assignedBatches[0]?.id || '';

  const [mode, setMode] = useState<'TEMPLATE' | 'FLEXIBLE_MAPPING'>('FLEXIBLE_MAPPING');
  const [importBehavior, setImportBehavior] = useState<'CREATE_ONLY' | 'UPDATE_EXISTING'>(
    'CREATE_ONLY'
  );
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<ImportJobResult | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [confirmKey, setConfirmKey] = useState('');

  const handleDownloadTemplate = async (format: 'csv' | 'xlsx') => {
    try {
      if (Platform.OS === 'web') {
        const blob = await teacherApi.getStudentImportTemplateBlob(format);
        triggerWebBlobDownload(blob, `keyspex-student-import-template.${format}`);
        return;
      }
      const info = await teacherApi.getStudentImportTemplateInfo(format);
      const target = new File(Paths.cache, `keyspex-student-import-template.${format}`);
      const downloaded = await File.downloadFileAsync(info.url, target, {
        headers: info.headers,
        idempotent: true
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(downloaded.uri);
      } else {
        Alert.alert('Downloaded', `Saved template to ${downloaded.uri}`);
      }
    } catch (err) {
      Alert.alert('Template Download Failed', getErrorMessage(err));
    }
  };

  const handleDownloadErrors = async () => {
    if (!job) return;
    try {
      if (Platform.OS === 'web') {
        const blob = await teacherApi.getStudentImportErrorsBlob(job.jobId);
        triggerWebBlobDownload(blob, `import-errors-${job.jobId}.csv`);
        return;
      }
      const info = await teacherApi.getStudentImportErrorsInfo(job.jobId);
      const target = new File(Paths.cache, `import-errors-${job.jobId}.csv`);
      const downloaded = await File.downloadFileAsync(info.url, target, {
        headers: info.headers,
        idempotent: true
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(downloaded.uri);
      } else {
        Alert.alert('Downloaded', `Saved error report to ${downloaded.uri}`);
      }
    } catch (err) {
      Alert.alert('Download Failed', getErrorMessage(err));
    }
  };

  const handlePickAndPreview = async () => {
    if (!activeBatchId) {
      Alert.alert('Batch Required', 'Select an assigned class/batch first.');
      return;
    }

    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: [
          'text/csv',
          'text/comma-separated-values',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        ],
        copyToCacheDirectory: true
      });
      if (picked.canceled || !picked.assets[0]) return;

      const asset = picked.assets[0];
      setBusy(true);
      const preview = await teacherApi.previewStudentImport({
        classBatchId: activeBatchId,
        mode,
        importBehavior,
        file: {
          uri: asset.uri,
          name: asset.name,
          type: asset.mimeType ?? 'text/csv'
        }
      });

      setJob(preview);
      setMapping(preview.columnMapping ?? {});
      setConfirmKey(createIdempotencyKey('timp'));
    } catch (err) {
      Alert.alert('Preview Failed', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleApplyMapping = async () => {
    if (!job) return;
    setBusy(true);
    try {
      const updated = await teacherApi.updateStudentImportMapping(job.jobId, {
        columnMapping: mapping,
        importBehavior
      });
      setJob(updated);
    } catch (err) {
      Alert.alert('Mapping Update Failed', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!job) return;
    setBusy(true);
    try {
      const confirmed = await teacherApi.confirmStudentImport(
        job.jobId,
        confirmKey || createIdempotencyKey('timp')
      );
      setJob(confirmed);
      await queryClient.invalidateQueries({ queryKey: ['teacher'] });
      Alert.alert(
        'Students Imported',
        `Created: ${confirmed.summary.created}\nUpdated: ${confirmed.summary.updated}\nSkipped duplicates: ${confirmed.summary.skipped}\nInvalid/Failed: ${confirmed.summary.failed}\n\nUnique Student Logins: ${confirmed.summary.studentCredentialsCreated ?? 0}\nUnique Parent Logins: ${confirmed.summary.parentCredentialsCreated ?? 0}\n\nYour Institute Owner can view & share all generated passwords in User Management.`
      );
    } catch (err) {
      Alert.alert('Confirm Failed', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const cycleHeaderForField = (fieldKey: string) => {
    if (!job) return;
    const options = ['', ...job.detectedHeaders];
    const current = mapping[fieldKey] ?? '';
    const idx = options.indexOf(current);
    const next = options[(idx + 1) % options.length] ?? '';
    setMapping((prev) => {
      const copy = { ...prev };
      if (next) {
        copy[fieldKey] = next;
      } else {
        delete copy[fieldKey];
      }
      return copy;
    });
  };

  if (homeQuery.isLoading) {
    return (
      <View style={styles.pad}>
        <LoadingSkeleton count={3} />
      </View>
    );
  }

  if (assignedBatches.length === 0) {
    return (
      <View style={styles.pad}>
        <EmptyState
          title="No assigned classes"
          message="Ask your institute owner to assign you to a class/batch before importing students."
        />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <GlassCard variant="blue">
        <Text style={styles.heroTitle}>Bulk Student Import</Text>
        <Text style={styles.heroSub}>
          Import 100+ students & guardians at once from CSV or Excel (.xlsx). Unique Student &
          Parent login credentials are automatically generated for your class.
        </Text>
        <View style={styles.tplRow}>
          <AppButton
            label="CSV Template"
            variant="secondary"
            icon={<Download size={14} color={Palette.primaryBlue} />}
            onPress={() => void handleDownloadTemplate('csv')}
            style={styles.flexBtn}
          />
          <AppButton
            label="XLSX Template"
            variant="secondary"
            icon={<FileSpreadsheet size={14} color={Palette.primaryBlue} />}
            onPress={() => void handleDownloadTemplate('xlsx')}
            style={styles.flexBtn}
          />
        </View>
      </GlassCard>

      <SurfaceCard style={styles.card}>
        <Text style={styles.sectionTitle}>1. Target Assigned Batch & Options</Text>
        <Text style={styles.label}>Assigned Class/Batch *</Text>
        <View style={styles.chipRow}>
          {assignedBatches.map((b) => {
            const active = b.id === activeBatchId;
            return (
              <TouchableOpacity
                key={b.id}
                onPress={() => setSelectedBatchId(b.id)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {b.name} ({b.branchName})
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.label}>Mode</Text>
        <View style={styles.chipRow}>
          {(['FLEXIBLE_MAPPING', 'TEMPLATE'] as const).map((m) => {
            const active = mode === m;
            return (
              <TouchableOpacity
                key={m}
                onPress={() => setMode(m)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {m === 'FLEXIBLE_MAPPING' ? 'Flexible Column Mapping' : 'Standard Template'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.label}>Duplicate Handling</Text>
        <View style={styles.chipRow}>
          {(['CREATE_ONLY', 'UPDATE_EXISTING'] as const).map((b) => {
            const active = importBehavior === b;
            return (
              <TouchableOpacity
                key={b}
                onPress={() => setImportBehavior(b)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {b === 'CREATE_ONLY' ? 'Create New & Flag Duplicates' : 'Update Existing Matches'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <AppButton
          label="Select Spreadsheet & Preview"
          icon={<Upload size={16} color={Palette.white} />}
          onPress={() => void handlePickAndPreview()}
          loading={busy}
        />
      </SurfaceCard>

      {job ? (
        <>
          <SurfaceCard style={styles.card}>
            <Text style={styles.sectionTitle}>2. Preview Summary</Text>
            <View style={styles.badgeGrid}>
              <StatusBadge label={`Total: ${job.summary.total}`} tone="neutral" />
              <StatusBadge label={`Valid: ${job.summary.valid}`} tone="success" />
              <StatusBadge label={`Duplicates: ${job.summary.duplicate}`} tone="warning" />
              <StatusBadge label={`Invalid: ${job.summary.invalid}`} tone="error" />
            </View>

            {job.status === 'CONFIRMED' ? (
              <View style={styles.confirmedBox}>
                <CheckCircle2 size={16} color={Palette.success} />
                <Text style={styles.confirmedText}>
                  Confirmed: {job.summary.created} created, {job.summary.updated} updated,{' '}
                  {job.summary.skipped} skipped, {job.summary.failed} failed. Student credentials:{' '}
                  {job.summary.studentCredentialsCreated ?? 0}, Parent credentials:{' '}
                  {job.summary.parentCredentialsCreated ?? 0}.
                </Text>
              </View>
            ) : null}

            {job.summary.invalid > 0 || job.summary.duplicate > 0 ? (
              <AppButton
                label="Download Error / Issue CSV"
                variant="secondary"
                icon={<Download size={14} color={Palette.primaryBlue} />}
                onPress={() => void handleDownloadErrors()}
              />
            ) : null}
          </SurfaceCard>

          {job.status === 'PREVIEW' ? (
            <SurfaceCard style={styles.card}>
              <Text style={styles.sectionTitle}>3. Column Mapping (Tap to cycle)</Text>
              {STUDENT_TARGET_FIELDS.map((field) => (
                <TouchableOpacity
                  key={field.key}
                  onPress={() => cycleHeaderForField(field.key)}
                  style={styles.mappingRow}
                >
                  <Text style={styles.mapTarget}>{field.label}</Text>
                  <Text style={styles.mapSource}>{mapping[field.key] || 'Not mapped'}</Text>
                </TouchableOpacity>
              ))}
              <View style={styles.actionRow}>
                <AppButton
                  label="Re-validate Mapping"
                  variant="secondary"
                  onPress={() => void handleApplyMapping()}
                  loading={busy}
                  style={styles.flexBtn}
                />
                <AppButton
                  label="Confirm Import"
                  variant="orange"
                  onPress={() => void handleConfirm()}
                  loading={busy}
                  disabled={job.summary.valid === 0 && importBehavior === 'CREATE_ONLY'}
                  style={styles.flexBtn}
                />
              </View>
            </SurfaceCard>
          ) : null}

          <SurfaceCard style={styles.card}>
            <Text style={styles.sectionTitle}>Row Preview (First 25)</Text>
            {job.rows.slice(0, 25).map((row) => (
              <View key={row.rowNumber} style={styles.previewRow}>
                <View style={styles.previewTop}>
                  <Text style={styles.rowTitle}>
                    Row {row.rowNumber}: {row.normalized.fullName || '(No name)'}
                  </Text>
                  <StatusBadge
                    label={row.status}
                    tone={
                      row.status === 'VALID'
                        ? 'success'
                        : row.status === 'DUPLICATE'
                          ? 'warning'
                          : 'error'
                    }
                  />
                </View>
                {row.duplicateReason ? (
                  <Text style={styles.warnText}>{row.duplicateReason}</Text>
                ) : null}
                {row.rowErrors.length > 0 ? (
                  <Text style={styles.errText}>{row.rowErrors.join('; ')}</Text>
                ) : null}
              </View>
            ))}
          </SurfaceCard>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { padding: Spacing.lg },
  container: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxxl,
    backgroundColor: Palette.background
  },
  heroTitle: { ...Typography.title, color: Palette.white },
  heroSub: { ...Typography.body, color: 'rgba(255,255,255,0.88)', marginTop: 4 },
  tplRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  flexBtn: { flex: 1 },
  card: { gap: Spacing.md },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  label: { ...Typography.caption, color: Palette.textPrimary, fontWeight: '600' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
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
  badgeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  confirmedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.successSoft,
    borderRadius: Radii.md,
    padding: Spacing.md
  },
  confirmedText: { ...Typography.caption, color: Palette.success, flex: 1 },
  mappingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border
  },
  mapTarget: { ...Typography.bodyStrong, color: Palette.textPrimary },
  mapSource: { ...Typography.caption, color: Palette.primaryBlue, fontWeight: '700' },
  actionRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  previewRow: {
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
    gap: 4
  },
  previewTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm
  },
  rowTitle: { ...Typography.bodyStrong, color: Palette.textPrimary, flex: 1 },
  warnText: { ...Typography.caption, color: Palette.deepOrange },
  errText: { ...Typography.caption, color: Palette.error }
});
