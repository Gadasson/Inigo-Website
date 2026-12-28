'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CreatorUpdateVideo } from '@/lib/studio/creatorUpdateVideo';

type PreviewRecord = { id: number; updatedAt: string; video: CreatorUpdateVideo | null };
const EARLY_MS = 60_000;

/** Only merge signed media URLs when both the record version and media are unchanged. */
export function mergeRefreshedPreview<T extends PreviewRecord>(current: T, original: T, fresh: T): T | null {
  if (current.id !== original.id || fresh.id !== original.id ||
      current.updatedAt !== original.updatedAt || fresh.updatedAt !== original.updatedAt ||
      current.video !== original.video || !current.video || !fresh.video ||
      fresh.video.status !== 'ready') return null;
  return { ...current, video: { ...current.video, playbackUrl: fresh.video.playbackUrl,
    posterUrl: fresh.video.posterUrl, thumbnailUrl: fresh.video.thumbnailUrl,
    previewExpiresAt: fresh.video.previewExpiresAt } };
}

export function previewRefreshDelay(expiresAt: string | null | undefined, now = Date.now()): number | null {
  if (!expiresAt) return null;
  const expires = Date.parse(expiresAt);
  return Number.isFinite(expires) ? Math.max(0, expires - now - EARLY_MS) : null;
}

export function useCreatorUpdatePreviewRefresh<T extends PreviewRecord>(options: {
  record: T | null;
  enabled: boolean;
  fetchDetail: (id: number, signal: AbortSignal) => Promise<T>;
  setRecord: React.Dispatch<React.SetStateAction<T | null>>;
}) {
  const latest = useRef(options);
  latest.current = options;
  const inFlight = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const [failure, setFailure] = useState<'failed' | 'conflict' | null>(null);
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || !document.hidden);
  const id = options.record?.id;
  const video = options.enabled ? options.record?.video : null;
  const expiry = video?.previewExpiresAt;

  useEffect(() => {
    const onVisibility = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  useEffect(() => {
    generation.current += 1;
    inFlight.current?.abort();
    inFlight.current = null;
    setBusy(false);
    setFailure(null);
    return () => { generation.current += 1; inFlight.current?.abort(); inFlight.current = null; };
  }, [id, video]);

  const refresh = useCallback(async () => {
    const original = latest.current.record;
    if (!latest.current.enabled || !original?.video || inFlight.current) return;
    const controller = new AbortController();
    const gen = generation.current;
    inFlight.current = controller;
    setBusy(true);
    try {
      const fresh = await latest.current.fetchDetail(original.id, controller.signal);
      if (controller.signal.aborted || gen !== generation.current) return;
      const current = latest.current.record;
      if (!current || !mergeRefreshedPreview(current, original, fresh)) {
        setFailure('conflict');
        return;
      }
      if (!fresh.video?.playbackUrl || previewRefreshDelay(fresh.video.previewExpiresAt) === 0) {
        setFailure('failed');
        return;
      }
      latest.current.setRecord(value => value ? mergeRefreshedPreview(value, original, fresh) ?? value : value);
      setFailure(null);
    } catch {
      if (!controller.signal.aborted && gen === generation.current) setFailure('failed');
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
      if (gen === generation.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!visible || !video || failure || busy) return;
    const delay = previewRefreshDelay(expiry);
    if (delay == null) return;
    const timer = window.setTimeout(() => void refresh(), delay);
    return () => window.clearTimeout(timer);
  }, [visible, video, expiry, failure, busy, refresh]);
  return { failure, busy, refresh };
}
