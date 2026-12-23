import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  AUTH_INIT_DELAY_MS,
  authLifecycleIsPending,
  createAuthLifecycle,
  type AuthLifecycleAdapter,
  type AuthLifecycleSnapshot,
  type AuthSessionHandle,
} from './authLifecycle';
import {
  planStudioGateNavigation,
  resolveStudioPostLoginPath,
  studioGateScreen,
  studioLoginHref,
  validateStudioReturnPath,
} from '../studio/studioReturnPath';

type FakeUser = { uid: string };

function createHarness(options?: {
  configured?: boolean;
  acquireThrows?: boolean;
  subscribeThrows?: boolean;
}) {
  const listeners = new Set<(user: FakeUser | null) => void>();
  const timers = new Map<number, { callback: () => void; ms: number }>();
  let timerId = 0;
  let currentUser: FakeUser | null = null;
  let initialized = false;
  let reloads = 0;
  let acquisitions = 0;
  let signOuts = 0;
  let subscribeCount = 0;
  let configured = options?.configured ?? true;
  let acquireThrows = options?.acquireThrows ?? false;
  let subscribeThrows = options?.subscribeThrows ?? false;
  let signOutImpl: () => Promise<void> = async () => {
    currentUser = null;
    initialized = true;
    for (const listener of [...listeners]) listener(null);
  };

  const handle: AuthSessionHandle<FakeUser> = {
    subscribe(onUser) {
      if (subscribeThrows) throw new Error('subscribe failed');
      subscribeCount += 1;
      const listener = (user: FakeUser | null) => onUser(user);
      listeners.add(listener);
      if (initialized) {
        queueMicrotask(() => {
          if (listeners.has(listener)) listener(currentUser);
        });
      }
      return () => {
        listeners.delete(listener);
      };
    },
    currentUser: () => currentUser,
    signOut: async () => {
      signOuts += 1;
      await signOutImpl();
    },
  };

  const adapter: AuthLifecycleAdapter<FakeUser> = {
    isConfigured: () => configured,
    acquire: () => {
      acquisitions += 1;
      if (acquireThrows) throw new Error('init failed');
      return handle;
    },
    restart: () => {
      reloads += 1;
    },
    setTimer: (callback, ms) => {
      const id = ++timerId;
      timers.set(id, { callback, ms });
      return id;
    },
    clearTimer: (id) => {
      timers.delete(id as number);
    },
  };

  const snapshots: AuthLifecycleSnapshot<FakeUser>[] = [];
  const lifecycle = createAuthLifecycle<FakeUser>({
    adapter,
    delayMs: AUTH_INIT_DELAY_MS,
    onChange: (snapshot) => snapshots.push(snapshot),
  });

  return {
    lifecycle,
    snapshots,
    listeners,
    timers,
    get reloads() {
      return reloads;
    },
    get acquisitions() {
      return acquisitions;
    },
    get signOuts() {
      return signOuts;
    },
    get subscribeCount() {
      return subscribeCount;
    },
    setConfigured(value: boolean) {
      configured = value;
    },
    setAcquireThrows(value: boolean) {
      acquireThrows = value;
    },
    setSubscribeThrows(value: boolean) {
      subscribeThrows = value;
    },
    setSignOut(impl: () => Promise<void>) {
      signOutImpl = impl;
    },
    emit(user: FakeUser | null) {
      currentUser = user;
      initialized = true;
      for (const listener of [...listeners]) listener(user);
    },
    fireDelay() {
      const pending = [...timers.values()];
      timers.clear();
      for (const timer of pending) {
        assert.equal(timer.ms, AUTH_INIT_DELAY_MS);
        timer.callback();
      }
    },
    delayDurations() {
      return [...timers.values()].map((timer) => timer.ms);
    },
    async flush() {
      await Promise.resolve();
      await Promise.resolve();
    },
    restore(user: FakeUser | null) {
      currentUser = user;
      initialized = true;
      for (const listener of [...listeners]) listener(user);
    },
  };
}

const ada: FakeUser = { uid: 'ada' };

