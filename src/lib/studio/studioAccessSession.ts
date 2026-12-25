import {
  EMPTY_STUDIO_CREATOR_IDENTITY,
  STUDIO_BOOTSTRAP_PATH,
  parsedStudioAccessEqual,
  studioCreatorIdentitiesEqual,
  type ParsedStudioAccess,
  type StudioCreatorIdentity,
} from '@/lib/api/studioBootstrap';
import { StudioApiError } from '@/lib/api/studioApiClient';

export type StudioCheckPhase = 'idle' | 'loading' | 'connected' | 'denied' | 'offline' | 'error';

export type StudioAccessSession = {
  userId: string | null;
  generation: number;
  phase: StudioCheckPhase;
  access: ParsedStudioAccess | null;
  /** True only after a connected bootstrap lists `gratitude` in supported step kinds. */
  gratitudeStepSupported: boolean;
  /** True only after a connected bootstrap lists `photo` in supported step kinds. */
  photoStepSupported: boolean;
  /** Public name and photo from the same bootstrap response. Empty when signed out. */
  creatorIdentity: StudioCreatorIdentity;
  message: string | null;
  timedOut: boolean;
  refreshInFlight: boolean;
  /**
   * In-memory timestamp of the last successful bootstrap for `userId`.
   * Never persisted. Cleared on sign-out, account switch, and failed checks
   * that leave the previous grant.
   */
  lastSuccessfulBootstrapAt: number | null;
};

export type StudioAccessFailureKind = 'network' | 'auth' | 'forbidden' | 'error';

export const STUDIO_ACCESS_DENIED_MESSAGE = 'This account is not an approved Studio creator.';
export const STUDIO_BOOTSTRAP_TIMEOUT_MS = 12_000;
export const STUDIO_BOOTSTRAP_FRESHNESS_MS = 5 * 60 * 1000;

export class StudioBootstrapTimeoutError extends Error {
  constructor() {
    super('Studio access check timed out.');
    this.name = 'StudioBootstrapTimeoutError';
  }
}

export function createStudioAccessSession(): StudioAccessSession {
  return {
    userId: null,
    generation: 0,
    phase: 'idle',
    access: null,
    gratitudeStepSupported: false,
    photoStepSupported: false,
    creatorIdentity: { ...EMPTY_STUDIO_CREATOR_IDENTITY },
    message: null,
    timedOut: false,
    refreshInFlight: false,
    lastSuccessfulBootstrapAt: null,
  };
}

export function signOutStudioAccess(state: StudioAccessSession, generation: number): StudioAccessSession {
  return {
    userId: null,
    generation,
    phase: 'idle',
    access: null,
    gratitudeStepSupported: false,
    photoStepSupported: false,
    creatorIdentity: { ...EMPTY_STUDIO_CREATOR_IDENTITY },
    message: null,
    timedOut: false,
    refreshInFlight: false,
    lastSuccessfulBootstrapAt: null,
  };
}

export function beginStudioAccessRefresh(
  state: StudioAccessSession,
  input: { userId: string; generation: number; mode: 'initial' | 'background' },
): StudioAccessSession {
  const accountSwitch = state.userId !== null && state.userId !== input.userId;
  const clearForLoad = input.mode === 'initial' || state.phase === 'idle' || accountSwitch;
  return {
    userId: input.userId,
    generation: input.generation,
    phase: clearForLoad ? 'loading' : state.phase,
    access: clearForLoad ? null : state.access,
    gratitudeStepSupported: clearForLoad ? false : state.gratitudeStepSupported,
    photoStepSupported: clearForLoad ? false : state.photoStepSupported,
    creatorIdentity: clearForLoad
      ? { ...EMPTY_STUDIO_CREATOR_IDENTITY }
      : state.creatorIdentity,
    message: clearForLoad ? null : state.message,
    timedOut: clearForLoad ? false : state.timedOut,
    refreshInFlight: true,
    lastSuccessfulBootstrapAt: clearForLoad ? null : state.lastSuccessfulBootstrapAt,
  };
}

export function isCurrentStudioAccessResult(
  state: StudioAccessSession,
  result: { userId: string; generation: number },
): boolean {
  return state.userId === result.userId && state.generation === result.generation;
}

export function applyStudioAccessSuccess(
  state: StudioAccessSession,
  result: {
    userId: string;
    generation: number;
    access: ParsedStudioAccess;
    gratitudeStepSupported?: boolean;
    photoStepSupported?: boolean;
    creatorIdentity?: StudioCreatorIdentity;
    now?: number;
  },
): StudioAccessSession {
  if (!isCurrentStudioAccessResult(state, result)) return state;
  const lastSuccessfulBootstrapAt = result.now ?? Date.now();
  const creatorIdentity = result.creatorIdentity
    ? studioCreatorIdentitiesEqual(state.creatorIdentity, result.creatorIdentity)
      ? state.creatorIdentity
      : result.creatorIdentity
    : state.creatorIdentity;
  if (!result.access.enabled) {
    return {
      ...state,
      phase: 'denied',
      access: null,
      gratitudeStepSupported: false,
      photoStepSupported: false,
      creatorIdentity: { ...EMPTY_STUDIO_CREATOR_IDENTITY },
      message: STUDIO_ACCESS_DENIED_MESSAGE,
      timedOut: false,
      refreshInFlight: false,
      lastSuccessfulBootstrapAt,
    };
  }
  const access =
    state.access && parsedStudioAccessEqual(state.access, result.access)
      ? state.access
      : result.access;
  return {
    ...state,
    phase: 'connected',
    access,
    gratitudeStepSupported: result.gratitudeStepSupported === true,
    photoStepSupported: result.photoStepSupported === true,
    creatorIdentity,
    message: null,
    timedOut: false,
    refreshInFlight: false,
    lastSuccessfulBootstrapAt,
  };
}

