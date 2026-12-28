'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  attachCreatorUpdateVideo,
  cancelCreatorUpdateVideoUploadIntent,
  getCreatorUpdate,
  parseCreatorUpdateApiFailure,
  requestCreatorUpdateVideoUploadIntent,
} from '@/lib/api/studioCreatorUpdates';
import type { CreatorUpdateRecord } from '@/lib/studio/creatorUpdate';
import {
  AUTO_CREATOR_UPDATE_VIDEO_COVER,
  buildCreatorUpdateVideoAttachPayload,
  buildCreatorUpdateVideoUploadIntentRequest,
  creatorUpdateVideoNeedsTrim,
  creatorUpdateVideoTransferFailureReason,
  defaultCreatorUpdateVideoSelection,
  validateCreatorUpdateVideoFile,
  validateCreatorUpdateVideoSource,
  type CreatorUpdatePendingVideoAttach,
  type CreatorUpdateVideoConfig,
  type CreatorUpdateVideoCover,
  type CreatorUpdateVideoFileIssue,
  type CreatorUpdateVideoSelection,
  type CreatorUpdateVideoSourceIssue,
  type CreatorUpdateVideoSourceMeta,
} from '@/lib/studio/creatorUpdateVideo';
import {
  abandonCreatorUpdateVideoUpload,
  clearCreatorUpdatePendingVideoAttach,
  isAbortError,
  loadCreatorUpdatePendingVideoAttach,
  probeCreatorUpdateVideo,
  saveCreatorUpdatePendingVideoAttach,
  transferCreatorUpdateVideo,
  CreatorUpdateVideoTransferError,
} from '@/lib/studio/creatorUpdateVideoClient';

/** Upload intents that can no longer be attached. */
const GONE_UPLOAD_REASONS = new Set([
  'upload_not_found',
  'upload_expired',
  'upload_missing',
  'upload_size_mismatch',
]);

/** Attach failures after which the server has already discarded the upload. */
const DISCARDED_UPLOAD_REASONS = new Set([
  ...GONE_UPLOAD_REASONS,
  'upload_too_large',
  'unsupported_video',
  'unsupported_video_codec',
  'invalid_video',
  'video_stream_missing',
  'video_resolution_unsupported',
  'source_too_long',
]);

function failureFrom(caught: unknown): { detail: string | null; reason: string | null } {
  if (caught instanceof CreatorUpdateVideoTransferError) {
    return { detail: null, reason: creatorUpdateVideoTransferFailureReason(caught.status) };
  }
  const failure = parseCreatorUpdateApiFailure(caught);
  return { detail: failure.detail || null, reason: failure.reasonCode || null };
}

type IssuedUpload = { updateId: number; uploadId: string };

export type CreatorUpdateVideoUploadPhase =
  | 'probing'
  | 'waiting'
  | 'intent'
  | 'uploading'
  | 'uploaded'
  | 'attaching'
  | 'failed';

export type CreatorUpdateVideoFailedStage = 'intent' | 'upload' | 'attach';

export type CreatorUpdateVideoErrorCode =
  | CreatorUpdateVideoFileIssue
  | CreatorUpdateVideoSourceIssue
  | 'draftRequired'
  | 'videoUnavailable'
  | 'uploadGone';

export type CreatorUpdateLocalVideo = {
  file: File;
  objectUrl: string;
  meta: CreatorUpdateVideoSourceMeta;
  selection: CreatorUpdateVideoSelection | null;
  cover: CreatorUpdateVideoCover;
  thumbnailUrl: string | null;
  confirmed: boolean;
  phase: CreatorUpdateVideoUploadPhase;
  percent: number;
  failedStage: CreatorUpdateVideoFailedStage | null;
  failureDetail: string | null;
  failureReason: string | null;
};

export type CreatorUpdateVideoDialogResult = {
  selection: CreatorUpdateVideoSelection | null;
  cover: CreatorUpdateVideoCover;
  thumbnailUrl: string | null;
};

type Options = {
  config: CreatorUpdateVideoConfig;
  onPermissionDenied: () => void;
  record: CreatorUpdateRecord | null;
  getIdToken: () => Promise<string | null>;
  /** Returns the saved draft, creating it when needed. Null when it cannot be saved. */
  ensureRecord: (options: { skipPendingImage: boolean }) => Promise<CreatorUpdateRecord | null>;
  /** Applies a server record without resetting unsaved form fields. */
  onRecord: (record: CreatorUpdateRecord) => void;
  /** Called with the record returned by a successful attach. */
  onAttached: (record: CreatorUpdateRecord) => void;
  /** True when an image or video is already attached or staged. */
  hasExistingMedia: () => boolean;
  /** Called once the user has confirmed the new video. */
  onVideoConfirmed: () => void;
};