describe('Studio authentication lifecycle', () => {
  it('confirms an existing authenticated session', async () => {
    const harness = createHarness();
    harness.lifecycle.start();
    assert.equal(harness.lifecycle.snapshot().phase, 'initializing');
    harness.restore(ada);
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'authenticated');
    assert.equal(harness.lifecycle.snapshot().user, ada);
    assert.equal(authLifecycleIsPending(harness.lifecycle.snapshot().phase), false);
  });

  it('confirms a signed-out visitor only after Firebase reports it', async () => {
    const harness = createHarness();
    harness.lifecycle.start();
    assert.equal(harness.lifecycle.snapshot().phase, 'initializing');
    harness.restore(null);
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'signed_out');
    assert.equal(harness.lifecycle.snapshot().user, null);
  });

  it('does not treat a slow Firebase restoration as signed out', async () => {
    const harness = createHarness();
    harness.lifecycle.start();
    harness.fireDelay();
    assert.equal(harness.lifecycle.snapshot().phase, 'delayed');
    assert.equal(harness.lifecycle.snapshot().user, null);
    assert.equal(authLifecycleIsPending(harness.lifecycle.snapshot().phase), true);
    assert.notEqual(harness.lifecycle.snapshot().phase, 'signed_out');

    harness.restore(ada);
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'authenticated');
    assert.equal(harness.lifecycle.snapshot().user, ada);
  });

  it('accepts a late signed-out callback after the delay', async () => {
    const harness = createHarness();
    harness.lifecycle.start();
    harness.fireDelay();
    assert.equal(harness.lifecycle.snapshot().phase, 'delayed');
    harness.emit(null);
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'signed_out');
  });

  it('reports Firebase initialization failure without signing the visitor out', async () => {
    const missing = createHarness({ configured: false });
    missing.lifecycle.start();
    assert.equal(missing.lifecycle.snapshot().phase, 'failed');
    assert.equal(missing.lifecycle.snapshot().failure, 'unconfigured');
    assert.equal(missing.lifecycle.snapshot().user, null);

    const thrown = createHarness({ acquireThrows: true });
    thrown.lifecycle.start();
    assert.equal(thrown.lifecycle.snapshot().phase, 'failed');
    assert.equal(thrown.lifecycle.snapshot().failure, 'initialization');

    const subscribeFailed = createHarness({ subscribeThrows: true });
    subscribeFailed.lifecycle.start();
    assert.equal(subscribeFailed.lifecycle.snapshot().phase, 'failed');
    assert.equal(subscribeFailed.lifecycle.snapshot().failure, 'initialization');
    assert.equal(subscribeFailed.lifecycle.snapshot().failureMessage, 'subscribe failed');

    const stalled = createHarness();
    stalled.lifecycle.start();
    stalled.fireDelay();
    await stalled.flush();
    assert.equal(stalled.lifecycle.snapshot().phase, 'delayed');
    assert.equal(stalled.lifecycle.snapshot().user, null);
  });

  it('uses only the public Firebase auth observer', () => {
    const context = readFileSync(join(process.cwd(), 'src/contexts/AuthContext.tsx'), 'utf8');
    const client = readFileSync(join(process.cwd(), 'src/lib/firebase/client.ts'), 'utf8');
    const lifecycle = readFileSync(join(process.cwd(), 'src/lib/firebase/authLifecycle.ts'), 'utf8');
    assert.match(context, /onAuthStateChanged\(auth, onUser\)/);
    assert.doesNotMatch(context, /_initializationPromise|firebaseAuthInitialization/);
    assert.doesNotMatch(client, /_initializationPromise/);
    assert.doesNotMatch(lifecycle, /initialization\?:/);
  });

  it('recovers through an explicit retry and does not loop', async () => {
    const harness = createHarness();
    harness.lifecycle.start();
    harness.fireDelay();
    assert.equal(harness.lifecycle.snapshot().phase, 'delayed');

    harness.lifecycle.retry();
    harness.lifecycle.retry();
    assert.equal(harness.reloads, 1);
    assert.equal(harness.lifecycle.snapshot().phase, 'initializing');
    assert.equal(harness.listeners.size, 1);

    harness.restore(ada);
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'authenticated');
    assert.equal(harness.lifecycle.snapshot().user, ada);

    harness.lifecycle.retry();
    assert.equal(harness.reloads, 1);
  });

  it('recovers a failed initialization through retry', async () => {
    const harness = createHarness({ acquireThrows: true });
    harness.lifecycle.start();
    assert.equal(harness.lifecycle.snapshot().phase, 'failed');

    harness.setAcquireThrows(false);
    harness.lifecycle.retry();
    assert.equal(harness.reloads, 0);
    assert.equal(harness.lifecycle.snapshot().phase, 'initializing');
    harness.restore(ada);
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'authenticated');
  });

  it('accepts a late authentication callback after retry', async () => {
    const harness = createHarness();
    harness.lifecycle.start();
    harness.fireDelay();
    harness.lifecycle.retry();
    assert.equal(harness.lifecycle.snapshot().phase, 'initializing');
    harness.emit(ada);
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'authenticated');
    assert.equal(harness.listeners.size, 1);
  });

  it('confirms logout during initialization and ignores a stale restored user', async () => {
    const harness = createHarness();
    let finishLogout: () => void = () => {};
    harness.setSignOut(
      () =>
        new Promise<void>((resolve) => {
          finishLogout = () => {
            harness.restore(null);
            resolve();
          };
        }),
    );
    harness.lifecycle.start();
    const pending = harness.lifecycle.signOut();
    harness.emit(ada);
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'initializing');
    assert.equal(harness.lifecycle.snapshot().user, null);
    finishLogout();
    await pending;
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'signed_out');
    assert.equal(harness.lifecycle.snapshot().user, null);
    assert.equal(harness.signOuts, 1);
  });

  it('ignores a stale restored user while logout is pending', async () => {
    const harness = createHarness();
    let finishLogout: () => void = () => {};
    harness.setSignOut(
      () =>
        new Promise<void>((resolve) => {
          finishLogout = resolve;
        }),
    );
    harness.lifecycle.start();
    const pending = harness.lifecycle.signOut();
    harness.emit(ada);
    await harness.flush();
    assert.notEqual(harness.lifecycle.snapshot().phase, 'authenticated');
    finishLogout();
    await pending;
    assert.equal(harness.lifecycle.snapshot().phase, 'signed_out');
    assert.equal(harness.lifecycle.snapshot().user, null);
  });

  it('drops callbacks after unmount and uses one listener after remount', async () => {
    const first = createHarness();
    first.lifecycle.start();
    first.lifecycle.start();
    assert.equal(first.subscribeCount, 1);
    assert.equal(first.listeners.size, 1);
    first.lifecycle.dispose();
    assert.equal(first.listeners.size, 0);
    assert.equal(first.timers.size, 0);
    first.emit(ada);
    await first.flush();
    assert.equal(first.lifecycle.snapshot().phase, 'initializing');

    const second = createHarness();
    second.lifecycle.start();
    assert.equal(second.listeners.size, 1);
    second.restore(ada);
    await second.flush();
    assert.equal(second.lifecycle.snapshot().phase, 'authenticated');
    second.lifecycle.dispose();
    assert.equal(second.listeners.size, 0);
  });

  it('keeps a single listener across retry', () => {
    const harness = createHarness();
    harness.lifecycle.start();
    harness.fireDelay();
    harness.lifecycle.retry();
    assert.equal(harness.listeners.size, 1);
    assert.equal(harness.subscribeCount, 2);
  });
});

