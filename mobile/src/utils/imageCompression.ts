import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';
import { MAX_MATERIAL_FILE_BYTES } from './teacherHelpers';

export interface CompressedImageAsset {
  uri: string;
  fileName: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
  originalBytes: number | null;
  compressedBytes: number;
}

async function resolveUriSizeBytes(uri: string): Promise<number | null> {
  try {
    if (Platform.OS === 'web') {
      const resp = await fetch(uri);
      const blob = await resp.blob();
      return blob.size;
    }
    const file = new File(uri);
    const info = file.info();
    return info.exists && typeof info.size === 'number' ? info.size : null;
  } catch {
    return null;
  }
}

async function runResizeAndCompress(params: {
  uri: string;
  targetMaxWidth?: number;
  compress: number;
}) {
  const ctx = ImageManipulator.manipulate(params.uri);
  if (params.targetMaxWidth) {
    ctx.resize({ width: params.targetMaxWidth });
  }
  const imageRef = await ctx.renderAsync();
  const saved = await imageRef.saveAsync({
    compress: params.compress,
    format: SaveFormat.JPEG
  });
  return saved;
}

/**
 * Compresses and optionally downscales a picked/captured image using `expo-image-manipulator`
 * to reduce storage space before uploading, while enforcing the 10 MB per-file limit.
 */
export async function compressImageForUpload(params: {
  uri: string;
  originalWidth?: number;
  originalBytes?: number | null;
  fileName?: string;
}): Promise<CompressedImageAsset> {
  const originalBytes = params.originalBytes ?? (await resolveUriSizeBytes(params.uri));
  const maxWidthPass1 =
    params.originalWidth && params.originalWidth > 1600
      ? 1600
      : !params.originalWidth
        ? 1600
        : undefined;

  let saved = await runResizeAndCompress({
    uri: params.uri,
    targetMaxWidth: maxWidthPass1,
    compress: 0.72
  });
  let compressedBytes = (await resolveUriSizeBytes(saved.uri)) ?? originalBytes ?? 0;

  // Second stronger pass if still large (> 6 MB)
  if (compressedBytes > 6 * 1024 * 1024) {
    saved = await runResizeAndCompress({
      uri: saved.uri,
      targetMaxWidth: 1200,
      compress: 0.55
    });
    compressedBytes = (await resolveUriSizeBytes(saved.uri)) ?? compressedBytes;
  }

  if (compressedBytes > MAX_MATERIAL_FILE_BYTES) {
    throw new Error('Compressed image still exceeds the 10 MB per-file limit.');
  }

  const baseName = (params.fileName ?? `photo-${Date.now()}`).replace(/\.[^.]+$/, '');
  return {
    uri: saved.uri,
    fileName: `${baseName}.jpg`,
    mimeType: 'image/jpeg',
    width: saved.width,
    height: saved.height,
    originalBytes,
    compressedBytes
  };
}
