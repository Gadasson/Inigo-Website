'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { useStudioLocale } from '@/contexts/StudioIntlContext';
import {
  AUTO_CREATOR_UPDATE_VIDEO_COVER,
  clampCreatorUpdateVideoCoverFrame,
  creatorUpdateVideoSelectionLength,
  defaultCreatorUpdateVideoSelection,
  formatCreatorUpdateVideoLimitDuration,
  formatCreatorUpdateVideoTime,
  initialCreatorUpdateVideoCoverFrame,
  moveCreatorUpdateVideoSelection,
  normalizeCreatorUpdateVideoSelection,
  reconcileCreatorUpdateVideoCover,
  setCreatorUpdateVideoSelectionEnd,
  setCreatorUpdateVideoSelectionStart,
  type CreatorUpdateVideoBounds,
  type CreatorUpdateVideoCover,
  type CreatorUpdateVideoSelection,
  type CreatorUpdateVideoSourceMeta,
} from '@/lib/studio/creatorUpdateVideo';
import {
  captureCreatorUpdateVideoFrame,
  drawCreatorUpdateVideoFilmstrip,
} from '@/lib/studio/creatorUpdateVideoClient';
import type { CreatorUpdateVideoDialogResult } from '@/hooks/useCreatorUpdateVideoAuthoring';

type Props = {
  objectUrl: string;
  meta: CreatorUpdateVideoSourceMeta;
  maxDurationSeconds: number;
  initialSelection: CreatorUpdateVideoSelection | null;
  initialCover: CreatorUpdateVideoCover;
  onCancel: () => void;
  onConfirm: (result: CreatorUpdateVideoDialogResult) => void;
};

type DragKind = 'start' | 'end' | 'window';
type Drag = {
  kind: DragKind;
  pointerId: number;
  originX: number;
  origin: CreatorUpdateVideoSelection;
};

const FILMSTRIP_FRAMES = 8;
const FINE_STEP_MS = 100;
const COARSE_STEP_MS = 1000;
const PAGE_STEP_MS = 5000;

function percent(ms: number, durationMs: number): string {
  if (durationMs <= 0) return '0%';
  return `${Math.min(100, Math.max(0, (ms / durationMs) * 100))}%`;
}

function keyDelta(event: ReactKeyboardEvent): number | 'min' | 'max' | null {
  const step = event.shiftKey ? COARSE_STEP_MS : FINE_STEP_MS;
  switch (event.key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return step;
    case 'ArrowLeft':
    case 'ArrowDown':
      return -step;
    case 'PageUp':
      return PAGE_STEP_MS;
    case 'PageDown':
      return -PAGE_STEP_MS;
    case 'Home':
      return 'min';
    case 'End':
      return 'max';
    default:
      return null;
  }
}

export default function CreatorUpdateVideoTrimDialog(props: Props) {
  const { meta } = props;
  if (meta.durationMs == null) return <CompatibilityDialog {...props} />;
  return <TrimDialog {...props} durationMs={meta.durationMs} />;
}

function useDialogChrome(onEscape: () => void, busy: boolean) {
  const { locale } = useStudioLocale();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onEscape();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [busy, onEscape]);
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  return { locale, dir: locale === 'he' ? ('rtl' as const) : ('ltr' as const) };
}

function CompatibilityDialog({ maxDurationSeconds, onCancel, onConfirm }: Props) {
  const t = useTranslations('updates');
  const titleId = useId();
  const { locale, dir } = useDialogChrome(onCancel, false);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="studio-confirm-dialog__backdrop" dir={dir} lang={locale} onClick={onCancel}>
      <div
        className="studio-confirm-dialog studio-video-compat"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id={titleId} className="studio-confirm-dialog__title">
          {t('videoCompatHeading')}
        </h3>
        <p className="studio-confirm-dialog__text">
          {t('videoCompatBody', { duration: formatCreatorUpdateVideoLimitDuration(maxDurationSeconds, locale) })}
        </p>
        <DialogActions
          dir={dir}
          cancelLabel={t('cancel')}
          confirmLabel={t('videoCompatUpload')}
          onCancel={onCancel}
          onConfirm={() =>
            onConfirm({ selection: null, cover: AUTO_CREATOR_UPDATE_VIDEO_COVER, thumbnailUrl: null })
          }
        />
      </div>
    </div>,
    document.body,
  );
}