describe('Studio gate authentication presentation', () => {
  it('keeps protected Studio content hidden until auth and access are confirmed', () => {
    for (const authPhase of ['initializing', 'delayed', 'failed'] as const) {
      assert.notEqual(
        studioGateScreen({
          pathname: '/studio/content-review/sessions/42',
          authPhase,
          accessState: 'connected',
        }),
        'workspace',
      );
      assert.deepEqual(
        planStudioGateNavigation({
          pathname: '/studio/content-review/sessions/42',
          search: '?step=practice',
          signedIn: false,
          authLoading: authLifecycleIsPending(authPhase),
          accessState: 'idle',
        }),
        { action: 'wait' },
      );
    }

    assert.equal(
      studioGateScreen({
        pathname: '/studio/content-review/sessions/42',
        authPhase: 'authenticated',
        accessState: 'loading',
      }),
      'checking_access',
    );
    assert.equal(
      studioGateScreen({
        pathname: '/studio/content-review/sessions/42',
        authPhase: 'authenticated',
        accessState: 'connected',
      }),
      'workspace',
    );
  });

  it('does not flash the login form for returning authenticated users', () => {
    assert.equal(
      studioGateScreen({ pathname: '/studio/login', authPhase: 'initializing', accessState: 'idle' }),
      'auth_loading',
    );
    assert.equal(
      studioGateScreen({ pathname: '/studio/login', authPhase: 'delayed', accessState: 'idle' }),
      'auth_delayed',
    );
    assert.equal(
      studioGateScreen({ pathname: '/studio/login', authPhase: 'signed_out', accessState: 'idle' }),
      'login_form',
    );
    assert.equal(
      studioGateScreen({ pathname: '/studio/login', authPhase: 'authenticated', accessState: 'connected' }),
      'redirecting',
    );
  });

  it('preserves editorial email deep links and rejects invalid return destinations', () => {
    const deepLink = '/studio/content-review/sessions/42?step=practice';
    assert.equal(validateStudioReturnPath(deepLink), deepLink);
    assert.deepEqual(
      planStudioGateNavigation({
        pathname: '/studio/content-review/sessions/42',
        search: '?step=practice',
        signedIn: false,
        authLoading: false,
        accessState: 'idle',
      }),
      {
        action: 'login',
        href: studioLoginHref(deepLink),
      },
    );
    assert.deepEqual(
      planStudioGateNavigation({
        pathname: '/studio/login',
        search: `?returnTo=${encodeURIComponent(deepLink)}`,
        signedIn: true,
        authLoading: false,
        accessState: 'connected',
      }),
      { action: 'return', href: deepLink },
    );
    assert.equal(resolveStudioPostLoginPath('https://evil.example/studio'), '/studio');
    assert.equal(resolveStudioPostLoginPath('//evil.example'), '/studio');
    assert.equal(resolveStudioPostLoginPath('/studio/login'), '/studio');
    assert.equal(validateStudioReturnPath('/studio/login?returnTo=/studio'), null);
  });

  it('keeps unresolved authentication pending for existing AuthContext consumers', () => {
    const context = readFileSync(join(process.cwd(), 'src/contexts/AuthContext.tsx'), 'utf8');
    const layout = readFileSync(join(process.cwd(), 'src/app/studio/layout.tsx'), 'utf8');
    const root = readFileSync(join(process.cwd(), 'src/app/layout.tsx'), 'utf8');
    assert.match(context, /loading: authLifecycleIsPending\(authState\.phase\)/);
    assert.doesNotMatch(context, /AUTH_READY_TIMEOUT_MS/);
    assert.match(layout, /AuthProvider/);
    assert.doesNotMatch(root, /AuthProvider/);
    assert.equal(authLifecycleIsPending('delayed'), true);
    assert.equal(authLifecycleIsPending('failed'), true);
    assert.equal(authLifecycleIsPending('signed_out'), false);
  });

  it('redirects a confirmed signed-out visitor away from protected Studio routes', () => {
    assert.equal(
      studioGateScreen({
        pathname: '/studio/daily-discovery',
        authPhase: 'signed_out',
        accessState: 'idle',
      }),
      'redirecting_to_sign_in',
    );
    assert.deepEqual(
      planStudioGateNavigation({
        pathname: '/studio/daily-discovery',
        signedIn: false,
        authLoading: false,
        accessState: 'idle',
      }),
      { action: 'login', href: '/studio/login?returnTo=%2Fstudio%2Fdaily-discovery' },
    );
  });
});
