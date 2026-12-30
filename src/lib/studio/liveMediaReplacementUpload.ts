import {
  attachGuidedSessionMediaReplacement,
  attachGuidedMediaUploadIntent,
  cancelGuidedMediaUploadIntent,
  createGuidedMediaUploadIntent,
  getGuidedSession,
  startGuidedSessionMediaReplacement,
  type StudioGuidedSession,
  type StudioMediaReplacement,
} from '@/lib/api/studioGuidedSessions';
import { uploadFileToFirebaseStorage } from '@/lib/firebase/storage';
import { putResumableUpload } from '@/lib/studio/resumableUploadTransport';
import { fileExtension, normalizeGuidedMediaContentType } from '@/lib/studio/guidedSessionMedia';
import { getStudioApiErrorCode } from '@/lib/studio/parseStudioApiError';
import {
  canContinueReservedUpload,
  fileMatchesReservedPath,
  replacementConflictAction,
  runLiveReplacementUpload,
  type LivePrimaryMediaType,
} from '@/lib/studio/mediaReplacement';

export type LiveReplacementUploadOutcome =
  | { kind: 'uploaded'; session: StudioGuidedSession }
  | { kind: 'conflict'; code: string; session: StudioGuidedSession };

type Options = {
  session: StudioGuidedSession;
  file: File;
  mediaType: LivePrimaryMediaType;
  getIdToken: () => Promise<string | null>;
  onProgress?: (percent: number) => void;
  onReserved?: (replacement: StudioMediaReplacement) => void;
  directUploadEnabled?: boolean;
  signal?: AbortSignal;
};

/**
 * Reserves a server path, uploads to that path, then attaches.
 * Known conflicts refetch the session so the UI can leave the uploading state.
 */
export async function uploadLiveMediaReplacement(
  options: Options,
): Promise<LiveReplacementUploadOutcome> {
  const token = await options.getIdToken();
  let directUploadId: string | null = null;
  try {
    const normalizedMime = normalizeGuidedMediaContentType(options.mediaType, fileExtension(options.file.name), options.file.type);
    if (normalizedMime.error || !normalizedMime.contentType) throw new Error(normalizedMime.error === 'mime_mismatch' ? 'media_type_mismatch' : 'unsupported_media');
    if (options.directUploadEnabled) {
      const current = options.session.media_replacement;
      const replacement = canContinueReservedUpload(current) && current?.media_type === options.mediaType
        ? current!
        : await startGuidedSessionMediaReplacement(options.session.id, {
            extension: fileExtension(options.file.name), media_type: options.mediaType,
          }, token);
      if (!replacement.upload_storage_path) throw new Error('Media replacement reservation missing path.');
      if (!fileMatchesReservedPath(options.file.name, replacement.upload_storage_path)) {
        throw new Error('Replacement file does not match the reserved media type.');
      }
      options.onReserved?.(replacement);
      const intent = await createGuidedMediaUploadIntent(options.session.id, {
        media_role: options.mediaType,
        extension: fileExtension(options.file.name),
        content_type: normalizedMime.contentType,
        size_bytes: options.file.size,
        revision_generation: replacement.generation,
      }, token);
      if (intent.revisionGeneration !== replacement.generation || intent.storagePath !== replacement.upload_storage_path) {
        try { await cancelGuidedMediaUploadIntent(options.session.id, intent.uploadId, token); } catch { /* best-effort cleanup */ }
        throw new Error('Upload intent does not match the reserved media revision.');
      }
      directUploadId = intent.uploadId;
      await putResumableUpload({ uploadUrl: intent.uploadUrl, contentType: normalizedMime.contentType, file: options.file,
        signal: options.signal ?? new AbortController().signal, onProgress: options.onProgress ?? (() => {}) });
      const updated = await attachGuidedMediaUploadIntent(options.session.id, intent.uploadId, token);
      directUploadId = null;
      const attachedReplacement = updated.media_replacement ?? replacement;
      return { kind: 'uploaded', session: { ...options.session, media_replacement: attachedReplacement } };
    }
    const { result } = await runLiveReplacementUpload({
      fileName: options.file.name,
      mediaType: options.mediaType,
      existing: options.session.media_replacement,
      onReserved: options.onReserved,
      onProgress: options.onProgress,
      start: (body) =>
        startGuidedSessionMediaReplacement(options.session.id, body, token),
      upload: (storagePath, onProgress) =>
        uploadFileToFirebaseStorage(storagePath, options.file, onProgress),
      attach: (body) =>
        attachGuidedSessionMediaReplacement(options.session.id, body, token),
    });
    return {
      kind: 'uploaded',
      session: { ...options.session, media_replacement: result },
    };
  } catch (error) {
    if (directUploadId) {
      try { await cancelGuidedMediaUploadIntent(options.session.id, directUploadId, await options.getIdToken()); } catch { /* best-effort server cleanup */ }
    }
    const code = getStudioApiErrorCode(error);
    if (replacementConflictAction(code) === 'refetch') {
      const freshToken = await options.getIdToken();
      const session = await getGuidedSession(options.session.id, freshToken);
      return { kind: 'conflict', code: code ?? 'invalid_state', session };
    }
    throw error;
  }
}