function TrimDialog({
  objectUrl,
  meta,
  durationMs,
  maxDurationSeconds,
  initialSelection,
  initialCover,
  onCancel,
  onConfirm,
}: Props & { durationMs: number }) {
  const t = useTranslations('updates');
  const titleId = useId();
  const descriptionId = useId();
  const coverHeadingId = useId();
  const [confirming, setConfirming] = useState(false);
  const { locale, dir } = useDialogChrome(onCancel, confirming);

  const maxDurationMs = maxDurationSeconds * 1000;
  const bounds = useMemo<CreatorUpdateVideoBounds>(
    () => ({ durationMs, maxDurationMs }),
    [durationMs, maxDurationMs],
  );
  const initial = useMemo(
    () =>
      initialSelection
        ? normalizeCreatorUpdateVideoSelection(initialSelection, bounds)
        : defaultCreatorUpdateVideoSelection(bounds),
    [bounds, initialSelection],
  );
  const [selection, setSelectionState] = useState<CreatorUpdateVideoSelection>(initial);
  const [cover, setCover] = useState<CreatorUpdateVideoCover>(
    () => reconcileCreatorUpdateVideoCover(initialCover, initial).cover,
  );
  const [coverReset, setCoverReset] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(initial.startMs);
  const [filmstripReady, setFilmstripReady] = useState(false);
  const [coverPreviewReady, setCoverPreviewReady] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const filmstripRef = useRef<HTMLCanvasElement | null>(null);
  const coverCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const selectionRef = useRef(selection);
  const seekFrameRef = useRef<number | null>(null);
  const pendingSeekRef = useRef<number | null>(null);
  const playFrameRef = useRef<number | null>(null);
  const coverDrawRef = useRef<number | null>(null);
  selectionRef.current = selection;

  const playable = meta.playable;
  const aspect =
    meta.width && meta.height ? `${meta.width} / ${meta.height}` : undefined;

  const setSelection = useCallback((next: CreatorUpdateVideoSelection) => {
    selectionRef.current = next;
    setSelectionState(next);
    setCover((current) => {
      const reconciled = reconcileCreatorUpdateVideoCover(current, next);
      if (reconciled.reset) setCoverReset(true);
      return reconciled.cover;
    });
  }, []);

  const movePlayhead = useCallback(
    (ms: number) => {
      const node = playheadRef.current;
      if (node) node.style.insetInlineStart = percent(ms, durationMs);
    },
    [durationMs],
  );

  /** Coalesces scrubbing seeks to one per animation frame. */
  const seekPreview = useCallback(
    (ms: number) => {
      movePlayhead(ms);
      pendingSeekRef.current = ms;
      if (seekFrameRef.current != null) return;
      seekFrameRef.current = window.requestAnimationFrame(() => {
        seekFrameRef.current = null;
        const video = videoRef.current;
        const target = pendingSeekRef.current;
        pendingSeekRef.current = null;
        if (!video || target == null) return;
        video.currentTime = target / 1000;
        setCurrentMs(target);
      });
    },
    [movePlayhead],
  );

  const stopPlayLoop = useCallback(() => {
    if (playFrameRef.current != null) window.cancelAnimationFrame(playFrameRef.current);
    playFrameRef.current = null;
  }, []);

  const pause = useCallback(() => {
    videoRef.current?.pause();
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    return () => {
      stopPlayLoop();
      if (seekFrameRef.current != null) window.cancelAnimationFrame(seekFrameRef.current);
      if (video) {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [stopPlayLoop]);

  // A bounded filmstrip from a transient element; aborted on close.
  useEffect(() => {
    const canvas = filmstripRef.current;
    if (!playable || !canvas) return;
    const controller = new AbortController();
    setFilmstripReady(false);
    void drawCreatorUpdateVideoFilmstrip({
      objectUrl,
      canvas,
      durationMs,
      frames: FILMSTRIP_FRAMES,
      signal: controller.signal,
    }).then(() => {
      if (!controller.signal.aborted) setFilmstripReady(true);
    });
    return () => controller.abort();
  }, [durationMs, objectUrl, playable]);

  const onPlay = () => {
    setPlaying(true);
    const tick = () => {
      const video = videoRef.current;
      if (!video) return;
      const ms = video.currentTime * 1000;
      movePlayhead(ms);
      if (ms >= selectionRef.current.endMs) {
        video.pause();
        video.currentTime = selectionRef.current.endMs / 1000;
        setCurrentMs(selectionRef.current.endMs);
        return;
      }
      playFrameRef.current = window.requestAnimationFrame(tick);
    };
    stopPlayLoop();
    playFrameRef.current = window.requestAnimationFrame(tick);
  };

  const onPause = () => {
    setPlaying(false);
    stopPlayLoop();
    const video = videoRef.current;
    if (video) setCurrentMs(Math.round(video.currentTime * 1000));
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video || !playable) return;
    if (!video.paused) {
      video.pause();
      return;
    }
    const { startMs, endMs } = selectionRef.current;
    const at = video.currentTime * 1000;
    if (at < startMs || at >= endMs - 50) video.currentTime = startMs / 1000;
    void video.play().catch(() => setPlaying(false));
  };

  const msFromClientX = (clientX: number): number => {
    const track = trackRef.current;
    if (!track) return 0;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return ((clientX - rect.left) / rect.width) * durationMs;
  };

  const beginDrag = (kind: DragKind) => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus({ preventScroll: true });
    pause();
    dragRef.current = {
      kind,
      pointerId: event.pointerId,
      originX: event.clientX,
      origin: selectionRef.current,
    };
  };

  const onDragMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    let next: CreatorUpdateVideoSelection;
    if (drag.kind === 'start') {
      next = setCreatorUpdateVideoSelectionStart(selectionRef.current, msFromClientX(event.clientX), bounds);
      seekPreview(next.startMs);
    } else if (drag.kind === 'end') {
      next = setCreatorUpdateVideoSelectionEnd(selectionRef.current, msFromClientX(event.clientX), bounds);
      seekPreview(next.endMs);
    } else {
      const track = trackRef.current;
      const width = track?.getBoundingClientRect().width ?? 0;
      const deltaMs = width > 0 ? ((event.clientX - drag.originX) / width) * durationMs : 0;
      next = moveCreatorUpdateVideoSelection(drag.origin, drag.origin.startMs + deltaMs, bounds);
      seekPreview(next.startMs);
    }
    setSelection(next);
  };

  const endDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const nudge = (kind: DragKind, delta: number | 'min' | 'max') => {
    pause();
    const current = selectionRef.current;
    let next: CreatorUpdateVideoSelection;
    if (kind === 'start') {
      const target = delta === 'min' ? 0 : delta === 'max' ? current.endMs : current.startMs + delta;
      next = setCreatorUpdateVideoSelectionStart(current, target, bounds);
      seekPreview(next.startMs);
    } else if (kind === 'end') {
      const target = delta === 'min' ? current.startMs : delta === 'max' ? durationMs : current.endMs + delta;
      next = setCreatorUpdateVideoSelectionEnd(current, target, bounds);
      seekPreview(next.endMs);
    } else {
      const target = delta === 'min' ? 0 : delta === 'max' ? durationMs : current.startMs + delta;
      next = moveCreatorUpdateVideoSelection(current, target, bounds);
      seekPreview(next.startMs);
    }
    setSelection(next);
  };

  const onHandleKey = (kind: DragKind) => (event: ReactKeyboardEvent<HTMLElement>) => {
    const delta = keyDelta(event);
    if (delta == null) return;
    event.preventDefault();
    nudge(kind, delta);
  };

  const reset = () => {
    pause();
    const next = defaultCreatorUpdateVideoSelection(bounds);
    setSelection(next);
    seekPreview(next.startMs);
  };

  const drawCoverPreview = useCallback(() => {
    const video = videoRef.current;
    const canvas = coverCanvasRef.current;
    if (!video || !canvas || !video.videoWidth || !video.videoHeight) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const height = canvas.height;
    const width = Math.max(1, Math.round((video.videoWidth / video.videoHeight) * height));
    if (canvas.width !== width) canvas.width = width;
    try {
      context.drawImage(video, 0, 0, width, height);
      setCoverPreviewReady(true);
    } catch {
      setCoverPreviewReady(false);
    }
  }, []);

  const onSeeked = () => {
    const target = coverDrawRef.current;
    const video = videoRef.current;
    if (target == null || !video) return;
    if (Math.abs(video.currentTime * 1000 - target) < 120) {
      coverDrawRef.current = null;
      drawCoverPreview();
    }
  };

  const showCoverFrame = useCallback(
    (frameMs: number) => {
      if (!playable) return;
      pause();
      coverDrawRef.current = frameMs;
      seekPreview(frameMs);
    },
    [pause, playable, seekPreview],
  );

  const chooseCoverMode = (mode: 'auto' | 'frame') => {
    setCoverReset(false);
    if (mode === 'auto') {
      setCover(AUTO_CREATOR_UPDATE_VIDEO_COVER);
      return;
    }
    const frameMs =
      cover.mode === 'frame'
        ? clampCreatorUpdateVideoCoverFrame(cover.frameMs, selection)
        : initialCreatorUpdateVideoCoverFrame(selection);
    setCover({ mode: 'frame', frameMs });
    showCoverFrame(frameMs);
  };

  const coverFrameMs = cover.mode === 'frame' ? cover.frameMs : null;
  useEffect(() => {
    if (coverFrameMs == null) setCoverPreviewReady(false);
  }, [coverFrameMs]);

  const confirm = async () => {
    if (confirming) return;
    setConfirming(true);
    pause();
    const video = videoRef.current;
    const frameMs = cover.mode === 'frame' ? cover.frameMs : initialCreatorUpdateVideoCoverFrame(selection);
    const thumbnailUrl = playable && video ? await captureCreatorUpdateVideoFrame(video, frameMs) : null;
    onConfirm({ selection, cover, thumbnailUrl });
  };

  const lengthMs = creatorUpdateVideoSelectionLength(selection);
  const startText = formatCreatorUpdateVideoTime(selection.startMs, { tenths: true });
  const endText = formatCreatorUpdateVideoTime(selection.endMs, { tenths: true });
  const durationLimit = formatCreatorUpdateVideoLimitDuration(maxDurationSeconds, locale);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="studio-confirm-dialog__backdrop studio-video-trim__backdrop"
      dir={dir}
      lang={locale}
    >
      <div
        className="studio-video-trim"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        <header className="studio-video-trim__header">
          <h3 id={titleId} className="studio-confirm-dialog__title">
            {t('videoTrimHeading')}
          </h3>
          <p id={descriptionId} className="studio-confirm-dialog__text">
            {t('videoTrimDescriptionLimit', { duration: durationLimit })}
            <br />
            {t('videoTrimDescriptionChoose')}
          </p>
        </header>

        <div className="studio-video-trim__scroll">
          <div className="studio-video-trim__stage" style={aspect ? { aspectRatio: aspect } : undefined}>
            <video
              ref={videoRef}
              className="studio-video-trim__video"
              src={objectUrl}
              preload="metadata"
              playsInline
              onPlay={onPlay}
              onPause={onPause}
              onSeeked={onSeeked}
              onLoadedMetadata={() => {
                if (cover.mode === 'frame') {
                  showCoverFrame(cover.frameMs);
                  return;
                }
                const video = videoRef.current;
                if (video) video.currentTime = selectionRef.current.startMs / 1000;
              }}
              onClick={togglePlay}
            />
            {!playable ? (
              <p className="studio-video-trim__unplayable" role="note">
                {t('videoPreviewUnavailable')}
              </p>
            ) : null}
          </div>

          <div className="studio-video-trim__transport">
            <button
              type="button"
              className="studio-video-trim__play"
              onClick={togglePlay}
              disabled={!playable}
              aria-label={playing ? t('videoPauseSegment') : t('videoPlaySegment')}
            >
              <span aria-hidden>{playing ? '❚❚' : '▶'}</span>
            </button>
            <span className="studio-video-trim__clock" dir="ltr">
              {formatCreatorUpdateVideoTime(currentMs, { tenths: true })}
            </span>
            <span
              className={`studio-video-trim__length${
                lengthMs >= maxDurationMs ? ' studio-video-trim__length--max' : ''
              }`}
              aria-live="polite"
            >
              {t('videoSelectedOf', {
                selected: formatCreatorUpdateVideoTime(lengthMs),
                max: formatCreatorUpdateVideoTime(maxDurationMs),
              })}
            </span>
            <button type="button" className="studio-update-editor__chip studio-video-trim__reset" onClick={reset}>
              {t('videoReset')}
            </button>
          </div>

          <div
            className="studio-video-trim__timeline"
            dir="ltr"
            ref={trackRef}
            role="group"
            aria-label={t('videoTimelineLabel')}
          >
            <canvas
              ref={filmstripRef}
              className={`studio-video-trim__filmstrip${
                filmstripReady ? ' studio-video-trim__filmstrip--ready' : ''
              }`}
              width={FILMSTRIP_FRAMES * 96}
              height={112}
              aria-hidden
            />
            <div
              className="studio-video-trim__dim"
              style={{ left: 0, width: percent(selection.startMs, durationMs) }}
              aria-hidden
            />
            <div
              className="studio-video-trim__dim"
              style={{ left: percent(selection.endMs, durationMs), right: 0 }}
              aria-hidden
            />
            <div
              className="studio-video-trim__window"
              style={{
                left: percent(selection.startMs, durationMs),
                width: percent(lengthMs, durationMs),
              }}
              role="slider"
              tabIndex={0}
              aria-label={t('videoWindowHandle')}
              aria-valuemin={0}
              aria-valuemax={Math.max(0, durationMs - lengthMs)}
              aria-valuenow={selection.startMs}
              aria-valuetext={`${startText} – ${endText}`}
              onPointerDown={beginDrag('window')}
              onPointerMove={onDragMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={onHandleKey('window')}
            />
            <div
              className="studio-video-trim__handle studio-video-trim__handle--start"
              style={{ left: percent(selection.startMs, durationMs) }}
              role="slider"
              tabIndex={0}
              aria-label={t('videoStartHandle')}
              aria-valuemin={0}
              aria-valuemax={selection.endMs}
              aria-valuenow={selection.startMs}
              aria-valuetext={startText}
              onPointerDown={beginDrag('start')}
              onPointerMove={onDragMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={onHandleKey('start')}
            >
              <span aria-hidden />
            </div>
            <div
              className="studio-video-trim__handle studio-video-trim__handle--end"
              style={{ left: percent(selection.endMs, durationMs) }}
              role="slider"
              tabIndex={0}
              aria-label={t('videoEndHandle')}
              aria-valuemin={selection.startMs}
              aria-valuemax={durationMs}
              aria-valuenow={selection.endMs}
              aria-valuetext={endText}
              onPointerDown={beginDrag('end')}
              onPointerMove={onDragMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={onHandleKey('end')}
            >
              <span aria-hidden />
            </div>
            <div
              ref={playheadRef}
              className="studio-video-trim__playhead"
              style={{ insetInlineStart: percent(currentMs, durationMs) }}
              aria-hidden
            />
          </div>

          <div className="studio-video-trim__times" dir="ltr">
            <TimeStepper
              label={t('videoStartLabel')}
              value={startText}
              earlierLabel={t('videoStepEarlier', { label: t('videoStartHandle') })}
              laterLabel={t('videoStepLater', { label: t('videoStartHandle') })}
              onEarlier={() => nudge('start', -COARSE_STEP_MS)}
              onLater={() => nudge('start', COARSE_STEP_MS)}
            />
            <span className="studio-video-trim__total">
              {formatCreatorUpdateVideoTime(durationMs)}
            </span>
            <TimeStepper
              label={t('videoEndLabel')}
              value={endText}
              earlierLabel={t('videoStepEarlier', { label: t('videoEndHandle') })}
              laterLabel={t('videoStepLater', { label: t('videoEndHandle') })}
              onEarlier={() => nudge('end', -COARSE_STEP_MS)}
              onLater={() => nudge('end', COARSE_STEP_MS)}
            />
          </div>

          <section className="studio-video-trim__cover" aria-labelledby={coverHeadingId}>
            <h4 id={coverHeadingId}>{t('videoCoverHeading')}</h4>
            <div className="studio-video-trim__cover-options" role="radiogroup" aria-labelledby={coverHeadingId}>
              <button
                type="button"
                role="radio"
                aria-checked={cover.mode === 'auto'}
                className={`studio-update-kind__btn${cover.mode === 'auto' ? ' studio-update-kind__btn--active' : ''}`}
                onClick={() => chooseCoverMode('auto')}
              >
                {cover.mode === 'auto' ? '✓ ' : ''}
                {t('videoCoverAuto')}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={cover.mode === 'frame'}
                className={`studio-update-kind__btn${cover.mode === 'frame' ? ' studio-update-kind__btn--active' : ''}`}
                onClick={() => chooseCoverMode('frame')}
              >
                {cover.mode === 'frame' ? '✓ ' : ''}
                {t('videoCoverFrame')}
              </button>
            </div>
            {coverReset && cover.mode === 'auto' ? (
              <p className="studio-form__field-lede" role="status">
                {t('videoCoverReset')}
              </p>
            ) : null}
            {cover.mode === 'auto' ? (
              <p className="studio-form__field-lede">{t('videoCoverAutoHelp')}</p>
            ) : (
              <div className="studio-video-trim__cover-picker">
                <div className="studio-video-trim__cover-preview" aria-hidden>
                  <canvas
                    ref={coverCanvasRef}
                    height={144}
                    width={256}
                    className={coverPreviewReady ? 'studio-video-trim__cover-canvas--ready' : undefined}
                  />
                  {!playable ? <span>{t('videoCoverPreviewLater')}</span> : null}
                </div>
                <label className="studio-form__field studio-video-trim__cover-range">
                  <span>
                    {t('videoCoverFrameLabel')}{' '}
                    <span dir="ltr">{formatCreatorUpdateVideoTime(cover.frameMs, { tenths: true })}</span>
                  </span>
                  <input
                    type="range"
                    dir="ltr"
                    min={selection.startMs}
                    max={Math.max(selection.startMs, selection.endMs - 1)}
                    step={FINE_STEP_MS}
                    value={cover.frameMs}
                    aria-valuetext={formatCreatorUpdateVideoTime(cover.frameMs, { tenths: true })}
                    onChange={(event) => {
                      const frameMs = clampCreatorUpdateVideoCoverFrame(Number(event.target.value), selection);
                      setCover({ mode: 'frame', frameMs });
                      showCoverFrame(frameMs);
                    }}
                  />
                </label>
              </div>
            )}
          </section>
        </div>

        <DialogActions
          dir={dir}
          busy={confirming}
          cancelLabel={t('cancel')}
          confirmLabel={t('videoConfirm')}
          onCancel={onCancel}
          onConfirm={() => void confirm()}
        />
      </div>
    </div>,
    document.body,
  );
}

/** Same button order as StudioConfirmDialog: primary first in RTL. */
function DialogActions({
  dir,
  busy,
  cancelLabel,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  dir: 'rtl' | 'ltr';
  busy?: boolean;
  cancelLabel: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const cancel = (
    <button
      key="cancel"
      type="button"
      className="studio-confirm-dialog__btn studio-confirm-dialog__btn--secondary"
      disabled={busy}
      onClick={onCancel}
    >
      {cancelLabel}
    </button>
  );
  const confirm = (
    <button
      key="confirm"
      type="button"
      className="studio-form__submit studio-confirm-dialog__btn"
      disabled={busy}
      onClick={onConfirm}
    >
      {confirmLabel}
    </button>
  );
  return (
    <footer className="studio-confirm-dialog__actions studio-video-trim__footer">
      {dir === 'rtl' ? [confirm, cancel] : [cancel, confirm]}
    </footer>
  );
}

function TimeStepper({
  label,
  value,
  earlierLabel,
  laterLabel,
  onEarlier,
  onLater,
}: {
  label: string;
  value: string;
  earlierLabel: string;
  laterLabel: string;
  onEarlier: () => void;
  onLater: () => void;
}) {
  return (
    <div className="studio-video-trim__stepper">
      <span className="studio-video-trim__stepper-label">{label}</span>
      <div className="studio-video-trim__stepper-controls">
        <button type="button" onClick={onEarlier} aria-label={earlierLabel} title={earlierLabel}>
          −
        </button>
        <span className="studio-video-trim__stepper-value">{value}</span>
        <button type="button" onClick={onLater} aria-label={laterLabel} title={laterLabel}>
          +
        </button>
      </div>
    </div>
  );
}
