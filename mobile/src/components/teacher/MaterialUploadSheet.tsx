import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  StickyNote,
  Upload,
  X
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Alert,
  Image,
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
import type { MaterialType, TeacherPortalAssignment } from '@/types/api';
import { compressImageForUpload, type CompressedImageAsset } from '@/utils/imageCompression';
import { formatFileSize } from '@/utils/studentHelpers';
import {
  formatCompressionSavings,
  isFileWithin10MbLimit,
  MAX_MATERIAL_FILE_BYTES
} from '@/utils/teacherHelpers';

interface MaterialUploadSheetProps {
  visible: boolean;
  onClose: () => void;
  assignments: TeacherPortalAssignment[];
  defaultAssignmentId?: string;
}

const MATERIAL_TYPES: { id: MaterialType; label: string }[] = [
  { id: 'IMAGE', label: 'Photo' },
  { id: 'PDF', label: 'PDF' },
  { id: 'LINK', label: 'Link' },
  { id: 'NOTE', label: 'Note' }
];

function MaterialUploadFormContent({
  onClose,
  assignments,
  defaultAssignmentId
}: Omit<MaterialUploadSheetProps, 'visible'>) {
  const { uploadMaterial } = useTeacherMutations();

  const [assignmentId, setAssignmentId] = useState(
    defaultAssignmentId ?? assignments[0]?.id ?? ''
  );
  const [materialType, setMaterialType] = useState<MaterialType>('IMAGE');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [contentText, setContentText] = useState('');

  const [compressedImage, setCompressedImage] = useState<CompressedImageAsset | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [pickedPdf, setPickedPdf] = useState<{
    uri: string;
    name: string;
    mimeType: string;
    sizeBytes: number | null;
  } | null>(null);

  const activeAssignment =
    assignments.find((a) => a.id === assignmentId) ?? assignments[0] ?? null;

  const processSelectedImage = async (asset: {
    uri: string;
    width?: number;
    fileSize?: number;
    fileName?: string | null;
  }) => {
    setCompressing(true);
    try {
      const compressed = await compressImageForUpload({
        uri: asset.uri,
        originalWidth: asset.width,
        originalBytes: asset.fileSize ?? null,
        fileName: asset.fileName ?? undefined
      });
      setCompressedImage(compressed);
      if (!title.trim()) {
        setTitle(compressed.fileName.replace(/\.jpg$/i, ''));
      }
    } catch (err) {
      Alert.alert(
        'Image Compression Failed',
        err instanceof Error ? err.message : 'Unable to process selected photo'
      );
    } finally {
      setCompressing(false);
    }
  };

  const handlePickFromGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission Required', 'Allow photo library access to upload study photos.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1
    });
    const asset = result.assets?.[0];
    if (!result.canceled && asset) {
      await processSelectedImage({
        uri: asset.uri,
        width: asset.width,
        fileSize: asset.fileSize,
        fileName: asset.fileName
      });
    }
  };

  const handleCaptureCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission Required', 'Allow camera access to capture board notes.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 1
    });
    const asset = result.assets?.[0];
    if (!result.canceled && asset) {
      await processSelectedImage({
        uri: asset.uri,
        width: asset.width,
        fileSize: asset.fileSize,
        fileName: asset.fileName ?? `board-notes-${Date.now()}.jpg`
      });
    }
  };

  const handlePickPdf = async () => {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf'],
      copyToCacheDirectory: true
    });
    const asset = result.assets?.[0];
    if (result.canceled || !asset) return;

    if (typeof asset.size === 'number' && !isFileWithin10MbLimit(asset.size)) {
      Alert.alert(
        'File Too Large',
        `Selected PDF is ${formatFileSize(asset.size)}. Maximum allowed file size is 10 MB.`
      );
      return;
    }

    setPickedPdf({
      uri: asset.uri,
      name: asset.name,
      mimeType: asset.mimeType ?? 'application/pdf',
      sizeBytes: asset.size ?? null
    });
    if (!title.trim()) {
      setTitle(asset.name.replace(/\.pdf$/i, ''));
    }
  };

  const handleUpload = async () => {
    if (!activeAssignment) {
      Alert.alert('Assignment Required', 'Select a class and subject first.');
      return;
    }
    if (title.trim().length < 2) {
      Alert.alert('Title Required', 'Enter a material title.');
      return;
    }

    if (materialType === 'IMAGE') {
      if (!compressedImage) {
        Alert.alert('Photo Required', 'Select or capture a photo first.');
        return;
      }
      if (compressedImage.compressedBytes > MAX_MATERIAL_FILE_BYTES) {
        Alert.alert('File Too Large', 'Photo exceeds the 10 MB per-file limit.');
        return;
      }
    } else if (materialType === 'PDF') {
      if (!pickedPdf) {
        Alert.alert('PDF Required', 'Choose a PDF file (max 10 MB).');
        return;
      }
      if (pickedPdf.sizeBytes !== null && !isFileWithin10MbLimit(pickedPdf.sizeBytes)) {
        Alert.alert('File Too Large', 'PDF exceeds the 10 MB per-file limit.');
        return;
      }
    } else if (materialType === 'LINK') {
      if (!/^https?:\/\/.+/i.test(externalUrl.trim())) {
        Alert.alert('Invalid URL', 'Enter a valid http:// or https:// link.');
        return;
      }
    } else if (materialType === 'NOTE') {
      if (!contentText.trim()) {
        Alert.alert('Note Required', 'Enter your study note content.');
        return;
      }
    }

    try {
      await uploadMaterial.mutateAsync({
        classBatchId: activeAssignment.classBatchId,
        subjectId: activeAssignment.subjectId,
        title: title.trim(),
        description: description.trim() || undefined,
        materialType,
        externalUrl: materialType === 'LINK' ? externalUrl.trim() : undefined,
        contentText: materialType === 'NOTE' ? contentText.trim() : undefined,
        file:
          materialType === 'IMAGE' && compressedImage
            ? {
                uri: compressedImage.uri,
                name: compressedImage.fileName,
                type: compressedImage.mimeType
              }
            : materialType === 'PDF' && pickedPdf
              ? {
                  uri: pickedPdf.uri,
                  name: pickedPdf.name,
                  type: pickedPdf.mimeType
                }
              : undefined
      });
      onClose();
    } catch (err) {
      Alert.alert('Upload Failed', getErrorMessage(err));
    }
  };

  return (
    <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Upload size={18} color={Palette.primaryBlue} />
          <Text style={styles.title}>Upload Study Material</Text>
        </View>
        <TouchableOpacity onPress={onClose} hitSlop={8}>
          <X size={18} color={Palette.textSecondary} />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <View style={styles.group}>
          <Text style={styles.label}>Target Class & Subject *</Text>
          <View style={styles.chipWrap}>
            {assignments.map((a) => {
              const active = a.id === activeAssignment?.id;
              return (
                <TouchableOpacity
                  key={a.id}
                  onPress={() => setAssignmentId(a.id)}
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

        <View style={styles.group}>
          <Text style={styles.label}>Material Type (Max 10 MB per file)</Text>
          <View style={styles.typeRow}>
            {MATERIAL_TYPES.map((t) => {
              const active = materialType === t.id;
              return (
                <TouchableOpacity
                  key={t.id}
                  onPress={() => setMaterialType(t.id)}
                  style={[styles.typePill, active && styles.typePillActive]}
                >
                  <Text style={[styles.typeText, active && styles.typeTextActive]}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.group}>
          <Text style={styles.label}>Title *</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Chapter 4 Board Notes"
            placeholderTextColor={Palette.textMuted}
            style={styles.input}
          />
        </View>

        <View style={styles.group}>
          <Text style={styles.label}>Description (Optional)</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Short summary for students..."
            placeholderTextColor={Palette.textMuted}
            style={styles.input}
          />
        </View>

        {materialType === 'IMAGE' ? (
          <View style={styles.uploadBox}>
            <View style={styles.uploadActions}>
              <AppButton
                label="Gallery Photo"
                variant="secondary"
                loading={compressing}
                icon={<ImageIcon size={15} color={Palette.primaryBlue} />}
                onPress={() => void handlePickFromGallery()}
                style={styles.flexBtn}
              />
              <AppButton
                label="Camera"
                variant="secondary"
                loading={compressing}
                icon={<Camera size={15} color={Palette.primaryBlue} />}
                onPress={() => void handleCaptureCamera()}
                style={styles.flexBtn}
              />
            </View>

            {compressedImage ? (
              <View style={styles.previewCard}>
                <Image source={{ uri: compressedImage.uri }} style={styles.previewImg} />
                <View style={styles.previewInfo}>
                  <View style={styles.compressedRow}>
                    <CheckCircle2 size={14} color={Palette.success} />
                    <Text style={styles.compressedTitle}>
                      Compressed ({compressedImage.width}×{compressedImage.height})
                    </Text>
                  </View>
                  <Text style={styles.previewMeta}>
                    {compressedImage.originalBytes
                      ? `${formatFileSize(compressedImage.originalBytes)} → `
                      : ''}
                    {formatFileSize(compressedImage.compressedBytes)}
                    {compressedImage.originalBytes
                      ? ` • ${formatCompressionSavings(
                          compressedImage.originalBytes,
                          compressedImage.compressedBytes
                        )}`
                      : ''}
                  </Text>
                </View>
              </View>
            ) : (
              <Text style={styles.helperText}>
                Photos are automatically resized & compressed with Expo ImageManipulator before upload.
              </Text>
            )}
          </View>
        ) : null}

        {materialType === 'PDF' ? (
          <View style={styles.uploadBox}>
            <AppButton
              label={pickedPdf ? 'Change PDF File' : 'Select PDF Document (Max 10 MB)'}
              variant="secondary"
              icon={<FileText size={15} color={Palette.primaryBlue} />}
              onPress={() => void handlePickPdf()}
            />
            {pickedPdf ? (
              <Text style={styles.previewMeta}>
                Selected: {pickedPdf.name}
                {pickedPdf.sizeBytes ? ` (${formatFileSize(pickedPdf.sizeBytes)})` : ''}
              </Text>
            ) : null}
          </View>
        ) : null}

        {materialType === 'LINK' ? (
          <View style={styles.group}>
            <Text style={styles.label}>Resource URL *</Text>
            <View style={styles.urlRow}>
              <ExternalLink size={15} color={Palette.primaryBlue} />
              <TextInput
                value={externalUrl}
                onChangeText={setExternalUrl}
                placeholder="https://..."
                placeholderTextColor={Palette.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                style={styles.urlInput}
              />
            </View>
          </View>
        ) : null}

        {materialType === 'NOTE' ? (
          <View style={styles.group}>
            <Text style={styles.label}>Note Content *</Text>
            <View style={styles.noteHeader}>
              <StickyNote size={14} color={Palette.primaryBlue} />
              <Text style={styles.helperText}>Delivered directly to students in this batch</Text>
            </View>
            <TextInput
              value={contentText}
              onChangeText={setContentText}
              placeholder="Write formulas, revision points, or assignment instructions..."
              placeholderTextColor={Palette.textMuted}
              multiline
              numberOfLines={5}
              style={[styles.input, styles.textArea]}
            />
          </View>
        ) : null}
      </ScrollView>

      <AppButton
        label={uploadMaterial.isPending ? 'Uploading...' : 'Publish to Class'}
        loading={uploadMaterial.isPending || compressing}
        onPress={() => void handleUpload()}
      />
    </Pressable>
  );
}

export function MaterialUploadSheet({
  visible,
  onClose,
  assignments,
  defaultAssignmentId
}: MaterialUploadSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        {visible ? (
          <MaterialUploadFormContent
            key={defaultAssignmentId ?? 'default'}
            onClose={onClose}
            assignments={assignments}
            defaultAssignmentId={defaultAssignmentId}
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
    maxHeight: '90%'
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
  scroll: {
    flexGrow: 0
  },
  scrollContent: {
    gap: Spacing.md
  },
  group: {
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
  typeRow: {
    flexDirection: 'row',
    gap: Spacing.sm
  },
  typePill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.border,
    backgroundColor: Palette.background,
    alignItems: 'center'
  },
  typePillActive: {
    backgroundColor: Palette.softOrange,
    borderColor: Palette.orangeBorder
  },
  typeText: {
    ...Typography.caption,
    color: Palette.textSecondary,
    fontWeight: '600'
  },
  typeTextActive: {
    color: Palette.deepOrange,
    fontWeight: '700'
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
    minHeight: 110,
    textAlignVertical: 'top'
  },
  uploadBox: {
    backgroundColor: Palette.softBlue,
    borderWidth: 1,
    borderColor: Palette.blueBorder,
    borderRadius: Radii.md,
    padding: Spacing.md,
    gap: Spacing.sm
  },
  uploadActions: {
    flexDirection: 'row',
    gap: Spacing.sm
  },
  flexBtn: {
    flex: 1
  },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Palette.white,
    padding: Spacing.sm,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Palette.blueBorder
  },
  previewImg: {
    width: 56,
    height: 56,
    borderRadius: Radii.sm,
    backgroundColor: Palette.surfaceMuted
  },
  previewInfo: {
    flex: 1,
    gap: 2
  },
  compressedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  compressedTitle: {
    ...Typography.caption,
    color: Palette.success,
    fontWeight: '700'
  },
  previewMeta: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  helperText: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  urlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.md,
    backgroundColor: Palette.background,
    paddingHorizontal: Spacing.md
  },
  urlInput: {
    flex: 1,
    paddingVertical: 10,
    ...Typography.body,
    color: Palette.textPrimary
  },
  noteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  }
});
