import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { CheckCircle2, Download, FileSpreadsheet, ShieldCheck, Upload } from 'lucide-react-native';
import React, { useState } from 'react';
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
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useBranches, useClasses } from '@/hooks/useOwnerData';
import { getApiBaseUrl, getErrorMessage } from '@/lib/apiClient';
import { queryClient } from '@/lib/queryClient';
import { credentialStorage } from '@/lib/storage';
import { ownerApi, type ImportJobResult } from '@/services/ownerApi';
import { useAuthStore } from '@/store/authStore';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import { createIdempotencyKey } from '@/utils/format';

const STUDENT_TARGET_FIELDS = [
  { key: 'fullName', label: 'Student Name *' },
  { key: 'phone', label: 'Student Phone *' },
  { key: 'guardianName', label: 'Guardian Name *' },
  { key: 'guardianPhone', label: 'Guardian Phone *' },
  { key: 'studentCode', label: 'Student Code' },
  { key: 'email', label: 'Email' },
  { key: 'classBatchCode', label: 'Class/Batch Code' },
  { key: 'guardianRelation', label: 'Relation' },
  { key: 'admissionDate', label: 'Admission Date' },
  { key: 'notes', label: 'Notes' }
] as const;

const TEACHER_TARGET_FIELDS = [
  { key: 'fullName', label: 'Teacher Name *' },
  { key: 'email', label: 'Email *' },
  { key: 'phone', label: 'Phone' },
  { key: 'qualification', label: 'Qualification' },
  { key: 'branchCodes', label: 'Branch Codes (optional)' }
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

export default function BulkImportScreen() {
  const router = useRouter();
  const { type } = useLocalSearchParams<{ type?: string }>();
  const selectedGlobalBranch = useAuthStore((s) => s.selectedBranchId);
  const { data: branches } = useBranches('ACTIVE');
  const [importType, setImportType] = useState<'STUDENT' | 'TEACHER'>(
    type === 'TEACHER' ? 'TEACHER' : 'STUDENT'
  );
  const [branchIdOverride, setBranchIdOverride] = useState<string | null>(null);
  const branchId =
    branchIdOverride ??
    (selectedGlobalBranch !== 'ALL' ? selectedGlobalBranch : branches?.[0]?.id ?? '');
  const [defaultBatchId, setDefaultBatchId] = useState<string | undefined>(undefined);
  const { data: classes } = useClasses(branchId || 'ALL');

  const [mode, setMode] = useState<'TEMPLATE' | 'FLEXIBLE_MAPPING'>('FLEXIBLE_MAPPING');
  const [importBehavior, setImportBehavior] = useState<'CREATE_ONLY' | 'UPDATE_EXISTING'>(
    'CREATE_ONLY'
  );
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<ImportJobResult | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [confirmKey, setConfirmKey] = useState<string>('');

  const activeTargetFields =
    importType === 'TEACHER' ? TEACHER_TARGET_FIELDS : STUDENT_TARGET_FIELDS;

  const handleDownloadTemplate = async (format: 'csv' | 'xlsx') => {
    try {
      if (Platform.OS === 'web') {
        const blob = await ownerApi.getImportTemplateBuffer(format, importType);
        triggerWebBlobDownload(
          blob,
          `keyspex-${importType.toLowerCase()}-import-template.${format}`
        );
        return;
      }
      const info = await ownerApi.getTemplateDownloadInfo(format, importType);
      const target = new File(
        Paths.cache,
        `keyspex-${importType.toLowerCase()}-template.${format}`
      );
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
      const { accessToken } = await credentialStorage.getTokens();
      const url = `${getApiBaseUrl()}/students/import/${job.jobId}/errors.csv`;
      if (Platform.OS === 'web') {
        const resp = await fetch(url, {
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined
        });
        const blob = await resp.blob();
        triggerWebBlobDownload(blob, `import-errors-${job.jobId}.csv`);
        return;
      }
      const target = new File(Paths.cache, `import-errors-${job.jobId}.csv`);
      const downloaded = await File.downloadFileAsync(url, target, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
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

  const handleDownloadCredentials = async () => {
    if (!job) return;
    try {
      if (Platform.OS === 'web') {
        const csvText = await ownerApi.getImportCredentialsCsvText(job.jobId);
        triggerWebBlobDownload(
          new Blob([csvText], { type: 'text/csv;charset=utf-8;' }),
          `keyspex-imported-credentials-${job.jobId}.csv`
        );
        return;
      }
      const info = await ownerApi.getImportCredentialsDownloadInfo(job.jobId);
      const target = new File(Paths.cache, `keyspex-imported-credentials-${job.jobId}.csv`);
      const downloaded = await File.downloadFileAsync(info.url, target, {
        headers: info.headers,
        idempotent: true
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(downloaded.uri);
      } else {
        Alert.alert('Exported', `Saved credentials CSV to ${downloaded.uri}`);
      }
    } catch (err) {
      Alert.alert('Credentials Export Failed', getErrorMessage(err));
    }
  };

  const handlePickAndPreview = async () => {
    if (!branchId) {
      Alert.alert('Branch Required', 'Select a target branch first.');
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
      const preview = await ownerApi.previewStudentImport({
        branchId,
        defaultClassBatchId: importType === 'STUDENT' ? defaultBatchId : undefined,
        importType,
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
      setConfirmKey(createIdempotencyKey('imp'));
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
      const updated = await ownerApi.updateImportMapping(job.jobId, {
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
      const confirmed = await ownerApi.confirmStudentImport(
        job.jobId,
        confirmKey || createIdempotencyKey('imp')
      );
      setJob(confirmed);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['students'] }),
        queryClient.invalidateQueries({ queryKey: ['teachers'] }),
        queryClient.invalidateQueries({ queryKey: ['classes'] }),
        queryClient.invalidateQueries({ queryKey: ['owner', 'users'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      ]);
      const classesNote =
        confirmed.summary.classesCreated && confirmed.summary.classesCreated > 0
          ? `\nClasses auto-created: ${confirmed.summary.classesCreated}`
          : '';
      const credMsg =
        importType === 'TEACHER'
          ? `Teacher Logins Created: ${confirmed.summary.teacherCredentialsCreated ?? 0}`
          : `Student Logins: ${confirmed.summary.studentCredentialsCreated ?? 0}\nParent Logins: ${confirmed.summary.parentCredentialsCreated ?? 0}${classesNote}`;
      Alert.alert(
        'Import Complete',
        `Created: ${confirmed.summary.created}\nUpdated: ${confirmed.summary.updated}\nSkipped duplicates: ${confirmed.summary.skipped}\nInvalid/Failed: ${confirmed.summary.failed}\n\n${credMsg}`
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

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <GlassCard variant="blue">
        <Text style={styles.heroTitle}>
          Bulk {importType === 'TEACHER' ? 'Teacher' : 'Student & Parent'} Import
        </Text>
        <Text style={styles.heroSub}>
          Upload CSV or Excel (.xlsx) up to 2,000 rows per batch. Unique Login IDs & passwords are
          automatically generated and saved to your User Management vault.
        </Text>

        <View style={styles.typeToggleRow}>
          {(
            [
              { id: 'STUDENT', label: 'Students (+ Parents)' },
              { id: 'TEACHER', label: 'Teachers' }
            ] as const
          ).map((t) => {
            const active = importType === t.id;
            return (
              <TouchableOpacity
                key={t.id}
                onPress={() => {
                  setImportType(t.id);
                  setJob(null);
                  setMapping({});
                }}
                style={[styles.typeToggleBtn, active && styles.typeToggleBtnActive]}
              >
                <Text style={[styles.typeToggleText, active && styles.typeToggleTextActive]}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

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
        <Text style={styles.sectionTitle}>1. Target Branch & Import Mode</Text>
        <Text style={styles.label}>
          {importType === 'TEACHER' ? 'Default Branch *' : 'Branch *'}
        </Text>
        <View style={styles.chipRow}>
          {(branches ?? []).map((b) => {
            const active = branchId === b.id;
            return (
              <TouchableOpacity
                key={b.id}
                onPress={() => {
                  setBranchIdOverride(b.id);
                  setDefaultBatchId(undefined);
                }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{b.name}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {importType === 'STUDENT' ? (
          <>
            <Text style={styles.label}>Default Batch (Optional)</Text>
            <View style={styles.chipRow}>
              <TouchableOpacity
                onPress={() => setDefaultBatchId(undefined)}
                style={[styles.chip, defaultBatchId === undefined && styles.chipActive]}
              >
                <Text style={[styles.chipText, defaultBatchId === undefined && styles.chipTextActive]}>
                  From File / None
                </Text>
              </TouchableOpacity>
              {(classes ?? [])
                .filter((c) => c.branchId === branchId)
                .map((c) => {
                  const active = defaultBatchId === c.id;
                  return (
                    <TouchableOpacity
                      key={c.id}
                      onPress={() => setDefaultBatchId(c.id)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.name}</Text>
                    </TouchableOpacity>
                  );
                })}
            </View>
          </>
        ) : null}

        <View style={styles.chipRow}>
          <Text style={styles.helperText}>
            Classes/batches mentioned in the file that do not exist yet will be created
            automatically.
          </Text>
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

            {job.status === 'PREVIEW' && (job.classesToCreate?.length ?? 0) > 0 ? (
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>
                  Auto-creating {job.classesToCreate!.length} missing class
                  {job.classesToCreate!.length === 1 ? '' : 'es'}:{' '}
                  {job.classesToCreate!.map((c) => c.name).join(', ')}
                </Text>
              </View>
            ) : null}

            {job.status === 'CONFIRMED' ? (
              <View style={styles.confirmedWrap}>
                <View style={styles.confirmedBox}>
                  <CheckCircle2 size={16} color={Palette.success} />
                  <Text style={styles.confirmedText}>
                    Confirmed: {job.summary.created} created, {job.summary.updated} updated,{' '}
                    {job.summary.skipped} skipped, {job.summary.failed} failed.{' '}
                    {importType === 'TEACHER'
                      ? `Teacher credentials: ${job.summary.teacherCredentialsCreated ?? 0}.`
                      : `Student credentials: ${job.summary.studentCredentialsCreated ?? 0}, Parent credentials: ${job.summary.parentCredentialsCreated ?? 0}${
                          (job.summary.classesCreated ?? 0) > 0
                            ? `, New classes created: ${job.summary.classesCreated}`
                            : ''
                        }.`}
                  </Text>
                </View>

                <View style={styles.actionRow}>
                  <AppButton
                    label="Download Credentials CSV"
                    variant="primary"
                    icon={<Download size={14} color={Palette.white} />}
                    onPress={() => void handleDownloadCredentials()}
                    style={styles.flexBtn}
                  />
                  <AppButton
                    label="User Management"
                    variant="secondary"
                    icon={<ShieldCheck size={14} color={Palette.primaryBlue} />}
                    onPress={() => router.push('/(owner)/(tabs)/users')}
                    style={styles.flexBtn}
                  />
                </View>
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
              {activeTargetFields.map((field) => (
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
  container: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxxl, backgroundColor: Palette.background },
  heroTitle: { ...Typography.title, color: Palette.white },
  heroSub: { ...Typography.body, color: 'rgba(255,255,255,0.88)', marginTop: 4 },
  typeToggleRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  typeToggleBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: Radii.md,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    alignItems: 'center'
  },
  typeToggleBtnActive: {
    backgroundColor: Palette.white,
    borderColor: Palette.white
  },
  typeToggleText: { ...Typography.caption, color: Palette.white, fontWeight: '700' },
  typeToggleTextActive: { color: Palette.primaryBlue },
  tplRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  flexBtn: { flex: 1 },
  card: { gap: Spacing.md },
  sectionTitle: { ...Typography.section, color: Palette.textPrimary },
  label: { ...Typography.caption, color: Palette.textPrimary, fontWeight: '600' },
  helperText: { ...Typography.caption, color: Palette.textSecondary },
  infoBox: {
    backgroundColor: Palette.softBlue,
    borderRadius: Radii.md,
    padding: Spacing.sm,
    borderWidth: 1,
    borderColor: Palette.blueBorder
  },
  infoText: { ...Typography.caption, color: Palette.deepBlue, fontWeight: '600' },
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
  confirmedWrap: { gap: Spacing.sm },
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
  actionRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  previewRow: {
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border,
    gap: 4
  },
  previewTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  rowTitle: { ...Typography.bodyStrong, color: Palette.textPrimary, flex: 1 },
  warnText: { ...Typography.caption, color: Palette.deepOrange },
  errText: { ...Typography.caption, color: Palette.error }
});