export function applyStudioAccessFailure(
  state: StudioAccessSession,
  result: {
    userId: string;
    generation: number;
    mode: 'initial' | 'background';
      failure: StudioAccessFailureKind;
      message: string;
      timedOut?: boolean;
    },
): StudioAccessSession {
  if (!isCurrentStudioAccessResult(state, result)) return state;

  const keepCurrent =
    result.mode === 'background' &&
    (result.failure === 'network' || result.failure === 'error') &&
    (state.phase === 'connected' ||
      state.phase === 'denied' ||
      state.phase === 'offline' ||
      state.phase === 'error');

  if (keepCurrent) {
    return { ...state, refreshInFlight: false };
  }

  if (result.failure === 'forbidden') {
    return {
      ...state,
      phase: 'denied',
      access: null,
      gratitudeStepSupported: false,
      photoStepSupported: false,
      creatorIdentity: { ...EMPTY_STUDIO_CREATOR_IDENTITY },
      message: result.message || STUDIO_ACCESS_DENIED_MESSAGE,
      timedOut: false,
      refreshInFlight: false,
      lastSuccessfulBootstrapAt: null,
    };
  }

  if (result.failure === 'network') {
    return {
      ...state,
      phase: 'offline',
      access: null,
      gratitudeStepSupported: false,
      photoStepSupported: false,
      creatorIdentity: { ...EMPTY_STUDIO_CREATOR_IDENTITY },
      message: result.message,
      timedOut: result.timedOut === true,
      refreshInFlight: false,
      lastSuccessfulBootstrapAt: null,
    };
  }

  return {
    ...state,
    phase: 'error',
    access: null,
    gratitudeStepSupported: false,
    photoStepSupported: false,
    creatorIdentity: { ...EMPTY_STUDIO_CREATOR_IDENTITY },
    message: result.message,
    timedOut: false,
    refreshInFlight: false,
    lastSuccessfulBootstrapAt: null,
  };
}

export type StudioForbiddenPlan = {
  action: 'start' | 'coalesce' | 'ignore';
  replay: false;
};

/** A 403 never replays the original request. Bootstrap 403 does not refresh. */
export function planStudioForbiddenRefresh(input: {
  path: string;
  method?: string;
  refreshInFlight: boolean;
}): StudioForbiddenPlan {
  void input.method;
  if (input.path === STUDIO_BOOTSTRAP_PATH) {
    return { action: 'ignore', replay: false };
  }
  if (input.refreshInFlight) {
    return { action: 'coalesce', replay: false };
  }
  return { action: 'start', replay: false };
}

export function studioBootstrapIsFresh(input: {
  userId: string | null;
  lastSuccessfulBootstrapAt: number | null;
  now: number;
  freshnessMs?: number;
}): boolean {
  if (!input.userId) return false;
  if (input.lastSuccessfulBootstrapAt == null) return false;
  const freshnessMs = input.freshnessMs ?? STUDIO_BOOTSTRAP_FRESHNESS_MS;
  const age = input.now - input.lastSuccessfulBootstrapAt;
  return age >= 0 && age < freshnessMs;
}

export function shouldStartFocusRefresh(input: {
  visibilityState: 'visible' | 'hidden';
  signedIn: boolean;
  refreshInFlight: boolean;
  phase: StudioCheckPhase;
  userId?: string | null;
  lastSuccessfulBootstrapAt?: number | null;
  now?: number;
}): boolean {
  if (input.visibilityState !== 'visible') return false;
  if (!input.signedIn) return false;
  if (input.refreshInFlight) return false;
  if (input.phase === 'idle' || input.phase === 'loading') return false;
  if (
    (input.phase === 'connected' || input.phase === 'denied') &&
    studioBootstrapIsFresh({
      userId: input.userId ?? null,
      lastSuccessfulBootstrapAt: input.lastSuccessfulBootstrapAt ?? null,
      now: input.now ?? Date.now(),
    })
  ) {
    return false;
  }
  return true;
}

function isNetworkError(error: unknown): boolean {
  if (error instanceof Event) return true;
  if (error instanceof TypeError && /fetch|network|failed/i.test(error.message)) return true;
  if (error instanceof DOMException && (error.name === 'AbortError' || error.name === 'NetworkError')) {
    return true;
  }
  return false;
}

export function isStudioBootstrapTimeout(error: unknown): boolean {
  return error instanceof StudioBootstrapTimeoutError;
}

export function classifyStudioAccessFailure(error: unknown): {
  failure: StudioAccessFailureKind;
  message: string;
  timedOut?: boolean;
} {
  if (isStudioBootstrapTimeout(error)) {
    return {
      failure: 'network',
      message: 'Studio access check timed out.',
      timedOut: true,
    };
  }

  if (isNetworkError(error)) {
    return {
      failure: 'network',
      message: 'Backend offline or unreachable — is Django running and CORS configured?',
    };
  }

  if (error instanceof StudioApiError) {
    if (error.status === 403) {
      return {
        failure: 'forbidden',
        message: error.message || STUDIO_ACCESS_DENIED_MESSAGE,
      };
    }
    if (error.status === 401) {
      return {
        failure: 'auth',
        message: 'Your session could not be verified. Please sign in again.',
      };
    }
    if (error.status >= 500) {
      return {
        failure: 'network',
        message: `Backend error (${error.status}) — the server may be down or misconfigured.`,
      };
    }
    return {
      failure: 'error',
      message: error.message || `Access check failed (${error.status}).`,
    };
  }

  if (error instanceof Error && error.message.trim()) {
    return { failure: 'error', message: error.message };
  }

  return { failure: 'error', message: 'Unexpected error checking access.' };
}
