'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { StudioApiError } from '@/lib/api/studioApiClient';
import {
  discardGuidedSessionMediaReplacement,
  getGuidedSession,
  retryGuidedSessionMediaReplacement,
  type StudioGuidedSession,
} from '@/lib/api/studioGuidedSessions';
import { formatDurationClock } from '@/lib/studio/formatDuration';
import {
  GUIDED_SESSION_MEDIA_SLOTS,
  guidedSessionCoverPreviewUrl,
  guidedSessionCanonicalVideoUrl,
  guidedSessionMediaUrl,
  validateGuidedSessionMediaFile,
} from '@/lib/studio/guidedSessionMedia';
import type { OnGuidedSessionMediaUpdated } from '@/lib/studio/guidedSessionMediaTypes';
import { uploadLiveMediaReplacement } from '@/lib/studio/liveMediaReplacementUpload';
import {
  canContinueReservedUpload,
  canDiscardReplacement,
  canRetryFailedReplacement,
  canStartNewReplacement,
  creatorSafeReplacementError,
  livePrimaryMediaType,
  ReplacementFlowError,
  replacementActivity,
  replacementConflictAction,
  type ReplacementActivity,
} from '@/lib/studio/mediaReplacement';
import { getStudioApiErrorCode, parseStudioApiError } from '@/lib/studio/parseStudioApiError';
import PracticeStartOffsetField from '@/components/studio/guided-session/PracticeStartOffsetField';

type Props = {
  session: StudioGuidedSession;
  directUploadEnabled?: boolean;
  onSessionUpdated: OnGuidedSessionMediaUpdated;
};

