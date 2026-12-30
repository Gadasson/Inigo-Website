'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  emptyContentReviewAccess,
  emptyCreatorImpactAccess,
  emptyCreatorUpdatesAccess,
  emptyDailyDiscoveryAccess,
  emptyDailyQuotesAccess,
  emptyStudioCapabilities,
  EMPTY_STUDIO_CREATOR_IDENTITY,
  fetchStudioBootstrap,
  parseStudioAccess,
  parseStudioCreatorIdentity,
  serverSupportsGratitudeChallengeStep,
  serverSupportsPhotoChallengeStep,
  type ContentReviewStudioAccess,
  type CreatorImpactStudioAccess,
  type CreatorUpdatesStudioAccess,
  type DailyDiscoveryStudioAccess,
  type DailyQuotesStudioAccess,
  type StudioCapabilities,
  type StudioCreatorIdentity,
  type StudioPublishingLimits,
} from '@/lib/api/studioBootstrap';
import { EMPTY_STUDIO_AI_ACCESS, type StudioAiAccess } from '@/lib/api/studioAi';
import {
  EMPTY_GUIDED_SESSION_ON_BEHALF_ACCESS,
  type GuidedSessionOnBehalfAccess,
} from '@/lib/api/studioGuidedSessionOnBehalf';
import { subscribeStudioRequestForbidden } from '@/lib/api/studioForbiddenSignal';
import { useAuth } from '@/contexts/AuthContext';
import {
  createStudioAccessSession,
  planStudioForbiddenRefresh,
  shouldStartFocusRefresh,
  type StudioAccessSession,
} from '@/lib/studio/studioAccessSession';
import {
  createStudioBootstrapLifecycle,
  type StudioBootstrapLifecycle,
} from '@/lib/studio/studioBootstrapLifecycle';

/**
 * Studio access from GET /api/me/bootstrap/.
 *
 * - `idle`      — signed out
 * - `loading`   — first check for this account; the workspace stays hidden
 * - `connected` — `studio_access.enabled === true` (or the legacy creator flag)
 * - `denied`    — signed in, but Studio entry is not granted
 * - `offline`   — the first check could not reach the backend
 * - `error`     — the first check failed authentication or unexpectedly
 *
 * A connected user may still lack a specific capability. That is not `denied`.
 * Background refresh keeps a connected workspace mounted. A failed refresh
 * does not grant access and does not treat a network error as revocation.
 */
export type StudioAccessState =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'connected' }
  | { state: 'denied'; message: string }
  | { state: 'offline'; message: string; timedOut?: boolean }
  | { state: 'error'; message: string };

type StudioAccessContextValue = {
  status: StudioAccessState;
  enabled: boolean;
  capabilities: StudioCapabilities;
  publishingLimits: StudioPublishingLimits;
  dailyDiscovery: DailyDiscoveryStudioAccess;
  dailyQuotes: DailyQuotesStudioAccess;
  contentReview: ContentReviewStudioAccess;
  creatorImpact: CreatorImpactStudioAccess;
  creatorUpdates: CreatorUpdatesStudioAccess;
  ai: StudioAiAccess;
  guidedSessionOnBehalf: GuidedSessionOnBehalfAccess;
  guidedMediaDirectUploadEnabled: boolean;
  gratitudeStepSupported: boolean;
  photoStepSupported: boolean;
  creatorIdentity: StudioCreatorIdentity;
  refresh: () => void;
};

const StudioAccessContext = createContext<StudioAccessContextValue | undefined>(undefined);

const EMPTY_LIMITS: StudioPublishingLimits = {
  creator_publish_cooldown_hours: null,
  creator_max_live_guided_sessions: null,
};

function toPublicStatus(session: StudioAccessSession): StudioAccessState {
  switch (session.phase) {
    case 'idle':
      return { state: 'idle' };
    case 'loading':
      return { state: 'loading' };
    case 'connected':
      return { state: 'connected' };
    case 'denied':
      return { state: 'denied', message: session.message ?? '' };
    case 'offline':
      return { state: 'offline', message: session.message ?? '', timedOut: session.timedOut };
    case 'error':
      return { state: 'error', message: session.message ?? '' };
    default: {
      const unreachable: never = session.phase;
      return unreachable;
    }
  }
}

