import { storeBlob } from './blobService';
import { useUIStore } from '../stores/uiStore';

export const MAX_MEDIA_FILE_BYTES = 50 * 1024 * 1024; // 50 MB

export interface UploadMediaOptions {
  maxBytes?: number;
  acceptPrefix?: string; // e.g. 'image/', 'video/', 'audio/', 'application/pdf'
  label?: string;
}

/**
 * Validates file size and optional MIME prefix, encrypts & persists via storeBlob(),
 * and surfaces friendly toast errors instead of unhandled rejections on quota/type failures.
 */
export async function safeUploadMediaFile(
  file: File | Blob | null | undefined,
  options: UploadMediaOptions = {}
): Promise<string | null> {
  if (!file) return null;
  const maxBytes = options.maxBytes ?? MAX_MEDIA_FILE_BYTES;
  const label = options.label || 'file';

  if (file.size > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    const actualMb = (file.size / (1024 * 1024)).toFixed(1);
    useUIStore.getState().addToast(
      `That ${label} is ${actualMb} MB — maximum allowed size is ${limitMb} MB.`,
      'error'
    );
    return null;
  }

  if (options.acceptPrefix && file.type && !file.type.startsWith(options.acceptPrefix)) {
    useUIStore.getState().addToast(
      `Unsupported ${label} format (${file.type}).`,
      'error'
    );
    return null;
  }

  try {
    return await storeBlob(file);
  } catch (err: any) {
    console.error(`[mediaUpload] Failed to store ${label}:`, err);
    const msg = err?.name === 'QuotaExceededError'
      ? 'Browser storage quota exceeded. Free up space and try again.'
      : `Failed to upload ${label}: ${err?.message || 'Unexpected error'}`;
    useUIStore.getState().addToast(msg, 'error');
    return null;
  }
}

export function createDropHandlers(onFile: (file: File) => void) {
  return {
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const file = e.dataTransfer?.files?.[0];
      if (file) onFile(file);
    },
  };
}
