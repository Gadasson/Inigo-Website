import {
  STUDIO_BOOTSTRAP_TIMEOUT_MS,
  StudioBootstrapTimeoutError,
  applyStudioAccessFailure,
  applyStudioAccessSuccess,
  beginStudioAccessRefresh,
  classifyStudioAccessFailure,
  createStudioAccessSession,
  signOutStudioAccess,
  type StudioAccessSession,
} from '@/lib/studio/studioAccessSession';
import type { ParsedStudioAccess, StudioCreatorIdentity } from '@/lib/api/studioBootstrap';

export type StudioBootstrapResult = {
  access: ParsedStudioAccess;
  gratitudeStepSupported: boolean;
  photoStepSupported: boolean;
  creatorIdentity?: StudioCreatorIdentity;
};

export type StudioBootstrapLifecycleAdapter = {
  getIdToken: () => Promise<string | null>;
  fetchBootstrap: (token: string, signal: AbortSignal) => Promise<StudioBootstrapResult>;
  setTimer: (callback: () => void, ms: number) => unknown;
  clearTimer: (id: unknown) => void;
  now?: () => number;
};

export type StudioBootstrapLifecycle = {
  setUser: (userId: string | null) => void;
  refresh: () => void;
  refreshBackground: () => void;
  dispose: () => void;
  snapshot: () => StudioAccessSession;
  inFlight: () => boolean;
};

type Mode = 'initial' | 'background';

/**
 * Bounded Studio bootstrap checks.
 *
 * A timeout is a network failure. It never denies access and never grants it.
 * Only one bootstrap check for the current account is in flight at a time.
 */
export function createStudioBootstrapLifecycle(options: {
  adapter: StudioBootstrapLifecycleAdapter;
  onChange: (session: StudioAccessSession) => void;
  timeoutMs?: number;
}): StudioBootstrapLifecycle {
  const { adapter, onChange } = options;
  const timeoutMs = options.timeoutMs ?? STUDIO_BOOTSTRAP_TIMEOUT_MS;
  const now = () => adapter.now?.() ?? Date.now();

  let disposed = false;
  let session = createStudioAccessSession();
  let generation = 0;
  let userId: string | null = null;
  let active: { generation: number; controller: AbortController; timer: unknown } | null = null;

  function publish(next: StudioAccessSession) {
    if (disposed || next === session) return;
    session = next;
    onChange(session);
  }

  function cancelActive() {
    if (!active) return;
    const current = active;
    active = null;
    adapter.clearTimer(current.timer);
    current.controller.abort();
  }

  function run(mode: Mode, accountId: string) {
    if (disposed) return;
    if (active && userId === accountId) return;

    cancelActive();
    const attempt = ++generation;
    const controller = new AbortController();
    userId = accountId;
    active = { generation: attempt, controller, timer: null };
    publish(beginStudioAccessRefresh(session, { userId: accountId, generation: attempt, mode }));

    const isCurrent = () => !disposed && active?.generation === attempt && userId === accountId;

    const finishTimeout = () => {
      if (!isCurrent()) return;
      const current = active;
      active = null;
      if (current) {
        adapter.clearTimer(current.timer);
        current.controller.abort();
      }
      const classified = classifyStudioAccessFailure(new StudioBootstrapTimeoutError());
      const failed = applyStudioAccessFailure(session, {
        userId: accountId,
        generation: attempt,
        mode,
        failure: classified.failure,
        message: classified.message,
        timedOut: true,
      });
      // Invalidate this attempt so a late response cannot overwrite the timeout.
      generation += 1;
      publish({ ...failed, generation });
    };

    active.timer = adapter.setTimer(finishTimeout, timeoutMs);

    void (async () => {
      try {
        const token = await raceAbort(adapter.getIdToken(), controller.signal);
        if (!isCurrent()) return;
        if (!token) {
          settleFailure(accountId, attempt, mode, {
            failure: 'auth',
            message: 'Could not obtain a Firebase ID token. Please sign in again.',
          });
          return;
        }

        const bootstrap = await raceAbort(adapter.fetchBootstrap(token, controller.signal), controller.signal);
        if (!isCurrent()) return;
        release(attempt);
        publish(
          applyStudioAccessSuccess(session, {
            userId: accountId,
            generation: attempt,
            access: bootstrap.access,
            gratitudeStepSupported: bootstrap.gratitudeStepSupported,
            photoStepSupported: bootstrap.photoStepSupported,
            creatorIdentity: bootstrap.creatorIdentity,
            now: now(),
          }),
        );
      } catch (error) {
        if (!isCurrent()) return;
        const classified = classifyStudioAccessFailure(error);
        settleFailure(accountId, attempt, mode, classified);
      }
    })();
  }

  function release(attempt: number) {
    if (!active || active.generation !== attempt) return;
    adapter.clearTimer(active.timer);
    active = null;
  }

  function settleFailure(
    accountId: string,
    attempt: number,
    mode: Mode,
    classified: { failure: 'network' | 'auth' | 'forbidden' | 'error'; message: string; timedOut?: boolean },
  ) {
    if (disposed || !active || active.generation !== attempt || userId !== accountId) return;
    release(attempt);
    publish(
      applyStudioAccessFailure(session, {
        userId: accountId,
        generation: attempt,
        mode,
        failure: classified.failure,
        message: classified.message,
        timedOut: classified.timedOut,
      }),
    );
  }

  return {
    setUser(nextUserId) {
      if (disposed) return;
      if (!nextUserId) {
        cancelActive();
        userId = null;
        const nextGeneration = ++generation;
        publish(signOutStudioAccess(session, nextGeneration));
        return;
      }
      if (userId === nextUserId && active) return;
      cancelActive();
      userId = nextUserId;
      run('initial', nextUserId);
    },

    refresh() {
      if (disposed || !userId || active) return;
      const mode: Mode = session.phase === 'connected' ? 'background' : 'initial';
      run(mode, userId);
    },

    refreshBackground() {
      if (disposed || !userId || active) return;
      run('background', userId);
    },

    dispose() {
      disposed = true;
      cancelActive();
      generation += 1;
      userId = null;
    },

    snapshot() {
      return session;
    },

    inFlight() {
      return active != null;
    },
  };
}

function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(abortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

function abortError(): Error {
  const error = new Error('Studio access check aborted.');
  error.name = 'AbortError';
  return error;
}
