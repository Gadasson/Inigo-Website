import {
  attachGuidedMediaUploadIntent,
  cancelGuidedMediaUploadIntent,
  createGuidedMediaUploadIntent,
  attachGuidedSessionMedia,
  updateGuidedSessionDraft,
  type StudioGuidedSession,
} from '@/lib/api/studioGuidedSessions';
import { putResumableUpload } from '@/lib/studio/resumableUploadTransport';
import { StudioApiError } from '@/lib/api/studioApiClient';
import { detectMediaFileDuration } from '@/lib/studio/detectMediaDuration';
import {
  formatDurationClock,
  secondsToDurationString,
} from '@/lib/studio/formatDuration';
import {
  buildGuidedSessionFileMetadata,
  buildGuidedSessionStoragePath,
  fileExtension,
  normalizeGuidedMediaContentType,
  validateGuidedSessionMediaAttach,
  type GuidedSessionMediaRole,
} from '@/lib/studio/guidedSessionMedia';
import { MediaUploadError } from '@/lib/studio/guidedSessionMediaErrors';
import type {
  DetectedMediaDuration,
  PendingMediaAttach,
} from '@/lib/studio/guidedSessionMediaTypes';

export type MediaUploadStage = 'upload' | 'attach';

export type MediaUploadProgress = {
  stage: MediaUploadStage;
  percent: number;
};

export type {
  DetectedMediaDuration,
  MediaSessionUpdateMeta,
  OnGuidedSessionMediaUpdated,
  PendingMediaAttach,
} from '@/lib/studio/guidedSessionMediaTypes';

export type MediaUploadResult = {
  session: StudioGuidedSession;
  durationDetected?: DetectedMediaDuration;
};

type AttachUploadedMediaOptions = {
  sessionId: number;
  role: GuidedSessionMediaRole;
  storageUrl: string;
  storagePath: string;
  fileMetadata: Record<string, unknown>;
  detectedDuration?: DetectedMediaDuration;
  getIdToken: () => Promise<string | null>;
  uploadId?: string;
};

type UploadGuidedSessionMediaOptions = {
  session: StudioGuidedSession;
  role: GuidedSessionMediaRole;
  file: File;
  getIdToken: () => Promise<string | null>;
  onProgress?: (progress: MediaUploadProgress) => void;
  directUploadEnabled?: boolean;
  signal?: AbortSignal;
};

type RetryAttachGuidedSessionMediaOptions = {
  pendingAttach: PendingMediaAttach;
  getIdToken: () => Promise<string | null>;
};

function isNetworkFailure(error: unknown): boolean {
  return (
    error instanceof TypeError ||
    error instanceof DOMException ||
    error instanceof Event
  );
}

function toAttachError(cause: unknown, pendingAttach?: PendingMediaAttach): MediaUploadError {
  // Always retain pendingAttach after Firebase succeeded so retry can resume post-reauth.
  if (cause instanceof StudioApiError && cause.status === 401) {
    return new MediaUploadError('auth', '', cause, pendingAttach);
  }
  if (isNetworkFailure(cause)) {
    return new MediaUploadError('network', '', cause, pendingAttach);
  }
  return new MediaUploadError('attach', '', cause, pendingAttach);
}

/** Exported for unit tests — wraps attach failures with pending recovery payload. */
export function buildAttachMediaUploadError(
  cause: unknown,
  pendingAttach?: PendingMediaAttach,
): MediaUploadError {
  return toAttachError(cause, pendingAttach);
}

function toFirebaseError(cause: unknown): MediaUploadError {
  if (isNetworkFailure(cause)) {
    return new MediaUploadError('network', '', cause);
  }
  return new MediaUploadError('firebase', '', cause);
}

async function detectDurationForRole(
  file: File,
  role: GuidedSessionMediaRole,
): Promise<DetectedMediaDuration | undefined> {
  if (role !== 'audio' && role !== 'video') {
    return undefined;
  }

  const seconds = await detectMediaFileDuration(file, role);
  if (seconds == null) {
    return undefined;
  }

  return {
    role,
    seconds,
    durationString: secondsToDurationString(seconds),
    displayLabel: formatDurationClock(seconds),
  };
}

