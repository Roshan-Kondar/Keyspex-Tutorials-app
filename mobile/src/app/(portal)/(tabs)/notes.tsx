import { File, Paths } from 'expo-file-system';
import * as Linking from 'expo-linking';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import {
  Download,
  ExternalLink,
  Eye,
  FileText,
  Image as ImageIcon,
  Search,
  StickyNote,
  X
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { PortalHeader } from '@/components/portal/PortalHeader';
import { PortalScreenState } from '@/components/portal/PortalScreenState';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { AppButton } from '@/components/ui/AppButton';
import { GlassCard, SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { usePortalMaterials, usePortalSession } from '@/hooks/usePortalData';
import { getErrorMessage } from '@/lib/apiClient';
import { portalApi } from '@/services/portalApi';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { MaterialType, StudentMaterialItem, StudentSubjectOption } from '@/types/api';
import { formatDateShort } from '@/utils/format';
import { formatFileSize } from '@/utils/studentHelpers';

const TYPE_OPTIONS: { value: MaterialType | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'All Types' },
  { value: 'PDF', label: 'PDF' },
  { value: 'IMAGE', label: 'Images' },
  { value: 'LINK', label: 'Links' },
  { value: 'NOTE', label: 'Notes' }
];

function MaterialTypeIcon({ type }: { type: MaterialType }) {
  switch (type) {
    case 'PDF':
      return <FileText size={18} color={Palette.primaryBlue} />;
    case 'IMAGE':
      return <ImageIcon size={18} color={Palette.deepOrange} />;
    case 'LINK':
      return <ExternalLink size={18} color={Palette.success} />;
    case 'NOTE':
      return <StickyNote size={18} color={Palette.primaryBlue} />;
  }
}

export default function PortalNotesScreen() {
  const insets = useSafeAreaInsets();
  const { activeStudentId } = usePortalSession();
  const [search, setSearch] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('ALL');
  const [selectedType, setSelectedType] = useState<MaterialType | 'ALL'>('ALL');
  const [cachedSubjects, setCachedSubjects] = useState<StudentSubjectOption[]>([]);
  const [busyMaterialId, setBusyMaterialId] = useState<string | null>(null);
  const [noteModalItem, setNoteModalItem] = useState<StudentMaterialItem | null>(null);
  const [previewImage, setPreviewImage] = useState<{
    item: StudentMaterialItem;
    uri: string;
    isWebBlob?: boolean;
  } | null>(null);

  const { data, isLoading, isError, error, refetch, isRefetching } = usePortalMaterials({
    subjectId: selectedSubjectId === 'ALL' ? undefined : selectedSubjectId,
    materialType: selectedType,
    search: search.trim() || undefined,
    limit: 50
  });

  const subjects =
    data?.subjects && data.subjects.length >= cachedSubjects.length ? data.subjects : cachedSubjects;

  if (data?.subjects && data.subjects.length > cachedSubjects.length) {
    setCachedSubjects(data.subjects);
  }

  const closeImagePreview = () => {
    if (previewImage?.isWebBlob && typeof URL !== 'undefined') {
      URL.revokeObjectURL(previewImage.uri);
    }
    setPreviewImage(null);
  };

  const handleOpenLink = async (item: StudentMaterialItem) => {
    if (!item.externalUrl) return;
    try {
      await WebBrowser.openBrowserAsync(item.externalUrl);
    } catch {
      const supported = await Linking.canOpenURL(item.externalUrl);
      if (supported) {
        await Linking.openURL(item.externalUrl);
      } else {
        Alert.alert('Cannot Open Link', item.externalUrl);
      }
    }
  };

  const handleDownloadOrPreview = async (
    item: StudentMaterialItem,
    mode: 'download' | 'preview'
  ) => {
    setBusyMaterialId(item.id);
    try {
      const req = await portalApi.getMaterialDownloadRequest(
        item.id,
        mode === 'preview' ? 'inline' : 'attachment',
        activeStudentId
      );
      const safeFileName = (item.fileName || `material-${item.id}`).replace(/[^a-zA-Z0-9._-]/g, '_');

      if (Platform.OS === 'web') {
        const res = await fetch(req.url, { headers: req.headers });
        if (!res.ok) {
          throw new Error(`Download failed (${res.status})`);
        }
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);

        if (mode === 'preview') {
          setPreviewImage({ item, uri: blobUrl, isWebBlob: true });
          return;
        }

        const anchor = document.createElement('a');
        anchor.href = blobUrl;
        anchor.download = safeFileName;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
        return;
      }

      const target = new File(Paths.cache, safeFileName);
      const downloaded = await File.downloadFileAsync(req.url, target, {
        headers: req.headers,
        idempotent: true
      });

      if (mode === 'preview') {
        setPreviewImage({ item, uri: downloaded.uri, isWebBlob: false });
        return;
      }

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(downloaded.uri, {
          mimeType: item.mimeType,
          dialogTitle: item.title
        });
      } else {
        Alert.alert('Downloaded', `Saved to ${downloaded.uri}`);
      }
    } catch (err) {
      Alert.alert('Material Error', getErrorMessage(err, 'Could not load study material'));
    } finally {
      setBusyMaterialId(null);
    }
  };

  const renderMaterial = ({ item }: { item: StudentMaterialItem }) => {
    const busy = busyMaterialId === item.id;
    const sizeText = formatFileSize(item.fileSizeBytes);

    return (
      <SurfaceCard style={styles.card}>
        <View style={styles.cardTop}>
          <View style={styles.iconBox}>
            <MaterialTypeIcon type={item.materialType} />
          </View>
          <View style={styles.cardTitleCol}>
            <Text style={styles.cardTitle}>{item.title}</Text>
            <Text style={styles.cardMeta}>
              {item.subjectName} • {item.teacherName} • {formatDateShort(item.createdAt)}
              {sizeText ? ` • ${sizeText}` : ''}
            </Text>
          </View>
          <StatusBadge label={item.materialType} tone="info" />
        </View>

        {item.description ? <Text style={styles.cardDesc}>{item.description}</Text> : null}

        <View style={styles.actionRow}>
          {item.materialType === 'NOTE' ? (
            <AppButton
              label="Read Note"
              variant="secondary"
              icon={<Eye size={14} color={Palette.primaryBlue} />}
              onPress={() => setNoteModalItem(item)}
              style={styles.flexBtn}
            />
          ) : null}

          {item.materialType === 'LINK' ? (
            <AppButton
              label="Open Link"
              variant="primary"
              icon={<ExternalLink size={14} color={Palette.white} />}
              onPress={() => void handleOpenLink(item)}
              style={styles.flexBtn}
            />
          ) : null}

          {item.materialType === 'IMAGE' && item.downloadable ? (
            <AppButton
              label="Preview"
              variant="secondary"
              loading={busy}
              icon={<Eye size={14} color={Palette.primaryBlue} />}
              onPress={() => void handleDownloadOrPreview(item, 'preview')}
              style={styles.flexBtn}
            />
          ) : null}

          {item.downloadable ? (
            <AppButton
              label={item.materialType === 'PDF' ? 'Download PDF' : 'Save / Share'}
              variant="primary"
              loading={busy}
              icon={<Download size={14} color={Palette.white} />}
              onPress={() => void handleDownloadOrPreview(item, 'download')}
              style={styles.flexBtn}
            />
          ) : null}
        </View>
      </SurfaceCard>
    );
  };

  return (
    <PortalScreenState
      title="Study Notes"
      subtitle="Class notes, PDFs & links"
      isLoading={isLoading}
      isError={isError}
      error={error}
      hasData={Boolean(data)}
      onRetry={() => void refetch()}
    >
      {data ? (
        <SafeAreaView style={styles.safeArea} edges={['top']}>
          <View pointerEvents="none" style={styles.orbBlue} />
          <FlatList
            data={data.items}
            keyExtractor={(item) => item.id}
            renderItem={renderMaterial}
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: 108 + insets.bottom }
            ]}
            refreshControl={
              <RefreshControl
                refreshing={isRefetching}
                onRefresh={() => void refetch()}
                tintColor={Palette.primaryBlue}
              />
            }
            ListHeaderComponent={
              <View style={styles.headerStack}>
                <PortalHeader title="Study Notes" subtitle="Teacher notes, PDFs, photos & links" />

                <GlassCard style={styles.searchCard}>
                  <View style={styles.searchRow}>
                    <Search size={17} color={Palette.textSecondary} />
                    <TextInput
                      value={search}
                      onChangeText={setSearch}
                      placeholder="Search notes or topics..."
                      placeholderTextColor={Palette.textMuted}
                      style={styles.searchInput}
                    />
                    {search ? (
                      <AnimatedPressable onPress={() => setSearch('')}>
                        <X size={16} color={Palette.textSecondary} />
                      </AnimatedPressable>
                    ) : null}
                  </View>
                </GlassCard>

                {subjects.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.chipRow}
                  >
                    <AnimatedPressable
                      onPress={() => setSelectedSubjectId('ALL')}
                      style={[styles.chip, selectedSubjectId === 'ALL' && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, selectedSubjectId === 'ALL' && styles.chipTextActive]}>
                        All Subjects
                      </Text>
                    </AnimatedPressable>
                    {subjects.map((subj) => {
                      const active = subj.id === selectedSubjectId;
                      return (
                        <AnimatedPressable
                          key={subj.id}
                          onPress={() => setSelectedSubjectId(subj.id)}
                          style={[styles.chip, active && styles.chipActive]}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {subj.name}
                          </Text>
                        </AnimatedPressable>
                      );
                    })}
                  </ScrollView>
                ) : null}

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipRow}
                >
                  {TYPE_OPTIONS.map((opt) => {
                    const active = opt.value === selectedType;
                    return (
                      <AnimatedPressable
                        key={opt.value}
                        onPress={() => setSelectedType(opt.value)}
                        style={[styles.chip, active && styles.typeChipActive]}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {opt.label}
                        </Text>
                      </AnimatedPressable>
                    );
                  })}
                </ScrollView>
              </View>
            }
            ListEmptyComponent={
              <EmptyState
                title="No study materials found"
                message="Try clearing filters or check back when teachers share new notes."
              />
            }
          />

          <Modal
            visible={Boolean(noteModalItem)}
            animationType="slide"
            transparent
            onRequestClose={() => setNoteModalItem(null)}
          >
            <View style={styles.modalBackdrop}>
              <SurfaceCard style={styles.modalCard}>
                <View style={styles.modalHeader}>
                  <View style={styles.cardTitleCol}>
                    <Text style={styles.modalTitle}>{noteModalItem?.title}</Text>
                    <Text style={styles.cardMeta}>
                      {noteModalItem?.subjectName} • {noteModalItem?.teacherName}
                    </Text>
                  </View>
                  <AnimatedPressable onPress={() => setNoteModalItem(null)}>
                    <X size={20} color={Palette.textSecondary} />
                  </AnimatedPressable>
                </View>
                <ScrollView style={styles.noteBodyScroll}>
                  <Text selectable style={styles.noteBodyText}>
                    {noteModalItem?.contentText || noteModalItem?.description || 'No content.'}
                  </Text>
                </ScrollView>
                <AppButton label="Close" variant="secondary" onPress={() => setNoteModalItem(null)} />
              </SurfaceCard>
            </View>
          </Modal>

          <Modal
            visible={Boolean(previewImage)}
            animationType="fade"
            transparent
            onRequestClose={closeImagePreview}
          >
            <View style={styles.modalBackdrop}>
              <SurfaceCard style={styles.modalCard}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle} numberOfLines={1}>
                    {previewImage?.item.title}
                  </Text>
                  <AnimatedPressable onPress={closeImagePreview}>
                    <X size={20} color={Palette.textSecondary} />
                  </AnimatedPressable>
                </View>
                {previewImage ? (
                  <Image
                    source={{ uri: previewImage.uri }}
                    style={styles.previewImg}
                    resizeMode="contain"
                  />
                ) : null}
                <AppButton label="Close Preview" variant="secondary" onPress={closeImagePreview} />
              </SurfaceCard>
            </View>
          </Modal>
        </SafeAreaView>
      ) : null}
    </PortalScreenState>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.background },
  orbBlue: {
    position: 'absolute',
    top: -30,
    right: -35,
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(23, 105, 210, 0.08)'
  },
  listContent: { padding: Spacing.lg, paddingBottom: 104, gap: Spacing.md },
  headerStack: { gap: Spacing.sm, marginBottom: Spacing.xs },
  searchCard: { padding: Spacing.md },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  searchInput: { flex: 1, ...Typography.body, color: Palette.textPrimary, paddingVertical: 2 },
  chipRow: { gap: Spacing.sm, paddingVertical: 2 },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border
  },
  chipActive: { backgroundColor: Palette.primaryBlue, borderColor: Palette.primaryBlue },
  typeChipActive: { backgroundColor: Palette.deepBlue, borderColor: Palette.deepBlue },
  chipText: { ...Typography.bodyStrong, fontSize: 13, color: Palette.textPrimary },
  chipTextActive: { color: Palette.white },
  card: { gap: Spacing.sm },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: Radii.md,
    backgroundColor: Palette.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  cardTitleCol: { flex: 1, minWidth: 0, gap: 2 },
  cardTitle: { ...Typography.bodyStrong, color: Palette.textPrimary },
  cardMeta: { ...Typography.caption, color: Palette.textSecondary },
  cardDesc: { ...Typography.body, color: Palette.textSecondary },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: 2 },
  flexBtn: { flex: 1, minWidth: 120, minHeight: 40 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(23, 43, 77, 0.45)',
    justifyContent: 'center',
    padding: Spacing.lg
  },
  modalCard: { maxHeight: '80%', gap: Spacing.md, borderRadius: Radii.xl },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  modalTitle: { ...Typography.section, color: Palette.textPrimary, flex: 1 },
  noteBodyScroll: { maxHeight: 320 },
  noteBodyText: { ...Typography.body, color: Palette.textPrimary, lineHeight: 22 },
  previewImg: { width: '100%', height: 280, borderRadius: Radii.md, backgroundColor: Palette.surfaceMuted }
});
