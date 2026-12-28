'use client';

import { useId, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import {
  formatCreatorUpdateVideoFileSize,
  formatCreatorUpdateVideoTime,
  type CreatorUpdatePendingVideoAttach,
  type CreatorUpdateVideo,
} from '@/lib/studio/creatorUpdateVideo';
import type { CreatorUpdateLocalVideo } from '@/hooks/useCreatorUpdateVideoAuthoring';

type Props = {
  editable: boolean;
  busy: boolean;
  imageAllowed: boolean;
  videoAllowed: boolean;
  helperText: string;
  imageSrc: string | null;
  /** The staged image will replace the saved video on save. */
  imageReplacesVideo: boolean;
  serverVideo: CreatorUpdateVideo | null;
  removeVideoStaged: boolean;
  local: CreatorUpdateLocalVideo | null;
  processingThumbUrl: string | null;
  recovered: CreatorUpdatePendingVideoAttach | null;
  recoveryBusy: boolean;
  recoveryFailed: string | null;
  statusExhausted: boolean;
  statusChecking: boolean;
  errorText: string | null;
  removeVideoAllowed: boolean;
  retryProcessingAllowed: boolean;
  retryingProcessing: boolean;
  /** Message for a server or storage failure reason, when one is known. */
  describeFailure: (reason: string | null) => string | null;
  onRetryProcessing: () => void;
  onPickImage: () => void;
  onPickVideo: () => void;
  onRemoveImage: () => void;
  onRemoveVideo: () => void;
  onUndoRemoveVideo: () => void;
  onCancelLocal: () => void;
  onRetryLocal: () => void;
  onEditLocal: () => void;
  onCheckStatus: () => void;
  onRetryRecovered: () => void;
  onDismissRecovered: () => void;
};

function segmentText(
  t: ReturnType<typeof useTranslations<'updates'>>,
  startMs: number | null,
  endMs: number | null,
): string | null {
  if (startMs == null || endMs == null || endMs <= startMs) return null;
  return t('videoSegmentSummary', {
    start: formatCreatorUpdateVideoTime(startMs),
    end: formatCreatorUpdateVideoTime(endMs),
    duration: formatCreatorUpdateVideoTime(endMs - startMs),
  });
}

function VideoThumb({ src }: { src: string | null }) {
  return (
    <span className="studio-update-media__thumb" aria-hidden>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" />
      ) : (
        <svg viewBox="0 0 24 24" fill="none">
          <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10.5 9.5v5l4-2.5-4-2.5Z" fill="currentColor" />
        </svg>
      )}
    </span>
  );
}