/** POST attach-media and optionally PATCH duration — no Firebase upload. */
export async function attachUploadedGuidedSessionMedia(
  options: AttachUploadedMediaOptions,
): Promise<MediaUploadResult> {
  const {
    sessionId,
    role,
    storageUrl,
    storagePath,
    fileMetadata,
    detectedDuration,
    getIdToken,
    uploadId,
  } = options;

  const token = await getIdToken();
  if (!token) {
    throw new MediaUploadError('auth', '', null);
  }

  const attached = uploadId
    ? await attachGuidedMediaUploadIntent(sessionId, uploadId, token)
    : await attachGuidedSessionMedia(
    sessionId,
    {
      media_role: role,
      storage_url: storageUrl,
      storage_path: storagePath,
      file_metadata: fileMetadata,
    },
    token,
  );

  if (!detectedDuration) {
    return { session: attached };
  }

  try {
    const patched = await updateGuidedSessionDraft(
      sessionId,
      { duration: detectedDuration.durationString },
      token,
    );
    return { session: patched, durationDetected: detectedDuration };
  } catch {
    return { session: attached };
  }
}

/**
 * Retry server attach for media already uploaded to storage.
 * Does not re-upload the file.
 */
export async function retryAttachGuidedSessionMedia(
  options: RetryAttachGuidedSessionMediaOptions,
): Promise<MediaUploadResult> {
  const { pendingAttach, getIdToken } = options;

  try {
    return await attachUploadedGuidedSessionMedia({
      sessionId: pendingAttach.sessionId,
      role: pendingAttach.mediaRole,
      storageUrl: pendingAttach.storageUrl,
      storagePath: pendingAttach.storagePath,
      fileMetadata: pendingAttach.fileMetadata,
      detectedDuration: pendingAttach.detectedDuration,
      getIdToken,
      uploadId: pendingAttach.uploadId,
    });
  } catch (error) {
    throw toAttachError(error, pendingAttach);
  }
}

export async function uploadGuidedSessionMedia(
  options: UploadGuidedSessionMediaOptions,
): Promise<MediaUploadResult> {
  const { session, role, file, getIdToken, onProgress } = options;

  const attachError = validateGuidedSessionMediaAttach(session, role, false);
  if (attachError) {
    throw new MediaUploadError('validation', attachError.code, null);
  }

  const ext = fileExtension(file.name);
  const storagePath = buildGuidedSessionStoragePath(session.session_id, role, ext);
  const fileMetadata = buildGuidedSessionFileMetadata(file);

  const detectedDuration = await detectDurationForRole(file, role);

  const pendingAttach: PendingMediaAttach = {
    sessionId: session.id,
    mediaRole: role,
    storageUrl: '',
    storagePath,
    fileMetadata,
    detectedDuration,
    originalFileName: file.name,
  };

  let storageUrl: string;
  let uploadId: string | undefined;
  const normalizedMime = normalizeGuidedMediaContentType(role, ext, file.type);
  if (normalizedMime.error || !normalizedMime.contentType) {
    throw new MediaUploadError('validation', normalizedMime.error === 'mime_mismatch' ? 'mediaTypeMismatch' : 'mediaFormat', null);
  }

  try {
    if (options.directUploadEnabled) {
      const intent = await createGuidedMediaUploadIntent(session.id, {
        media_role: role, extension: ext, content_type: normalizedMime.contentType, size_bytes: file.size,
      }, await getIdToken());
      uploadId = intent.uploadId;
      pendingAttach.storagePath = intent.storagePath;
      pendingAttach.uploadId = intent.uploadId;
      await putResumableUpload({ uploadUrl: intent.uploadUrl, contentType: normalizedMime.contentType, file,
        signal: options.signal ?? new AbortController().signal,
        onProgress: (percent) => onProgress?.({ stage: 'upload', percent }) });
      storageUrl = '';
    } else {
      const { uploadFileToFirebaseStorage } = await import('@/lib/firebase/storage');
      storageUrl = await uploadFileToFirebaseStorage(storagePath, file, (percent) => onProgress?.({ stage: 'upload', percent }));
    }
  } catch (error) {
    if (uploadId) {
      try { await cancelGuidedMediaUploadIntent(session.id, uploadId, await getIdToken()); } catch { /* best-effort server cleanup */ }
    }
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw toFirebaseError(error);
  }

  pendingAttach.storageUrl = storageUrl;

  onProgress?.({ stage: 'attach', percent: 100 });

  try {
    return await attachUploadedGuidedSessionMedia({
      sessionId: session.id,
      role,
      storageUrl,
      storagePath,
      fileMetadata,
      detectedDuration,
      getIdToken,
      uploadId,
    });
  } catch (error) {
    throw toAttachError(error, pendingAttach);
  }
}