type Run = { id: number; controller: AbortController };

export function useCreatorUpdateVideoAuthoring({
  config,
  onPermissionDenied,
  record,
  getIdToken,
  ensureRecord,
  onRecord,
  onAttached,
  hasExistingMedia,
  onVideoConfirmed,
}: Options) {
  const [local, setLocal] = useState<CreatorUpdateLocalVideo | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [error, setError] = useState<CreatorUpdateVideoErrorCode | null>(null);
  const [recovered, setRecovered] = useState<CreatorUpdatePendingVideoAttach | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryFailed, setRecoveryFailed] = useState<string | null>(null);
  /** Small local frame shown while the server prepares the poster. */
  const [processingThumbUrl, setProcessingThumbUrl] = useState<string | null>(null);

  const localRef = useRef<CreatorUpdateLocalVideo | null>(null);
  const recordRef = useRef<CreatorUpdateRecord | null>(record);
  const runRef = useRef<Run | null>(null);
  /** A finished, not yet attached upload of the current local video. */
  const uploadRef = useRef<IssuedUpload | null>(null);
  const seqRef = useRef(0);
  const mountedRef = useRef(true);
  const callbacks = { getIdToken, ensureRecord, onRecord, onAttached, hasExistingMedia, onVideoConfirmed, onPermissionDenied, config };
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  recordRef.current = record;

  const commit = useCallback((next: CreatorUpdateLocalVideo | null) => {
    localRef.current = next;
    setLocal(next);
  }, []);

  /**
   * Best effort: cancels the storage session (when it may still be open) and
   * the server intent, independently. Unattached intents also expire on the
   * server, which then removes their bytes. When an attach committed first,
   * the attached record is shown instead.
   */
  const abandonUpload = useCallback((upload: IssuedUpload, uploadUrl: string | null) => {
    void (async () => {
      const { intentError } = await abandonCreatorUpdateVideoUpload({
        uploadUrl,
        cancelIntent: async () => {
          const token = await callbacksRef.current.getIdToken();
          await cancelCreatorUpdateVideoUploadIntent(token, upload.updateId, upload.uploadId);
        },
      });
      if (parseCreatorUpdateApiFailure(intentError).reasonCode !== 'upload_already_attached') return;
      clearCreatorUpdatePendingVideoAttach(upload.updateId);
      if (!mountedRef.current || recordRef.current?.id !== upload.updateId) return;
      try {
        const token = await callbacksRef.current.getIdToken();
        const fresh = await getCreatorUpdate(token, upload.updateId);
        if (mountedRef.current && recordRef.current?.id === upload.updateId) {
          callbacksRef.current.onAttached(fresh);
        }
      } catch {
        // The next load shows the attached video.
      }
    })();
  }, []);

  const patchLocal = useCallback(
    (patch: Partial<CreatorUpdateLocalVideo>) => {
      const current = localRef.current;
      if (!current) return;
      commit({ ...current, ...patch });
    },
    [commit],
  );

  const releaseLocal = useCallback(
    (options?: { keepThumbnail?: boolean }) => {
      runRef.current?.controller.abort();
      runRef.current = null;
      const unattached = uploadRef.current;
      uploadRef.current = null;
      if (unattached) {
        clearCreatorUpdatePendingVideoAttach(unattached.updateId);
        abandonUpload(unattached, null);
      }
      seqRef.current += 1;
      const current = localRef.current;
      if (current) {
        URL.revokeObjectURL(current.objectUrl);
        if (current.thumbnailUrl && !options?.keepThumbnail) URL.revokeObjectURL(current.thumbnailUrl);
      }
      commit(null);
      setDialogOpen(false);
    },
    [abandonUpload, commit],
  );

  useEffect(() => {
    const current = localRef.current;
    if (config.enabled && (!record || record.permittedActions.upload_video === true)) return;
    if (!current || current.phase === 'failed') return;
    runRef.current?.controller.abort();
    patchLocal({ phase: 'failed', failedStage: uploadRef.current ? 'attach' : 'intent', failureReason: 'creator_update_video_pilot_forbidden' });
  }, [config.enabled, record, patchLocal]);

  const setProcessingThumb = setProcessingThumbUrl;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runRef.current?.controller.abort();
      // An attach in flight keeps its intent for recovery after a reload.
      const unattached = uploadRef.current;
      uploadRef.current = null;
      if (unattached && localRef.current?.phase !== 'attaching') abandonUpload(unattached, null);
      const current = localRef.current;
      if (current) {
        URL.revokeObjectURL(current.objectUrl);
        if (current.thumbnailUrl) URL.revokeObjectURL(current.thumbnailUrl);
      }
      localRef.current = null;
    };
  }, [abandonUpload]);

  useEffect(
    () => () => {
      if (processingThumbUrl) URL.revokeObjectURL(processingThumbUrl);
    },
    [processingThumbUrl],
  );

  // The server poster replaces the local frame once available.
  const serverPoster = record?.video?.posterUrl ?? record?.video?.thumbnailUrl ?? null;
  const serverVideoPresent = record?.video != null;
  useEffect(() => {
    if (processingThumbUrl && (serverPoster || !serverVideoPresent)) setProcessingThumb(null);
  }, [processingThumbUrl, serverPoster, serverVideoPresent, setProcessingThumb]);

  const recordId = record?.id ?? null;
  useEffect(() => {
    setRecovered(recordId == null ? null : loadCreatorUpdatePendingVideoAttach(recordId));
  }, [recordId]);

  const attach = useCallback(
    async (input: {
      updateId: number;
      uploadId: string;
      selection: CreatorUpdateVideoSelection | null;
      sourceDurationMs: number | null;
      cover: CreatorUpdateVideoCover;
      signal?: AbortSignal;
    }): Promise<CreatorUpdateRecord> => {
      const send = async (expectedUpdatedAt: string) => {
        const token = await callbacksRef.current.getIdToken();
        return attachCreatorUpdateVideo(
          token,
          input.updateId,
          buildCreatorUpdateVideoAttachPayload({
            uploadId: input.uploadId,
            selection: input.selection,
            sourceDurationMs: input.sourceDurationMs,
            cover: input.cover,
            expectedUpdatedAt,
          }),
          input.signal,
        );
      };
      const current = recordRef.current;
      if (!current || current.id !== input.updateId) throw new Error('Creator update is not loaded');
      return send(current.updatedAt);
    },
    [],
  );

  const runAttach = useCallback(async () => {
    const current = localRef.current;
    const upload = uploadRef.current;
    if (!current || !current.confirmed || !upload || recordRef.current?.id !== upload.updateId || !callbacksRef.current.config.enabled || recordRef.current.permittedActions.upload_video !== true) return;
    const { updateId, uploadId } = upload;
    const seq = seqRef.current;
    const controller = new AbortController();
    runRef.current = { id: seq, controller };
    patchLocal({ phase: 'attaching', failedStage: null, failureDetail: null, failureReason: null });
    // Confirmed choices survive a refresh so the upload can be attached without re-uploading.
    saveCreatorUpdatePendingVideoAttach({
      updateId,
      uploadId,
      selection: current.selection,
      cover: current.cover,
      fileName: current.file.name,
      savedAt: Date.now(),
    });
    try {
      const attached = await attach({
        updateId,
        uploadId,
        selection: current.selection,
        sourceDurationMs: current.meta.durationMs,
        cover: current.cover,
        signal: controller.signal,
      });
      if (seq !== seqRef.current) return;
      uploadRef.current = null;
      clearCreatorUpdatePendingVideoAttach(updateId);
      callbacksRef.current.onAttached(attached);
      setProcessingThumb(current.thumbnailUrl);
      releaseLocal({ keepThumbnail: true });
    } catch (caught) {
      if (seq !== seqRef.current || isAbortError(caught)) return;
      const failure = failureFrom(caught);
      if (failure.reason === 'creator_update_video_disabled' || failure.reason === 'creator_update_video_pilot_forbidden') callbacksRef.current.onPermissionDenied();
      if (failure.reason && DISCARDED_UPLOAD_REASONS.has(failure.reason)) {
        // The server discarded the upload; retry starts a fresh upload.
        clearCreatorUpdatePendingVideoAttach(updateId);
        uploadRef.current = null;
      }
      patchLocal({
        phase: 'failed',
        failedStage: 'attach',
        failureDetail: failure.detail,
        failureReason: failure.reason,
      });
    }
  }, [attach, patchLocal, releaseLocal, setProcessingThumb]);

  const startUpload = useCallback(async () => {
    const current = localRef.current;
    if (!current || !callbacksRef.current.config.enabled || (recordRef.current && recordRef.current.permittedActions.upload_video !== true)) return;
    const seq = seqRef.current;
    const controller = new AbortController();
    runRef.current = { id: seq, controller };
    patchLocal({ phase: 'intent', percent: 0, failedStage: null, failureDetail: null, failureReason: null });

    let saved: CreatorUpdateRecord | null = null;
    try {
      saved = await callbacksRef.current.ensureRecord({ skipPendingImage: current.confirmed });
    } catch (caught) {
      if (seq !== seqRef.current) return;
      const failure = failureFrom(caught);
      if (failure.reason === 'creator_update_video_disabled' || failure.reason === 'creator_update_video_pilot_forbidden') callbacksRef.current.onPermissionDenied();
      patchLocal({ phase: 'failed', failedStage: 'intent', failureDetail: failure.detail, failureReason: failure.reason });
      return;
    }
    if (seq !== seqRef.current) return;
    if (!saved) {
      setError('draftRequired');
      releaseLocal();
      return;
    }
    if (!callbacksRef.current.config.enabled || saved.permittedActions.upload_video !== true) {
      patchLocal({ phase: 'failed', failedStage: 'intent', failureReason: 'creator_update_video_pilot_forbidden' });
      return;
    }

    let stage: CreatorUpdateVideoFailedStage = 'intent';
    let issued: IssuedUpload | null = null;
    /** Kept only in this closure while the session may still accept bytes. */
    let openSessionUrl: string | null = null;
    try {
      const token = await callbacksRef.current.getIdToken();
      const intent = await requestCreatorUpdateVideoUploadIntent(
        token,
        saved.id,
        buildCreatorUpdateVideoUploadIntentRequest(current.file),
        controller.signal,
      );
      issued = { updateId: saved.id, uploadId: intent.uploadId };
      openSessionUrl = intent.uploadUrl;
      if (seq !== seqRef.current) {
        abandonUpload(issued, openSessionUrl);
        return;
      }
      stage = 'upload';
      patchLocal({ phase: 'uploading', percent: 0 });
      let lastPercent = -1;
      await transferCreatorUpdateVideo({
        intent,
        file: current.file,
        signal: controller.signal,
        onProgress: (percent) => {
          if (seq !== seqRef.current || percent === lastPercent) return;
          lastPercent = percent;
          patchLocal({ percent });
        },
      });
      openSessionUrl = null;
      if (seq !== seqRef.current) {
        // Cancelled as the upload finished: the server cancel deletes the object.
        abandonUpload(issued, null);
        return;
      }
      uploadRef.current = issued;
      patchLocal({ phase: 'uploaded', percent: 100 });
    } catch (caught) {
      // Frees the uploader's pending-intent slot and deletes any finalized bytes.
      if (issued) abandonUpload(issued, openSessionUrl);
      if (seq !== seqRef.current || isAbortError(caught)) return;
      const failure = failureFrom(caught);
      if (failure.reason === 'creator_update_video_disabled' || failure.reason === 'creator_update_video_pilot_forbidden') callbacksRef.current.onPermissionDenied();
      patchLocal({ phase: 'failed', failedStage: stage, failureDetail: failure.detail, failureReason: failure.reason });
      return;
    }
    if (localRef.current?.confirmed) await runAttach();
  }, [abandonUpload, patchLocal, releaseLocal, runAttach]);

  const selectFile = useCallback(
    async (file: File | null) => {
      if (!file || !callbacksRef.current.config.enabled || (recordRef.current && recordRef.current.permittedActions.upload_video !== true)) return;
      setError(null);
      const fileIssue = validateCreatorUpdateVideoFile(file, config);
      if (fileIssue) {
        setError(fileIssue);
        return;
      }
      releaseLocal();
      const seq = seqRef.current;
      const objectUrl = URL.createObjectURL(file);
      commit({
        file,
        objectUrl,
        meta: { durationMs: null, width: null, height: null, playable: false },
        selection: null,
        cover: AUTO_CREATOR_UPDATE_VIDEO_COVER,
        thumbnailUrl: null,
        confirmed: false,
        phase: 'probing',
        percent: 0,
        failedStage: null,
        failureDetail: null,
        failureReason: null,
      });
      const meta = await probeCreatorUpdateVideo(objectUrl);
      if (seq !== seqRef.current || !callbacksRef.current.config.enabled || (recordRef.current && recordRef.current.permittedActions.upload_video !== true)) return;
      const sourceIssue = validateCreatorUpdateVideoSource(meta, config);
      if (sourceIssue) {
        setError(sourceIssue);
        releaseLocal();
        return;
      }
      const maxDurationMs = config.maxDurationSeconds * 1000;
      const selection =
        meta.durationMs != null
          ? defaultCreatorUpdateVideoSelection({ durationMs: meta.durationMs, maxDurationMs })
          : null;
      const replacing = callbacksRef.current.hasExistingMedia();
      const needsDialog =
        meta.durationMs == null || creatorUpdateVideoNeedsTrim(meta.durationMs, maxDurationMs) || replacing;
      patchLocal({ meta, selection, confirmed: !needsDialog, phase: 'waiting' });
      if (!needsDialog) callbacksRef.current.onVideoConfirmed();
      // Existing drafts upload while the creator trims; new updates wait for confirmation.
      if (recordRef.current || !needsDialog) void startUpload();
      if (needsDialog) setDialogOpen(true);
    },
    [commit, config, patchLocal, releaseLocal, startUpload],
  );

  const confirmDialog = useCallback(
    (result: CreatorUpdateVideoDialogResult) => {
      const current = localRef.current;
      if (!current) {
        if (result.thumbnailUrl) URL.revokeObjectURL(result.thumbnailUrl);
        return;
      }
      if (current.thumbnailUrl && current.thumbnailUrl !== result.thumbnailUrl) {
        URL.revokeObjectURL(current.thumbnailUrl);
      }
      const wasConfirmed = current.confirmed;
      patchLocal({ selection: result.selection, cover: result.cover, thumbnailUrl: result.thumbnailUrl, confirmed: true });
      setDialogOpen(false);
      if (!wasConfirmed) callbacksRef.current.onVideoConfirmed();
      const phase = localRef.current?.phase;
      if (phase === 'waiting' && !runRef.current) void startUpload();
      else if (phase === 'uploaded') void runAttach();
    },
    [patchLocal, runAttach, startUpload],
  );

  const cancelDialog = useCallback(() => {
    const current = localRef.current;
    if (current && !current.confirmed) {
      releaseLocal();
      return;
    }
    setDialogOpen(false);
  }, [releaseLocal]);

  const openDialog = useCallback(() => {
    const current = localRef.current;
    if (!current || current.phase === 'attaching') return;
    setDialogOpen(true);
  }, []);

  const retry = useCallback(() => {
    const current = localRef.current;
    if (!current || current.phase !== 'failed') return;
    if (current.failedStage === 'attach' && uploadRef.current) void runAttach();
    else void startUpload();
  }, [runAttach, startUpload]);

  const retryRecovered = useCallback(async () => {
    const pending = recovered;
    if (!pending || recoveryBusy || !callbacksRef.current.config.enabled || recordRef.current?.permittedActions.upload_video !== true) return;
    setRecoveryBusy(true);
    setRecoveryFailed(null);
    try {
      const attached = await attach({
        updateId: pending.updateId,
        uploadId: pending.uploadId,
        selection: pending.selection,
        sourceDurationMs: null,
        cover: pending.cover,
      });
      clearCreatorUpdatePendingVideoAttach(pending.updateId);
      setRecovered(null);
      callbacksRef.current.onAttached(attached);
    } catch (caught) {
      const failure = failureFrom(caught);
      if (failure.reason === 'creator_update_video_disabled' || failure.reason === 'creator_update_video_pilot_forbidden') callbacksRef.current.onPermissionDenied();
      if (failure.reason && GONE_UPLOAD_REASONS.has(failure.reason)) {
        clearCreatorUpdatePendingVideoAttach(pending.updateId);
        setRecovered(null);
        setError('uploadGone');
      } else {
        setRecoveryFailed(failure.reason ?? failure.detail ?? 'unknown');
      }
    } finally {
      setRecoveryBusy(false);
    }
  }, [attach, recovered, recoveryBusy]);

  const dismissRecovered = useCallback(() => {
    if (recovered) {
      clearCreatorUpdatePendingVideoAttach(recovered.updateId);
      abandonUpload({ updateId: recovered.updateId, uploadId: recovered.uploadId }, null);
    }
    setRecovered(null);
    setRecoveryFailed(null);
  }, [abandonUpload, recovered]);

  const discard = useCallback(() => {
    releaseLocal();
  }, [releaseLocal]);

  const clearError = useCallback(() => setError(null), []);

  return {
    local,
    dialogOpen,
    error,
    clearError,
    recovered,
    recoveryBusy,
    recoveryFailed,
    processingThumbUrl,
    /** A local video exists that is not attached yet. */
    active: local != null,
    selectFile,
    confirmDialog,
    cancelDialog,
    openDialog,
    retry,
    retryRecovered,
    dismissRecovered,
    discard,
  };
}
