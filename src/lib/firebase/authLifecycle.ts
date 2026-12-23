/**
 * Studio authentication lifecycle.
 *
 * Firebase's auth observer is the only source that can confirm a session.
 * A delay timer may describe that restoration is slow, but it never decides
 * that the visitor is signed out.
 */

export const AUTH_INIT_DELAY_MS = 8000;

export type AuthLifecyclePhase =
  | 'initializing'
  | 'authenticated'
  | 'signed_out'
  | 'delayed'
  | 'failed';

export type AuthLifecycleFailure = 'unconfigured' | 'initialization' | null;

export type AuthLifecycleSnapshot<U> = {
  phase: AuthLifecyclePhase;
  user: U | null;
  failure: AuthLifecycleFailure;
  failureMessage: string | null;
  retrying: boolean;
};

export type AuthSessionHandle<U> = {
  subscribe: (onUser: (user: U | null) => void) => () => void;
  currentUser: () => U | null;
  signOut: () => Promise<void>;
};

export type AuthLifecycleAdapter<U> = {
  isConfigured: () => boolean;
  acquire: () => AuthSessionHandle<U>;
  /** Restart the document so a hung Firebase initialization can begin again. */
  restart: () => void;
  setTimer: (callback: () => void, ms: number) => unknown;
  clearTimer: (id: unknown) => void;
};

export type AuthLifecycle<U> = {
  start: () => void;
  retry: () => void;
  signOut: () => Promise<void>;
  beginSignIn: () => void;
  dispose: () => void;
  snapshot: () => AuthLifecycleSnapshot<U>;
};

export function initialAuthLifecycleSnapshot<U>(): AuthLifecycleSnapshot<U> {
  return {
    phase: 'initializing',
    user: null,
    failure: null,
    failureMessage: null,
    retrying: false,
  };
}

export function authLifecycleIsPending(phase: AuthLifecyclePhase): boolean {
  return phase === 'initializing' || phase === 'delayed' || phase === 'failed';
}

export function authLifecycleIsConfirmed(phase: AuthLifecyclePhase): boolean {
  return phase === 'authenticated' || phase === 'signed_out';
}

function sameSnapshot<U>(a: AuthLifecycleSnapshot<U>, b: AuthLifecycleSnapshot<U>): boolean {
  return (
    a.phase === b.phase &&
    a.user === b.user &&
    a.failure === b.failure &&
    a.failureMessage === b.failureMessage &&
    a.retrying === b.retrying
  );
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function createAuthLifecycle<U>(options: {
  adapter: AuthLifecycleAdapter<U>;
  onChange: (snapshot: AuthLifecycleSnapshot<U>) => void;
  delayMs?: number;
}): AuthLifecycle<U> {
  const { adapter, onChange } = options;
  const delayMs = options.delayMs ?? AUTH_INIT_DELAY_MS;

  let disposed = false;
  let started = false;
  let attempt = 0;
  let unsubscribe: (() => void) | null = null;
  let delayTimer: unknown = null;
  let handle: AuthSessionHandle<U> | null = null;
  let logoutPending = false;
  let logoutSequence = 0;
  let state = initialAuthLifecycleSnapshot<U>();

  function publish(next: AuthLifecycleSnapshot<U>) {
    if (disposed || sameSnapshot(state, next)) return;
    state = next;
    onChange(state);
  }

  function clearDelay() {
    if (delayTimer != null) {
      adapter.clearTimer(delayTimer);
      delayTimer = null;
    }
  }

  function detach() {
    if (!unsubscribe) return;
    const stop = unsubscribe;
    unsubscribe = null;
    stop();
  }

  function settle(user: U | null) {
    clearDelay();
    logoutPending = false;
    publish({
      phase: user ? 'authenticated' : 'signed_out',
      user,
      failure: null,
      failureMessage: null,
      retrying: false,
    });
  }

  function fail(failure: Exclude<AuthLifecycleFailure, null>, message: string) {
    clearDelay();
    publish({
      phase: 'failed',
      user: null,
      failure,
      failureMessage: message,
      retrying: false,
    });
  }

  function armDelay(token: number) {
    clearDelay();
    delayTimer = adapter.setTimer(() => {
      delayTimer = null;
      if (disposed || token !== attempt) return;
      if (state.phase !== 'initializing') return;
      publish({
        phase: 'delayed',
        user: null,
        failure: null,
        failureMessage: null,
        retrying: false,
      });
    }, delayMs);
  }

  function beginAttempt(retrying: boolean) {
    if (disposed) return;
    detach();
    clearDelay();
    const token = ++attempt;
    handle = null;
    publish({
      phase: 'initializing',
      user: null,
      failure: null,
      failureMessage: null,
      retrying,
    });

    if (!adapter.isConfigured()) {
      fail(
        'unconfigured',
        'Firebase is not configured. Set NEXT_PUBLIC_FIREBASE_* environment variables.',
      );
      return;
    }

    let session: AuthSessionHandle<U>;
    try {
      session = adapter.acquire();
    } catch (error) {
      fail('initialization', errorMessage(error, 'Firebase initialization failed.'));
      return;
    }
    handle = session;

    try {
      unsubscribe = session.subscribe((nextUser) => {
        if (disposed || token !== attempt) return;
        if (logoutPending && nextUser) {
          // A restoration callback that raced with an explicit logout must
          // not revive the session Firebase is ending.
          if (session.currentUser() == null) settle(null);
          return;
        }
        settle(nextUser);
      });
    } catch (error) {
      fail('initialization', errorMessage(error, 'Firebase initialization failed.'));
      return;
    }

    if (authLifecycleIsConfirmed(state.phase) || state.phase === 'failed') return;
    armDelay(token);
  }

  return {
    start() {
      if (disposed || started) return;
      started = true;
      beginAttempt(false);
    },

    retry() {
      if (disposed || !started) return;
      if (authLifecycleIsConfirmed(state.phase)) return;
      if (state.retrying || logoutPending) return;

      const previous = state.phase;
      const existing = handle;
      if (previous === 'failed' && existing == null) {
        beginAttempt(true);
        return;
      }

      // Firebase keeps a hung persistence initialization on the same Auth
      // instance. Reloading this document starts restoration again and keeps
      // the current Studio URL, including a validated returnTo.
      detach();
      clearDelay();
      ++attempt;
      publish({
        phase: 'initializing',
        user: null,
        failure: null,
        failureMessage: null,
        retrying: true,
      });
      try {
        adapter.restart();
      } catch {
        beginAttempt(true);
        return;
      }
      beginAttempt(true);
    },

    async signOut() {
      if (disposed) return;
      const sequence = ++logoutSequence;
      logoutPending = true;
      let session = handle;
      try {
        session = session ?? adapter.acquire();
        handle = session;
        await session.signOut();
      } catch (error) {
        if (!disposed && sequence === logoutSequence) {
          logoutPending = false;
          if (session && authLifecycleIsPending(state.phase) && state.phase !== 'failed') {
            // Firebase did not confirm logout. Keep waiting for its observer.
          }
        }
        throw error;
      }
      if (disposed || sequence !== logoutSequence) return;
      settle(null);
    },

    beginSignIn() {
      logoutPending = false;
      logoutSequence += 1;
    },

    dispose() {
      disposed = true;
      ++attempt;
      clearDelay();
      detach();
      handle = null;
    },

    snapshot() {
      return state;
    },
  };
}