export default function CreatorUpdateMediaSection(props: Props) {
  const t = useTranslations('updates');
  const menuId = useId();
  const [menuOpen, setMenuOpen] = useState(false);
  const {
    editable,
    busy,
    imageAllowed,
    videoAllowed,
    local,
    serverVideo,
    imageSrc,
    removeVideoStaged,
    recovered,
  } = props;

  const hasVideo = local != null || (serverVideo != null && !removeVideoStaged && !props.imageReplacesVideo);
  const hasMedia = hasVideo || imageSrc != null;
  const locked = !editable || busy;
  const uploading =
    local != null && local.phase !== 'failed' && local.phase !== 'probing' && local.phase !== 'waiting';

  const pick = (kind: 'image' | 'video') => {
    setMenuOpen(false);
    if (kind === 'image') props.onPickImage();
    else props.onPickVideo();
  };

  const menu = (
    <div className="studio-update-media__menu">
      <button
        type="button"
        className="studio-update-editor__chip"
        aria-expanded={menuOpen}
        aria-controls={menuId}
        disabled={locked || (!imageAllowed && !videoAllowed) || local?.phase === 'attaching'}
        onClick={() => setMenuOpen((open) => !open)}
      >
        {hasMedia ? t('mediaReplace') : `+ ${t('mediaAdd')}`}
      </button>
      {menuOpen ? (
        <div id={menuId} className="studio-update-media__options" role="group" aria-label={t('mediaAdd')}>
          <button
            type="button"
            className="studio-update-editor__chip"
            disabled={locked || !imageAllowed}
            onClick={() => pick('image')}
          >
            {t('mediaAddImage')}
          </button>
          {videoAllowed ? <button
            type="button"
            className="studio-update-editor__chip"
            disabled={locked || !videoAllowed}
            onClick={() => pick('video')}
          >
            {t('mediaAddVideo')}
          </button> : null}
        </div>
      ) : null}
    </div>
  );

  let body: ReactNode = null;

  if (local) {
    const failedMessage =
      local.failedStage === 'attach'
        ? t('videoAttachFailed')
        : local.failedStage === 'upload'
          ? t('videoUploadFailed')
          : t('videoIntentFailed');
    const failureExplanation =
      local.phase === 'failed' ? props.describeFailure(local.failureReason) ?? local.failureDetail : null;
    const statusText =
      local.phase === 'probing'
        ? t('videoProbing')
        : local.phase === 'waiting'
          ? local.confirmed
            ? t('videoUploadPreparing')
            : t('videoAwaitingSegment')
          : local.phase === 'intent'
            ? t('videoUploadPreparing')
            : local.phase === 'uploading'
              ? t('videoUploading', { percent: local.percent })
              : local.phase === 'uploaded'
                ? local.confirmed
                  ? t('videoAttaching')
                  : t('videoUploadedAwaitingSegment')
                : local.phase === 'attaching'
                  ? t('videoAttaching')
                  : failedMessage;
    const segment = segmentText(t, local.selection?.startMs ?? null, local.selection?.endMs ?? null);
    body = (
      <div className="studio-update-media__card" aria-live="polite">
        <VideoThumb src={local.thumbnailUrl} />
        <div className="studio-update-media__details">
          <p className="studio-update-media__name" dir="auto">
            {local.file.name}
          </p>
          <p className="studio-update-media__meta">
            {segment ? (
              <>
                <bdi dir="ltr">{segment}</bdi>
                {' · '}
              </>
            ) : null}
            {formatCreatorUpdateVideoFileSize(local.file.size)}
          </p>
          <p
            className={`studio-update-media__status${
              local.phase === 'failed' ? ' studio-update-media__status--error' : ''
            }`}
            role={local.phase === 'failed' ? 'alert' : 'status'}
          >
            {statusText}
          </p>
          {failureExplanation ? <p className="studio-update-media__meta">{failureExplanation}</p> : null}
          {uploading ? (
            <div
              className="studio-update-media__progress"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={local.phase === 'uploading' ? local.percent : undefined}
              aria-label={t('videoUploadProgressLabel')}
            >
              <span
                className={local.phase === 'uploading' ? undefined : 'studio-update-media__progress--indeterminate'}
                style={local.phase === 'uploading' ? { width: `${local.percent}%` } : undefined}
              />
            </div>
          ) : null}
          <div className="studio-update-media__actions">
            {local.phase === 'failed' ? (
              <button type="button" className="studio-update-editor__chip" onClick={props.onRetryLocal}>
                {t('videoRetry')}
              </button>
            ) : null}
            {local.meta.durationMs != null && local.phase !== 'attaching' && local.phase !== 'probing' ? (
              <button type="button" className="studio-update-editor__chip" onClick={props.onEditLocal}>
                {t('videoEditSegment')}
              </button>
            ) : null}
            <button
              type="button"
              className="studio-update-editor__chip"
              disabled={local.phase === 'attaching'}
              onClick={props.onCancelLocal}
            >
              {uploading ? t('videoCancelUpload') : t('cancel')}
            </button>
          </div>
        </div>
      </div>
    );
  } else if (recovered) {
    body = (
      <div className="studio-update-media__card" role="status">
        <VideoThumb src={null} />
        <div className="studio-update-media__details">
          <p className="studio-update-media__status">
            {t('videoRecoveryBody', { name: recovered.fileName || t('videoUntitled') })}
          </p>
          {props.recoveryFailed ? (
            <p className="studio-update-media__meta" role="alert">
              {props.describeFailure(props.recoveryFailed) ?? t('videoAttachFailed')}
            </p>
          ) : null}
          <div className="studio-update-media__actions">
            <button
              type="button"
              className="studio-update-editor__chip"
              disabled={props.recoveryBusy || locked}
              onClick={props.onRetryRecovered}
            >
              {props.recoveryBusy ? t('videoAttaching') : t('videoRetry')}
            </button>
            <button
              type="button"
              className="studio-update-editor__chip"
              disabled={props.recoveryBusy}
              onClick={props.onDismissRecovered}
            >
              {t('cancel')}
            </button>
          </div>
        </div>
      </div>
    );
  } else if (serverVideo && !removeVideoStaged && !props.imageReplacesVideo) {
    const segment = segmentText(t, serverVideo.trimStartMs, serverVideo.trimEndMs);
    const thumb = serverVideo.posterUrl ?? props.processingThumbUrl;
    body = (
      <div className="studio-update-media__card" aria-live="polite">
        <VideoThumb src={thumb} />
        <div className="studio-update-media__details">
          {serverVideo.status === 'processing' ? (
            <>
              <p className="studio-update-media__status">{t('videoProcessingTitle')}</p>
              <p className="studio-update-media__meta">{t('videoProcessingBody')}</p>
              {props.statusExhausted ? (
                <div className="studio-update-media__actions">
                  <button
                    type="button"
                    className="studio-update-editor__chip"
                    disabled={props.statusChecking}
                    onClick={props.onCheckStatus}
                  >
                    {t('videoCheckStatus')}
                  </button>
                </div>
              ) : null}
            </>
          ) : serverVideo.status === 'failed' ? (
            <>
              <p className="studio-update-media__status studio-update-media__status--error" role="alert">
                {t('videoFailedTitle')}
              </p>
              <p className="studio-update-media__meta">
                {props.retryProcessingAllowed ? t('videoFailedRetryBody') : t('videoFailedBody')}
              </p>
            </>
          ) : (
            <>
              <p className="studio-update-media__status">{t('videoReady')}</p>
              {segment ? (
                <p className="studio-update-media__meta">
                  <bdi dir="ltr">{segment}</bdi>
                </p>
              ) : null}
            </>
          )}
          <div className="studio-update-media__actions">
            {serverVideo.status === 'failed' && props.retryProcessingAllowed ? (
              <button
                type="button"
                className="studio-update-editor__chip"
                disabled={locked || props.retryingProcessing}
                onClick={props.onRetryProcessing}
              >
                {props.retryingProcessing ? t('videoRetryingProcessing') : t('videoRetryProcessing')}
              </button>
            ) : null}
            {menu}
            {props.removeVideoAllowed ? (
              <button
                type="button"
                className="studio-update-editor__chip"
                disabled={locked}
                onClick={props.onRemoveVideo}
              >
                {t('removeVideo')}
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="studio-update-editor__media studio-update-media">
      {body}
      {!local && !recovered && !(serverVideo && !removeVideoStaged && !props.imageReplacesVideo) ? (
        <div className="studio-update-editor__image-actions">
          {menu}
          {imageSrc ? (
            <button type="button" className="studio-update-editor__chip" disabled={locked} onClick={props.onRemoveImage}>
              {t('removeImage')}
            </button>
          ) : null}
        </div>
      ) : null}
      {removeVideoStaged ? (
        <p className="studio-update-media__note" role="status">
          {t('videoRemovePending')}{' '}
          <button type="button" className="studio-update-media__link" disabled={locked} onClick={props.onUndoRemoveVideo}>
            {t('videoUndoRemove')}
          </button>
        </p>
      ) : null}
      {props.imageReplacesVideo ? (
        <p className="studio-update-media__note" role="status">
          {t('imageReplacesVideo')}
        </p>
      ) : null}
      {!hasMedia && props.helperText ? <p className="studio-form__field-lede studio-update-media__helper">{props.helperText}</p> : null}
      {props.errorText ? (
        <p className="studio-form__error" role="alert">
          {props.errorText}
        </p>
      ) : null}
    </div>
  );
}