export function StudioAccessProvider({ children }: { children: ReactNode }) {
  const { user, getIdToken } = useAuth();
  const [session, setSession] = useState<StudioAccessSession>(createStudioAccessSession);
  const lifecycleRef = useRef<StudioBootstrapLifecycle | null>(null);
  const getIdTokenRef = useRef(getIdToken);
  const userIdRef = useRef<string | null>(null);

  useEffect(() => {
    getIdTokenRef.current = getIdToken;
  }, [getIdToken]);

  useEffect(() => {
    const lifecycle = createStudioBootstrapLifecycle({
      onChange: setSession,
      adapter: {
        getIdToken: () => getIdTokenRef.current(),
        fetchBootstrap: async (token, signal) => {
          const bootstrap = await fetchStudioBootstrap(token, signal);
          return {
            access: parseStudioAccess(bootstrap),
            gratitudeStepSupported: serverSupportsGratitudeChallengeStep(bootstrap),
            photoStepSupported: serverSupportsPhotoChallengeStep(bootstrap),
            creatorIdentity: parseStudioCreatorIdentity(bootstrap),
          };
        },
        setTimer: (callback, ms) => window.setTimeout(callback, ms),
        clearTimer: (id) => window.clearTimeout(id as number),
        now: () => Date.now(),
      },
    });
    lifecycleRef.current = lifecycle;
    return () => {
      lifecycle.dispose();
      if (lifecycleRef.current === lifecycle) lifecycleRef.current = null;
    };
  }, []);

  useEffect(() => {
    const lifecycle = lifecycleRef.current;
    if (!lifecycle) return;
    if (!user) {
      userIdRef.current = null;
      lifecycle.setUser(null);
      return;
    }

    userIdRef.current = user.uid;
    lifecycle.setUser(user.uid);
  }, [user]);

  const refresh = useCallback(() => {
    lifecycleRef.current?.refresh();
  }, []);

  useEffect(() => {
    return subscribeStudioRequestForbidden((path) => {
      const lifecycle = lifecycleRef.current;
      if (!lifecycle) return;
      const plan = planStudioForbiddenRefresh({
        path,
        refreshInFlight: lifecycle.inFlight(),
      });
      if (plan.action !== 'start' || plan.replay) return;
      if (userIdRef.current == null) return;
      lifecycle.refreshBackground();
    });
  }, []);

  useEffect(() => {
    function onReturn() {
      const lifecycle = lifecycleRef.current;
      if (!lifecycle) return;
      const visibilityState = document.visibilityState === 'visible' ? 'visible' : 'hidden';
      const snapshot = lifecycle.snapshot();
      if (
        !shouldStartFocusRefresh({
          visibilityState,
          signedIn: userIdRef.current != null,
          refreshInFlight: lifecycle.inFlight(),
          phase: snapshot.phase,
          userId: snapshot.userId,
          lastSuccessfulBootstrapAt: snapshot.lastSuccessfulBootstrapAt,
          now: Date.now(),
        })
      ) {
        return;
      }
      lifecycle.refreshBackground();
    }

    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, []);

  const status = useMemo(
    () => toPublicStatus(session),
    // Phase, denial copy, and timeout are the only public status fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session.phase, session.message, session.timedOut],
  );
  const enabled = session.phase === 'connected' && session.userId === user?.uid && session.access?.enabled === true;
  const capabilities = enabled && session.access ? session.access.capabilities : emptyStudioCapabilities();
  const publishingLimits = session.access?.publishingLimits ?? EMPTY_LIMITS;
  const dailyDiscovery =
    enabled && session.access ? session.access.dailyDiscovery : emptyDailyDiscoveryAccess();
  const dailyQuotes =
    enabled && session.access ? session.access.dailyQuotes : emptyDailyQuotesAccess();
  const contentReview =
    enabled && session.access ? session.access.contentReview : emptyContentReviewAccess();
  const creatorImpact =
    enabled && session.access ? session.access.creatorImpact : emptyCreatorImpactAccess();
  const creatorUpdates =
    enabled && session.access ? session.access.creatorUpdates : emptyCreatorUpdatesAccess();
  const ai = enabled && session.access ? session.access.ai : EMPTY_STUDIO_AI_ACCESS;
  const guidedSessionOnBehalf =
    enabled && session.access
      ? session.access.guidedSessionOnBehalf
      : EMPTY_GUIDED_SESSION_ON_BEHALF_ACCESS;
  const guidedMediaDirectUploadEnabled = enabled && session.access?.guidedMediaDirectUploadEnabled === true;
  const gratitudeStepSupported = enabled && session.gratitudeStepSupported === true;
  const photoStepSupported = enabled && session.photoStepSupported === true;
  const creatorIdentity = enabled
    ? session.creatorIdentity
    : EMPTY_STUDIO_CREATOR_IDENTITY;

  const value = useMemo(
    () => ({
      status,
      enabled,
      capabilities,
      publishingLimits,
      dailyDiscovery,
      dailyQuotes,
      contentReview,
      creatorImpact,
      creatorUpdates,
      ai,
      guidedSessionOnBehalf,
      guidedMediaDirectUploadEnabled,
      gratitudeStepSupported,
      photoStepSupported,
      creatorIdentity,
      refresh,
    }),
    [
      status,
      enabled,
      capabilities,
      publishingLimits,
      dailyDiscovery,
      dailyQuotes,
      contentReview,
      creatorImpact,
      creatorUpdates,
      ai,
      guidedSessionOnBehalf,
      guidedMediaDirectUploadEnabled,
      gratitudeStepSupported,
      photoStepSupported,
      creatorIdentity,
      refresh,
    ],
  );

  return <StudioAccessContext.Provider value={value}>{children}</StudioAccessContext.Provider>;
}

export function useStudioAccess(): StudioAccessContextValue {
  const context = useContext(StudioAccessContext);
  if (context === undefined) {
    throw new Error('useStudioAccess must be used within a StudioAccessProvider');
  }
  return context;
}
