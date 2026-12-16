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
  Plus,
  Search,
  StickyNote,
  Trash2,
  X
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialUploadSheet } from '@/components/teacher/MaterialUploadSheet';
import { TeacherHeader } from '@/components/teacher/TeacherHeader';
import { AppButton } from '@/components/ui/AppButton';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge } from '@/components/ui/StatusBadge';
import {
  useTeacherHome,
  useTeacherMaterials,
  useTeacherMutations
} from '@/hooks/useTeacherData';
import { getErrorMessage } from '@/lib/apiClient';
import { teacherApi } from '@/services/teacherApi';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import type { MaterialType, TeacherMaterialItem } from '@/types/api';
import { formatDateShort } from '@/utils/format';
import { formatFileSize } from '@/utils/studentHelpers';

const TYPE_OPTIONS: { id: MaterialType | 'ALL'; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'IMAGE', label: 'Photos' },
  { id: 'PDF', label: 'PDFs' },
  { id: 'LINK', label: 'Links' },
  { id: 'NOTE', label: 'Notes' }
];

function MaterialIcon({ type }: { type: MaterialType }) {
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

export default function TeacherMaterialsScreen() {
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('ALL');
  const [selectedType, setSelectedType] = useState<MaterialType | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteModalItem, setNoteModalItem] = useState<TeacherMaterialItem | null>(null);
  const [previewImage, setPreviewImage] = useState<{
    item: TeacherMaterialItem;
    uri: string;
    isWebBlob?: boolean;
  } | null>(null);

  const homeQuery = useTeacherHome();
  const assignments = useMemo(() => homeQuery.data?.assignments ?? [], [homeQuery.data?.assignments]);
  const activeAssignment = assignments.find((a) => a.id === selectedAssignmentId);

  const materialsQuery = useTeacherMaterials({
    classBatchId: activeAssignment?.classBatchId ?? 'ALL',
    subjectId: activeAssignment?.subjectId ?? 'ALL',
    materialType: selectedType,
    search: search.trim() || undefined
  });

  const { archiveMaterial } = useTeacherMutations();

  const closePreview = () => {
    if (previewImage?.isWebBlob && typeof URL !== 'undefined') {
      URL.revokeObjectURL(previewImage.uri);
    }
    setPreviewImage(null);
  };

  const handleOpenMaterial = async (item: TeacherMaterialItem) => {
    if (item.materialType === 'NOTE') {
      setNoteModalItem(item);
      return;
    }
    if (item.materialType === 'LINK' && item.externalUrl) {
      if (Platform.OS === 'web') {
        await WebBrowser.openBrowserAsync(item.externalUrl);
      } else {
        await Linking.openURL(item.externalUrl);
      }
      return;
    }

    setBusyId(item.id);
    try {
      if (Platform.OS === 'web') {
        const blobUrl = await teacherApi.fetchMaterialBlobUrl(item.id);
        if (item.materialType === 'IMAGE') {
          setPreviewImage({ item, uri: blobUrl, isWebBlob: true });
        } else if (typeof window !== 'undefined') {
          window.open(blobUrl, '_blank', 'noopener,noreferrer');
        }
        return;
      }

      const info = await teacherApi.getDownloadRequestInfo(item.id);
      const safeName = item.fileName ?? `${item.id}.${item.materialType === 'PDF' ? 'pdf' : 'jpg'}`;
      const target = new File(Paths.cache, safeName);
      const downloaded = await File.downloadFileAsync(info.url, target, {
        headers: info.headers,
        idempotent: true
      });
      if (item.materialType === 'IMAGE') {
        setPreviewImage({ item, uri: downloaded.uri });
      } else if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(downloaded.uri);
      } else {
        Alert.alert('Downloaded', `Saved to ${downloaded.uri}`);
      }
    } catch (err) {
      Alert.alert('Download Failed', getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleArchive = (item: TeacherMaterialItem) => {
    const execute = () => {
      void archiveMaterial
        .mutateAsync(item.id)
        .catch((err) => Alert.alert('Remove Failed', getErrorMessage(err)));
    };
    if (Platform.OS === 'web') {
      execute();
      return;
    }
    Alert.alert('Remove Material?', `Archive "${item.title}" from student view?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: execute }
    ]);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <TeacherHeader title="Study Materials" subtitle="Notes, links, PDFs & compressed photos" />

      <View style={styles.actionHeader}>
        <View style={styles.searchBox}>
          <Search size={16} color={Palette.textSecondary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search materials..."
            placeholderTextColor={Palette.textMuted}
            style={styles.searchInput}
          />
          {search.length > 0 ? (
            <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
              <X size={16} color={Palette.textSecondary} />
            </TouchableOpacity>
          ) : null}
        </View>
        <AppButton
          label="Upload"
          variant="primary"
          disabled={assignments.length === 0}
          icon={<Plus size={15} color={Palette.white} />}
          onPress={() => setUploadOpen(true)}
          style={styles.uploadBtn}
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipBar}
        contentContainerStyle={styles.chipContent}
      >
        <TouchableOpacity
          onPress={() => setSelectedAssignmentId('ALL')}
          style={[styles.chip, selectedAssignmentId === 'ALL' && styles.chipActive]}
        >
          <Text style={[styles.chipText, selectedAssignmentId === 'ALL' && styles.chipTextActive]}>
            All Classes
          </Text>
        </TouchableOpacity>
        {assignments.map((a) => {
          const active = a.id === selectedAssignmentId;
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
      </ScrollView>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipBar}
        contentContainerStyle={styles.chipContent}
      >
        {TYPE_OPTIONS.map((t) => {
          const active = selectedType === t.id;
          return (
            <TouchableOpacity
              key={t.id}
              onPress={() => setSelectedType(t.id)}
              style={[styles.typeChip, active && styles.typeChipActive]}
            >
              <Text style={[styles.typeChipText, active && styles.typeChipTextActive]}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {materialsQuery.isLoading ? (
        <View style={styles.pad}>
          <LoadingSkeleton count={4} />
        </View>
      ) : materialsQuery.isError ? (
        <View style={styles.pad}>
          <ErrorState
            message={getErrorMessage(materialsQuery.error)}
            onRetry={() => void materialsQuery.refetch()}
          />
        </View>
      ) : (
        <FlatList
          data={materialsQuery.data?.items ?? []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={materialsQuery.isRefetching}
              onRefresh={() => void materialsQuery.refetch()}
              tintColor={Palette.primaryBlue}
            />
          }
          renderItem={({ item }) => (
            <SurfaceCard style={styles.card}>
              <View style={styles.cardTop}>
                <View style={styles.iconWrap}>
                  <MaterialIcon type={item.materialType} />
                </View>
                <View style={styles.infoCol}>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.meta}>
                    {item.subjectName} • {item.classBatchName} • {formatDateShort(item.createdAt)}
                  </Text>
                  {item.fileSizeBytes ? (
                    <Text style={styles.sizeText}>
                      {item.fileName} • {formatFileSize(item.fileSizeBytes)}
                    </Text>
                  ) : null}
                  {item.description ? (
                    <Text style={styles.descText} numberOfLines={2}>
                      {item.description}
                    </Text>
                  ) : null}
                </View>
                <StatusBadge label={item.materialType} tone="info" />
              </View>

              <View style={styles.cardActions}>
                <AppButton
                  label={
                    item.materialType === 'NOTE'
                      ? 'Read Note'
                      : item.materialType === 'LINK'
                        ? 'Open Link'
                        : item.materialType === 'IMAGE'
                          ? 'Preview Photo'
                          : 'Download PDF'
                  }
                  variant="secondary"
                  loading={busyId === item.id}
                  icon={
                    item.materialType === 'IMAGE' || item.materialType === 'NOTE' ? (
                      <Eye size={14} color={Palette.primaryBlue} />
                    ) : (
                      <Download size={14} color={Palette.primaryBlue} />
                    )
                  }
                  onPress={() => void handleOpenMaterial(item)}
                  style={styles.flexBtn}
                />

                <TouchableOpacity
                  onPress={() => handleArchive(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`Archive ${item.title}`}
                  style={styles.deleteBtn}
                >
                  <Trash2 size={16} color={Palette.error} />
                </TouchableOpacity>
              </View>
            </SurfaceCard>
          )}
          ListEmptyComponent={
            <EmptyState
              title="No materials uploaded yet"
              message="Upload notes, links, PDFs, or compressed photos (max 10 MB per file) for your students."
              actionLabel={assignments.length > 0 ? 'Upload Material' : undefined}
              onAction={assignments.length > 0 ? () => setUploadOpen(true) : undefined}
            />
          }
        />
      )}

      <MaterialUploadSheet
        visible={uploadOpen}
        onClose={() => setUploadOpen(false)}
        assignments={assignments}
        defaultAssignmentId={selectedAssignmentId !== 'ALL' ? selectedAssignmentId : undefined}
      />

      <Modal
        visible={Boolean(noteModalItem)}
        transparent
        animationType="fade"
        onRequestClose={() => setNoteModalItem(null)}
      >
        <Pressable style={styles.backdrop} onPress={() => setNoteModalItem(null)}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{noteModalItem?.title}</Text>
              <TouchableOpacity onPress={() => setNoteModalItem(null)} hitSlop={8}>
                <X size={18} color={Palette.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.noteScroll}>
              <Text selectable style={styles.noteBody}>
                {noteModalItem?.contentText}
              </Text>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={Boolean(previewImage)}
        transparent
        animationType="fade"
        onRequestClose={closePreview}
      >
        <Pressable style={styles.backdrop} onPress={closePreview}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {previewImage?.item.title}
              </Text>
              <TouchableOpacity onPress={closePreview} hitSlop={8}>
                <X size={18} color={Palette.textSecondary} />
              </TouchableOpacity>
            </View>
            {previewImage ? (
              <Image
                source={{ uri: previewImage.uri }}
                style={styles.previewFull}
                resizeMode="contain"
              />
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.background
  },
  pad: {
    padding: Spacing.lg
  },
  actionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xs
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    minHeight: 42
  },
  searchInput: {
    flex: 1,
    ...Typography.body,
    color: Palette.textPrimary
  },
  uploadBtn: {
    minHeight: 42,
    paddingHorizontal: Spacing.md
  },
  chipBar: {
    flexGrow: 0,
    paddingVertical: 4
  },
  chipContent: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg
  },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    backgroundColor: Palette.white,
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
  typeChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: 'transparent'
  },
  typeChipActive: {
    backgroundColor: Palette.softOrange,
    borderColor: Palette.orangeBorder
  },
  typeChipText: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  typeChipTextActive: {
    color: Palette.deepOrange,
    fontWeight: '700'
  },
  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: 108
  },
  card: {
    gap: Spacing.md
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: Radii.md,
    backgroundColor: Palette.softBlue,
    alignItems: 'center',
    justifyContent: 'center'
  },
  infoCol: {
    flex: 1,
    gap: 2
  },
  title: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary
  },
  meta: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  sizeText: {
    ...Typography.micro,
    color: Palette.primaryBlue
  },
  descText: {
    ...Typography.caption,
    color: Palette.textPrimary,
    marginTop: 2
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm
  },
  flexBtn: {
    flex: 1,
    minHeight: 40
  },
  deleteBtn: {
    width: 40,
    height: 40,
    borderRadius: Radii.md,
    backgroundColor: Palette.errorSoft,
    borderWidth: 1,
    borderColor: '#F7C2C2',
    alignItems: 'center',
    justifyContent: 'center'
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 36, 66, 0.5)',
    justifyContent: 'center',
    padding: Spacing.lg
  },
  modalCard: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    padding: Spacing.lg,
    gap: Spacing.md,
    maxHeight: '85%'
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm
  },
  modalTitle: {
    ...Typography.section,
    color: Palette.textPrimary,
    flex: 1
  },
  noteScroll: {
    maxHeight: 340
  },
  noteBody: {
    ...Typography.body,
    color: Palette.textPrimary,
    lineHeight: 22
  },
  previewFull: {
    width: '100%',
    height: 320,
    borderRadius: Radii.md,
    backgroundColor: Palette.background
  }
});
