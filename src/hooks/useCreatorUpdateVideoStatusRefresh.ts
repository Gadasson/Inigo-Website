'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getCreatorUpdate, getCreatorUpdateVideoStatus } from '@/lib/api/studioCreatorUpdates';
import type { CreatorUpdateRecord } from '@/lib/studio/creatorUpdate';
import {
  creatorUpdateVideoStatusDelay,
  shouldCheckCreatorUpdateVideoStatus,
  type CreatorUpdateVideoStatus,
} from '@/lib/studio/creatorUpdateVideo';

type Options = {
  updateId: number | null;
  videoStatus: CreatorUpdateVideoStatus | null | undefined;
  getIdToken: () => Promise<string | null>;
  onRecord: (record: CreatorUpdateRecord) => void;
};

function documentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible';
}

/**
 * Bounded processing checks for one Creator Update video. Runs only while the
 * editor is mounted, the tab is visible, and the video is processing. Backs
 * off between checks and stops after the last delay until `checkNow`.
 */
export function useCreatorUpdateVideoStatusRefresh({
  updateId,
  videoStatus,
  getIdToken,
  onRecord,
}: Options): { exhausted: boolean; checking: boolean; checkNow: () => void } {
  const getIdTokenRef = useRef(getIdToken);
  const onRecordRef = useRef(onRecord);
  getIdTokenRef.current = getIdToken;
  onRecordRef.current = onRecord;

  const [visible, setVisible] = useState(documentVisible);
  const [exhausted, setExhausted] = useState(false);
  const [checking, setChecking] = useState(false);
  const [manualToken, setManualToken] = useState(0);
  const attemptRef = useRef(0);

  useEffect(() => {
    const onVisibility = () => setVisible(documentVisible());
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    attemptRef.current = 0;
    setExhausted(false);
  }, [updateId, videoStatus]);

  const active =
    updateId != null &&
    shouldCheckCreatorUpdateVideoStatus({ videoStatus, visible, mounted: true });

  useEffect(() => {
    if (!active || updateId == null) return;
    let cancelled = false;
    let timer: number | null = null;
    let controller: AbortController | null = null;

    const runCheck = async () => {
      controller = new AbortController();
      setChecking(true);
      try {
        const token = await getIdTokenRef.current();
        const snapshot = await getCreatorUpdateVideoStatus(token, updateId, controller.signal);
        if (cancelled) return;
        if (snapshot.video?.status === 'processing') {
          schedule();
          return;
        }
        // Processing ended: the full record also refreshes permitted actions such as submit.
        const next = await getCreatorUpdate(token, updateId, controller.signal);
        if (cancelled) return;
        onRecordRef.current(next);
        return;
      } catch {
        if (cancelled) return;
      } finally {
        if (!cancelled) setChecking(false);
      }
      if (!cancelled) schedule();
    };

    const schedule = () => {
      const delay = creatorUpdateVideoStatusDelay(attemptRef.current);
      if (delay == null) {
        setExhausted(true);
        return;
      }
      attemptRef.current += 1;
      timer = window.setTimeout(() => void runCheck(), delay);
    };

    if (manualToken > 0 && attemptRef.current === 0) {
      void runCheck();
    } else {
      schedule();
    }

    return () => {
      cancelled = true;
      if (timer != null) window.clearTimeout(timer);
      controller?.abort();
      setChecking(false);
    };
  }, [active, manualToken, updateId]);

  const checkNow = useCallback(() => {
    attemptRef.current = 0;
    setExhausted(false);
    setManualToken((value) => value + 1);
  }, []);

  return { exhausted, checking, checkNow };
}