export default function LiveMediaReplacement({ session, directUploadEnabled = false, onSessionUpdated }: Props) {
  const { getIdToken } = useAuth();
  const t = useTranslations('replacement');
  const tv = useTranslations('mediaValidation');
  const tm = useTranslations('media');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const playbackRef = useRef<HTMLMediaElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [percent, setPercent] = useState(0);
  const [busy, setBusy] = useState<'retry' | 'discard' | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [coverUploading, setCoverUploading] = useState(false);
  const [coverPercent, setCoverPercent] = useState(0);
  const [coverBusy, setCoverBusy] = useState<'retry' | 'discard' | null>(null);
  const [coverConfirmDiscard, setCoverConfirmDiscard] = useState(false);
  const [coverMessage, setCoverMessage] = useState<string | null>(null);

  const mediaType = livePrimaryMediaType(session);
  const replacement = session.media_replacement ?? null;
  const primaryReplacement = replacement?.media_type === mediaType ? replacement : null;
  const coverReplacement = replacement?.media_type === 'thumbnail' ? replacement : null;
  const activity = replacementActivity(primaryReplacement, mediaType);
  const currentUrl =
    mediaType === 'video'
      ? guidedSessionCanonicalVideoUrl(session)
      : mediaType === 'audio'
        ? guidedSessionMediaUrl(session, 'audio')
        : null;
  const accept =
    GUIDED_SESSION_MEDIA_SLOTS.find((slot) => slot.role === mediaType)?.accept ?? '';

  const onCoverFile = async (file: File | undefined) => {
    if (!file || coverUploading || coverBusy || !directUploadEnabled) return;
    if (coverInputRef.current) coverInputRef.current.value = '';
    const validation = validateGuidedSessionMediaFile(file, 'thumbnail');
    if (validation) {
      setCoverMessage(validation.code === 'tooLarge' ? tv('tooLarge', { maxMb: validation.maxMb }) : tv(validation.code));
      return;
    }
    if (replacement && replacement.media_type !== 'thumbnail') {
      setCoverMessage(t('alreadyOpen'));
      return;
    }
    if (!canContinueReservedUpload(coverReplacement) && !canStartNewReplacement(coverReplacement)) {
      setCoverMessage(t('alreadyOpen'));
      return;
    }
    setCoverUploading(true);
    setCoverPercent(0);
    setCoverMessage(null);
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    try {
      const outcome = await uploadLiveMediaReplacement({
        session,
        file,
        mediaType: 'thumbnail',
        getIdToken,
        directUploadEnabled,
        signal: controller.signal,
        onProgress: setCoverPercent,
        onReserved: (reserved) => applySession({ ...session, media_replacement: reserved }),
      });
      applySession(outcome.session);
      if (outcome.kind === 'conflict') setCoverMessage(conflictMessage(outcome.code, t));
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      const code = getStudioApiErrorCode(error);
      setCoverMessage(replacementConflictAction(code) === 'validation' ? t('validation') : t('uploadFailed'));
    } finally {
      uploadAbortRef.current = null;
      setCoverUploading(false);
    }
  };

  const onCoverAction = async (action: 'retry' | 'discard') => {
    if (!coverReplacement?.generation || coverBusy) return;
    setCoverBusy(action);
    setCoverMessage(null);
    try {
      const token = await getIdToken();
      if (action === 'retry') {
        const next = await retryGuidedSessionMediaReplacement(session.id, coverReplacement.generation, token);
        applySession({ ...session, media_replacement: next });
      } else {
        await discardGuidedSessionMediaReplacement(session.id, coverReplacement.generation, token);
        applySession(await getGuidedSession(session.id, token));
        setCoverConfirmDiscard(false);
      }
    } catch (error) {
      const code = getStudioApiErrorCode(error);
      if (replacementConflictAction(code) === 'refetch') {
        try { applySession(await getGuidedSession(session.id, await getIdToken())); } catch { /* retain current state */ }
        setCoverMessage(conflictMessage(code, t));
      } else setCoverMessage(t('generic'));
    } finally {
      setCoverBusy(null);
    }
  };

  if (!mediaType && !directUploadEnabled) return null;

  const applySession = (next: StudioGuidedSession) => {
    onSessionUpdated(next);
  };

  const onPickFile = () => {
    setMessage(null);
    fileInputRef.current?.click();
  };

  const onFile = async (file: File | undefined) => {
    if (!file || !mediaType || uploading || busy) return;
    if (fileInputRef.current) fileInputRef.current.value = '';

    const validation = validateGuidedSessionMediaFile(file, mediaType);
    if (validation) {
      setMessage(
        validation.code === 'tooLarge'
          ? tv('tooLarge', { maxMb: validation.maxMb })
          : tv(validation.code),
      );
      return;
    }

    const continuing = canContinueReservedUpload(replacement);
    if (!continuing && !canStartNewReplacement(replacement)) {
      setMessage(t('alreadyOpen'));
      return;
    }

    setUploading(true);
    const uploadController = new AbortController();
    uploadAbortRef.current = uploadController;
    setPercent(0);
    setMessage(null);
    try {
      const outcome = await uploadLiveMediaReplacement({
        session,
        file,
        mediaType,
        getIdToken,
        directUploadEnabled,
        signal: uploadController.signal,
        onProgress: setPercent,
        onReserved: (reserved) => {
          applySession({ ...session, media_replacement: reserved });
        },
      });
      applySession(outcome.session);
      if (outcome.kind === 'conflict') {
        setMessage(conflictMessage(outcome.code, t));
      }
    } catch (error) {
      uploadAbortRef.current = null;
      if (error instanceof DOMException && error.name === 'AbortError') {
        setMessage(null);
        return;
      }
      if (error instanceof ReplacementFlowError) {
        setMessage(error.code === 'extension_mismatch' ? t('extensionMismatch') : t('generic'));
        return;
      }
      const code = getStudioApiErrorCode(error);
      if (replacementConflictAction(code) === 'validation') {
        setMessage(code === 'media_role_mismatch' ? t('wrongType') : t('validation'));
        return;
      }
      if (error instanceof StudioApiError && (error.status === 401 || error.status === 403)) {
        setMessage(parseStudioApiError(error));
        return;
      }
      setMessage(t('uploadFailed'));
    } finally {
      uploadAbortRef.current = null;
      setUploading(false);
    }
  };

  const onRetry = async () => {
    if (!replacement?.generation || busy || uploading) return;
    setBusy('retry');
    setMessage(null);
    try {
      const token = await getIdToken();
      const next = await retryGuidedSessionMediaReplacement(
        session.id,
        replacement.generation,
        token,
      );
      applySession({ ...session, media_replacement: next });
    } catch (error) {
      const code = getStudioApiErrorCode(error);
      if (replacementConflictAction(code) === 'refetch') {
        try {
          const token = await getIdToken();
          applySession(await getGuidedSession(session.id, token));
        } catch {
          /* keep the previous session */
        }
        setMessage(conflictMessage(code, t));
      } else {
        setMessage(t('generic'));
      }
    } finally {
      setBusy(null);
    }
  };

  const onDiscard = async () => {
    if (!replacement?.generation || busy || uploading) return;
    setBusy('discard');
    setMessage(null);
    try {
      const token = await getIdToken();
      await discardGuidedSessionMediaReplacement(session.id, replacement.generation, token);
      applySession(await getGuidedSession(session.id, token));
      setConfirmDiscard(false);
    } catch (error) {
      const code = getStudioApiErrorCode(error);
      if (replacementConflictAction(code) === 'refetch') {
        try {
          const token = await getIdToken();
          applySession(await getGuidedSession(session.id, token));
        } catch {
          /* keep the previous session */
        }
        setMessage(conflictMessage(code, t));
      } else {
        setMessage(t('generic'));
      }
    } finally {
      setBusy(null);
    }
  };

  const displayActivity: ReplacementActivity | 'uploading' = uploading ? 'uploading' : activity;
  const safeFailure = creatorSafeReplacementError(replacement?.error);
  const duration =
    replacement?.proposed_duration_seconds != null
      ? formatDurationClock(replacement.proposed_duration_seconds)
      : null;
  const showReplace =
    !uploading &&
    (canStartNewReplacement(replacement) || displayActivity === 'idle');
  const showContinue = !uploading && canContinueReservedUpload(replacement);
  const showRetry = !uploading && canRetryFailedReplacement(primaryReplacement, mediaType);
  const showDiscard = !uploading && canDiscardReplacement(primaryReplacement);
  const coverActivity = replacementActivity(coverReplacement, 'thumbnail');
  const coverPreview = guidedSessionCoverPreviewUrl(session);

  return (
    <div className="creator-workspace__replacement">
      {directUploadEnabled ? (
        <section className="creator-workspace__replacement-current" aria-label={t('currentCover')}>
          <div className="creator-workspace__replacement-heading">
            <h3>{t('currentCover')}</h3>
            <span className="creator-workspace__replacement-live">{t('liveBadge')}</span>
          </div>
          {coverPreview ? <Image className="creator-workspace__media-cover" src={coverPreview} alt={t('currentCover')} width={640} height={360} unoptimized /> : null}
          <div className="creator-workspace__replacement-proposal" role="status">
            {coverUploading ? <p className="creator-workspace__media-status creator-workspace__media-status--uploading">{t('uploading', { percent: coverPercent })}</p> : null}
            {coverActivity === 'awaiting_upload' && !coverUploading ? <p className="creator-workspace__media-status">{t('readyToUpload')}</p> : null}
            {coverActivity === 'awaiting_review' ? <><p className="creator-workspace__replacement-title">{t('awaitingReviewCover')}</p><p className="creator-workspace__media-optimize-note">{t('awaitingReviewBody')}</p></> : null}
            {coverActivity === 'rejected' ? <><p className="creator-workspace__replacement-title">{t('rejectedTitle')}</p>{coverReplacement?.rejection_reason ? <p className="creator-workspace__media-optimize-note">{t('rejectedReason', { reason: coverReplacement.rejection_reason })}</p> : null}<p className="creator-workspace__media-optimize-note">{t('rejectedBody')}</p></> : null}
            {coverActivity === 'failed' ? <><p className="creator-workspace__replacement-title">{t('failedTitle')}</p>{creatorSafeReplacementError(coverReplacement?.error) ? <p className="creator-workspace__media-optimize-note">{creatorSafeReplacementError(coverReplacement?.error)}</p> : null}</> : null}
            {coverActivity === 'cancelled' ? <p className="creator-workspace__media-optimize-note">{t('cancelledBody')}</p> : null}
            {coverActivity === 'promoted' ? <p className="creator-workspace__media-status creator-workspace__media-status--attached">{t('promoted')}</p> : null}
            {coverMessage ? <p className="studio-form__error" role="alert">{coverMessage}</p> : null}
            <div className="creator-workspace__media-recovery">
              {coverUploading ? <button type="button" className="creator-workspace__media-btn creator-workspace__media-btn--ghost" onClick={() => uploadAbortRef.current?.abort()}>{t('cancelUpload')}</button> : null}
              {!coverUploading && canContinueReservedUpload(coverReplacement) ? <button type="button" className="creator-workspace__media-btn creator-workspace__media-btn--primary" onClick={() => coverInputRef.current?.click()}>{t('continueUpload')}</button> : null}
              {!coverUploading && (!coverReplacement || canStartNewReplacement(coverReplacement)) && (!replacement || replacement.media_type === 'thumbnail') ? <button type="button" className="creator-workspace__media-btn creator-workspace__media-btn--primary" onClick={() => coverInputRef.current?.click()}>{t('replaceCover')}</button> : null}
              {!coverUploading && canRetryFailedReplacement(coverReplacement, 'thumbnail') ? <button type="button" className="creator-workspace__media-btn creator-workspace__media-btn--primary" disabled={coverBusy != null} onClick={() => void onCoverAction('retry')}>{coverBusy === 'retry' ? t('retrying') : t('retry')}</button> : null}
              {!coverUploading && canDiscardReplacement(coverReplacement) && !coverConfirmDiscard ? <button type="button" className="creator-workspace__media-btn creator-workspace__media-btn--ghost" disabled={coverBusy != null} onClick={() => setCoverConfirmDiscard(true)}>{t('discard')}</button> : null}
            </div>
            {coverConfirmDiscard ? <div className="creator-workspace__replacement-confirm"><p>{t('discardConfirm')}</p><p className="creator-workspace__media-optimize-note">{t('discardNote')}</p><div className="creator-workspace__media-recovery"><button type="button" className="creator-workspace__media-btn" disabled={coverBusy != null} onClick={() => void onCoverAction('discard')}>{coverBusy === 'discard' ? t('discarding') : t('discard')}</button><button type="button" className="creator-workspace__media-btn creator-workspace__media-btn--ghost" disabled={coverBusy != null} onClick={() => setCoverConfirmDiscard(false)}>{t('keep')}</button></div></div> : null}
            <input ref={coverInputRef} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" hidden onChange={(event) => void onCoverFile(event.target.files?.[0])} />
          </div>
        </section>
      ) : null}
      {mediaType ? <article className="creator-workspace__replacement-current">
        <div className="creator-workspace__replacement-heading">
          <h3>{mediaType === 'video' ? t('currentVideo') : t('currentAudio')}</h3>
          <span className="creator-workspace__replacement-live">{t('liveBadge')}</span>
        </div>
        {currentUrl && mediaType === 'video' ? (
          <video
            ref={(element) => {
              playbackRef.current = element;
            }}
            className="creator-workspace__media-video"
            controls
            preload="metadata"
            playsInline
            src={currentUrl}
          />
        ) : null}
        {currentUrl && mediaType === 'audio' ? (
          <audio
            ref={(element) => {
              playbackRef.current = element;
            }}
            className="creator-workspace__media-audio"
            controls
            preload="metadata"
            src={currentUrl}
          >
            {tm('audioUnsupported')}
          </audio>
        ) : null}
        {currentUrl ? (
          <PracticeStartOffsetField
            session={session}
            mediaKind={mediaType as 'audio' | 'video'}
            mediaRef={playbackRef}
            onSessionUpdated={onSessionUpdated}
          />
        ) : null}
      </article> : null}

      {mediaType ? <div className="creator-workspace__replacement-proposal" role="status">
        {displayActivity === 'uploading' ? (
          <p className="creator-workspace__media-status creator-workspace__media-status--uploading">
            {t('uploading', { percent })}
          </p>
        ) : null}
        {displayActivity === 'awaiting_upload' ? (
          <p className="creator-workspace__media-status">{t('readyToUpload')}</p>
        ) : null}
        {displayActivity === 'preparing' ? (
          <p className="creator-workspace__media-status creator-workspace__media-status--optimizing">
            {t('preparingVideo')}
          </p>
        ) : null}
        {displayActivity === 'optimizing' ? (
          <p className="creator-workspace__media-status creator-workspace__media-status--optimizing">
            {t('optimizingVideo')}
          </p>
        ) : null}
        {displayActivity === 'awaiting_review' ? (
          <>
            <p className="creator-workspace__replacement-title">
              {mediaType === 'video' ? t('awaitingReviewVideo') : t('awaitingReviewAudio')}
            </p>
            <p className="creator-workspace__media-optimize-note">{t('awaitingReviewBody')}</p>
            {duration ? (
              <p className="creator-workspace__media-optimize-note">
                {t('proposedDuration', { duration })}
              </p>
            ) : null}
          </>
        ) : null}
        {displayActivity === 'failed' ? (
          <>
            <p className="creator-workspace__replacement-title">{t('failedTitle')}</p>
            {safeFailure ? (
              <p className="creator-workspace__media-optimize-note">{safeFailure}</p>
            ) : null}
          </>
        ) : null}
        {displayActivity === 'rejected' ? (
          <>
            <p className="creator-workspace__replacement-title">{t('rejectedTitle')}</p>
            {replacement?.rejection_reason ? (
              <p className="creator-workspace__media-optimize-note">
                {t('rejectedReason', { reason: replacement.rejection_reason })}
              </p>
            ) : null}
            <p className="creator-workspace__media-optimize-note">{t('rejectedBody')}</p>
          </>
        ) : null}
        {displayActivity === 'cancelled' ? (
          <>
            <p className="creator-workspace__replacement-title">{t('cancelledTitle')}</p>
            <p className="creator-workspace__media-optimize-note">{t('cancelledBody')}</p>
          </>
        ) : null}
        {displayActivity === 'promoted' ? (
          <p className="creator-workspace__media-status creator-workspace__media-status--attached">
            {t('promoted')}
          </p>
        ) : null}

        {message ? (
          <p className="studio-form__error" role="alert">
            {message}
          </p>
        ) : null}

        <div className="creator-workspace__media-recovery">
          {uploading && directUploadEnabled ? (
            <button type="button" className="creator-workspace__media-btn creator-workspace__media-btn--ghost" onClick={() => uploadAbortRef.current?.abort()}>
              {t('cancelUpload')}
            </button>
          ) : null}
          {showContinue ? (
            <button
              type="button"
              className="creator-workspace__media-btn creator-workspace__media-btn--primary"
              onClick={onPickFile}
              disabled={uploading || busy != null}
            >
              {t('continueUpload')}
            </button>
          ) : null}
          {showReplace ? (
            <button
              type="button"
              className={`creator-workspace__media-btn${
                showRetry
                  ? ' creator-workspace__media-btn--ghost'
                  : ' creator-workspace__media-btn--primary'
              }`}
              onClick={onPickFile}
              disabled={uploading || busy != null}
            >
              {mediaType === 'video' ? t('replaceVideo') : t('replaceAudio')}
            </button>
          ) : null}
          {showRetry ? (
            <button
              type="button"
              className="creator-workspace__media-btn creator-workspace__media-btn--primary"
              onClick={() => void onRetry()}
              disabled={busy != null}
            >
              {busy === 'retry' ? t('retrying') : t('retry')}
            </button>
          ) : null}
          {showDiscard && !confirmDiscard ? (
            <button
              type="button"
              className="creator-workspace__media-btn creator-workspace__media-btn--ghost"
              onClick={() => setConfirmDiscard(true)}
              disabled={busy != null}
            >
              {t('discard')}
            </button>
          ) : null}
        </div>

        {confirmDiscard ? (
          <div className="creator-workspace__replacement-confirm">
            <p>{t('discardConfirm')}</p>
            <p className="creator-workspace__media-optimize-note">{t('discardNote')}</p>
            <div className="creator-workspace__media-recovery">
              <button
                type="button"
                className="creator-workspace__media-btn"
                onClick={() => void onDiscard()}
                disabled={busy != null}
              >
                {busy === 'discard' ? t('discarding') : t('discard')}
              </button>
              <button
                type="button"
                className="creator-workspace__media-btn creator-workspace__media-btn--ghost"
                onClick={() => setConfirmDiscard(false)}
                disabled={busy != null}
              >
                {t('keep')}
              </button>
            </div>
          </div>
        ) : null}

        <input
          ref={fileInputRef}
          type="file"
          accept={accept}
          hidden
          onChange={(event) => {
            void onFile(event.target.files?.[0]);
          }}
        />
      </div> : null}
    </div>
  );
}

function conflictMessage(
  code: string | null,
  t: (key: 'alreadyOpen' | 'stale' | 'invalidState' | 'generic') => string,
): string {
  if (code === 'replacement_already_open') return t('alreadyOpen');
  if (code === 'stale_generation') return t('stale');
  if (code === 'invalid_state') return t('invalidState');
  return t('generic');
}
