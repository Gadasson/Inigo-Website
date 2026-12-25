'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import {
  EMPTY_STUDIO_AI_ACCESS,
  fetchStudioAiAccess,
  resolveStudioAiAccessRefresh,
  studioAiAccessAllowsDomain,
  studioAiAccessKey,
  studioAiAvailableActions,
  type StudioAiAccess,
  type StudioAiDomain,
} from '@/lib/api/studioAi';

export type StudioAiAccessStatus = 'hidden' | 'checking' | 'granted' | 'unavailable';

export function useStudioAiAccess(domain: StudioAiDomain, domainCanEdit: boolean) {
  const { getIdToken } = useAuth();
  const { ai: bootstrapAi } = useStudioAccess();
  const [access, setAccess] = useState<StudioAiAccess>(EMPTY_STUDIO_AI_ACCESS);
  const [status, setStatus] = useState<StudioAiAccessStatus>('hidden');
  const epoch = useRef(0);
  const inflight = useRef<Promise<boolean> | null>(null);
  const bootstrapAiRef = useRef(bootstrapAi);
  bootstrapAiRef.current = bootstrapAi;
  const bootstrapAllowed = domainCanEdit && studioAiAccessAllowsDomain(bootstrapAi, domain);
  const bootstrapAiKey = studioAiAccessKey(bootstrapAi);

  const refresh = useCallback(async () => {
    if (inflight.current) return inflight.current;
    const current = ++epoch.current;
    const currentBootstrap = bootstrapAiRef.current;
    const run = (async () => {
    if (!domainCanEdit || !studioAiAccessAllowsDomain(currentBootstrap, domain)) {
      setAccess(EMPTY_STUDIO_AI_ACCESS);
      setStatus('hidden');
      return false;
    }
    try {
      const token = await getIdToken();
      if (current !== epoch.current) return false;
      if (!token) {
        setAccess(EMPTY_STUDIO_AI_ACCESS);
        setStatus('unavailable');
        return false;
      }
      const refreshed = resolveStudioAiAccessRefresh(await fetchStudioAiAccess(token), domain);
      if (current !== epoch.current) return false;
      if (refreshed.kind === 'granted') {
        setAccess(refreshed.access);
        setStatus('granted');
        return true;
      }
      setAccess(EMPTY_STUDIO_AI_ACCESS);
      setStatus('unavailable');
      return false;
    } catch {
      if (current !== epoch.current) return false;
      setAccess(EMPTY_STUDIO_AI_ACCESS);
      setStatus('unavailable');
      return false;
    }
    })();
    inflight.current = run;
    try {
      return await run;
    } finally {
      if (inflight.current === run) inflight.current = null;
    }
  }, [domain, domainCanEdit, getIdToken]);

  useEffect(() => {
    const currentBootstrap = bootstrapAiRef.current;
    if (!bootstrapAllowed) {
      epoch.current += 1;
      setAccess(EMPTY_STUDIO_AI_ACCESS);
      setStatus('hidden');
      return;
    }
    // Bootstrap may initialize the UI, but the dedicated access endpoint decides.
    // Equivalent bootstrap objects must not restart this check.
    setAccess(currentBootstrap);
    setStatus('checking');
    void refresh();
    return () => {
      epoch.current += 1;
    };
  }, [bootstrapAiKey, bootstrapAllowed, refresh]);

  useEffect(() => {
    if (!bootstrapAllowed) return;
    const onFocus = () => {
      if (document.visibilityState === 'hidden') return;
      void refresh();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [bootstrapAllowed, refresh]);

  const revoke = useCallback(() => {
    epoch.current += 1;
    setAccess(EMPTY_STUDIO_AI_ACCESS);
    setStatus(bootstrapAllowed ? 'unavailable' : 'hidden');
  }, [bootstrapAllowed]);

  const allowed = status === 'granted' && studioAiAccessAllowsDomain(access, domain);
  return {
    access,
    loaded: status !== 'checking',
    allowed,
    status,
    refresh,
    revoke,
    availableActions: allowed ? studioAiAvailableActions(access, domain) : [],
  };
}
