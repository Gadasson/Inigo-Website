import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StudioApiError } from '@/lib/api/studioApiClient';
import { parseStudioAccess } from '@/lib/api/studioBootstrap';
import {
  createStudioBootstrapLifecycle,
  type StudioBootstrapResult,
} from '@/lib/studio/studioBootstrapLifecycle';
import { STUDIO_BOOTSTRAP_TIMEOUT_MS, type StudioAccessSession } from '@/lib/studio/studioAccessSession';
import { planStudioGateNavigation, studioGateScreen } from '@/lib/studio/studioReturnPath';

const granted = parseStudioAccess({ studio_access: { enabled: true, is_studio_creator: true } });
const denied = parseStudioAccess({ studio_access: { enabled: false, is_studio_creator: false } });

type PendingFetch = {
  token: string;
  signal: AbortSignal;
  resolve: (value: StudioBootstrapResult) => void;
  reject: (error: unknown) => void;
};

function result(access = granted): StudioBootstrapResult {
  return {
    access,
    gratitudeStepSupported: false,
    photoStepSupported: false,
    creatorIdentity: { publicDisplayName: '', profileImageUrl: null },
  };
}

function createHarness() {
  const timers = new Map<number, { callback: () => void; ms: number }>();
  let timerId = 0;
  const fetches: PendingFetch[] = [];
  let tokenImpl: () => Promise<string | null> = async () => 'token-a';
  let tokenCalls = 0;
  const snapshots: StudioAccessSession[] = [];
  let nowMs = 1_700_000_000_000;

  const lifecycle = createStudioBootstrapLifecycle({
    timeoutMs: STUDIO_BOOTSTRAP_TIMEOUT_MS,
    onChange: (session) => snapshots.push(session),
    adapter: {
      getIdToken: () => {
        tokenCalls += 1;
        return tokenImpl();
      },
      fetchBootstrap: (token, signal) =>
        new Promise<StudioBootstrapResult>((resolve, reject) => {
          fetches.push({ token, signal, resolve, reject });
        }),
      setTimer: (callback, ms) => {
        const id = ++timerId;
        timers.set(id, { callback, ms });
        return id;
      },
      clearTimer: (id) => {
        timers.delete(id as number);
      },
      now: () => nowMs,
    },
  });

  return {
    lifecycle,
    fetches,
    snapshots,
    timers,
    get nowMs() {
      return nowMs;
    },
    setNow(next: number) {
      nowMs = next;
    },
    get tokenCalls() {
      return tokenCalls;
    },
    setToken(impl: () => Promise<string | null>) {
      tokenImpl = impl;
    },
    fireTimeout() {
      const pending = [...timers.values()];
      timers.clear();
      for (const timer of pending) {
        assert.equal(timer.ms, STUDIO_BOOTSTRAP_TIMEOUT_MS);
        timer.callback();
      }
    },
    async flush() {
      for (let i = 0; i < 6; i += 1) await Promise.resolve();
    },
  };
}

describe('Studio bootstrap recovery', () => {
  it('connects after a normal authenticated bootstrap', async () => {
    const harness = createHarness();
    harness.lifecycle.setUser('ada');
    assert.equal(harness.lifecycle.snapshot().phase, 'loading');
    await harness.flush();
    assert.equal(harness.fetches.length, 1);
    harness.fetches[0]!.resolve(result());
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'connected');
    assert.equal(harness.lifecycle.snapshot().access?.enabled, true);
    assert.equal(harness.lifecycle.snapshot().lastSuccessfulBootstrapAt, harness.nowMs);
    assert.equal(harness.timers.size, 0);
  });

  it('turns a stalled bootstrap into a recoverable timeout without denying access', async () => {
    const harness = createHarness();
    harness.lifecycle.setUser('ada');
    await harness.flush();
    harness.fireTimeout();
    const snapshot = harness.lifecycle.snapshot();
    assert.equal(snapshot.phase, 'offline');
    assert.equal(snapshot.timedOut, true);
    assert.equal(snapshot.access, null);
    assert.equal(snapshot.userId, 'ada');
    assert.equal(harness.fetches[0]!.signal.aborted, true);
    assert.equal(harness.lifecycle.inFlight(), false);
    assert.equal(harness.timers.size, 0);
    assert.equal(
      studioGateScreen({
        pathname: '/studio/content-review/sessions/42',
        authPhase: 'authenticated',
        accessState: snapshot.phase,
      }),
      'access_error',
    );
  });

  it('bounds a stalled token request as a timeout', async () => {
    const harness = createHarness();
    harness.setToken(() => new Promise(() => {}));
    harness.lifecycle.setUser('ada');
    await harness.flush();
    assert.equal(harness.fetches.length, 0);
    harness.fireTimeout();
    assert.equal(harness.lifecycle.snapshot().phase, 'offline');
    assert.equal(harness.lifecycle.snapshot().timedOut, true);
    assert.equal(harness.lifecycle.snapshot().userId, 'ada');
  });

  it('keeps a network failure recoverable and signed in', async () => {
    const harness = createHarness();
    harness.lifecycle.setUser('ada');
    await harness.flush();
    harness.fetches[0]!.reject(new TypeError('Failed to fetch'));
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'offline');
    assert.equal(harness.lifecycle.snapshot().timedOut, false);
    assert.equal(harness.lifecycle.snapshot().userId, 'ada');
    assert.equal(harness.lifecycle.snapshot().access, null);
  });

  it('retries bootstrap manually without duplicating an in-flight request', async () => {
    const harness = createHarness();
    harness.lifecycle.setUser('ada');
    await harness.flush();
    harness.lifecycle.refresh();
    harness.lifecycle.refresh();
    assert.equal(harness.fetches.length, 1);

    harness.fireTimeout();
    assert.equal(harness.lifecycle.snapshot().phase, 'offline');
    harness.lifecycle.refresh();
    harness.lifecycle.refresh();
    await harness.flush();
    assert.equal(harness.fetches.length, 2);
    assert.equal(harness.lifecycle.snapshot().phase, 'loading');
    harness.fetches[1]!.resolve(result());
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'connected');
    assert.equal(harness.lifecycle.snapshot().timedOut, false);
  });

  it('preserves confirmed permission denial and 401 handling', async () => {
    const deniedHarness = createHarness();
    deniedHarness.lifecycle.setUser('ada');
    await deniedHarness.flush();
    deniedHarness.fetches[0]!.resolve(result(denied));
    await deniedHarness.flush();
    assert.equal(deniedHarness.lifecycle.snapshot().phase, 'denied');

    const forbidden = createHarness();
    forbidden.lifecycle.setUser('ada');
    await forbidden.flush();
    forbidden.fetches[0]!.reject(new StudioApiError('Forbidden', 403, null));
    await forbidden.flush();
    assert.equal(forbidden.lifecycle.snapshot().phase, 'denied');

    const unauthorized = createHarness();
    unauthorized.lifecycle.setUser('ada');
    await unauthorized.flush();
    unauthorized.fetches[0]!.reject(new StudioApiError('Unauthorized', 401, null));
    await unauthorized.flush();
    assert.equal(unauthorized.lifecycle.snapshot().phase, 'error');
    assert.equal(unauthorized.lifecycle.snapshot().access, null);
    assert.equal(unauthorized.lifecycle.snapshot().userId, 'ada');
  });

  it('aborts bootstrap on logout and ignores the stale response', async () => {
    const harness = createHarness();
    harness.lifecycle.setUser('ada');
    await harness.flush();
    const pending = harness.fetches[0]!;
    harness.lifecycle.setUser(null);
    assert.equal(pending.signal.aborted, true);
    assert.equal(harness.lifecycle.snapshot().phase, 'idle');
    assert.equal(harness.lifecycle.snapshot().userId, null);
    pending.resolve(result());
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'idle');
    assert.equal(harness.lifecycle.snapshot().access, null);
  });

  it('ignores a stale bootstrap response after timeout and a newer retry', async () => {
    const harness = createHarness();
    harness.lifecycle.setUser('ada');
    await harness.flush();
    const stale = harness.fetches[0]!;
    harness.fireTimeout();
    harness.lifecycle.refresh();
    await harness.flush();
    stale.resolve(result());
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'loading');
    assert.equal(harness.lifecycle.snapshot().access, null);
    harness.fetches[1]!.resolve(result(denied));
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'denied');
  });

  it('cleans up a pending bootstrap on unmount', async () => {
    const harness = createHarness();
    harness.lifecycle.setUser('ada');
    await harness.flush();
    const pending = harness.fetches[0]!;
    const before = harness.snapshots.length;
    harness.lifecycle.dispose();
    assert.equal(pending.signal.aborted, true);
    assert.equal(harness.timers.size, 0);
    pending.resolve(result());
    await harness.flush();
    assert.equal(harness.snapshots.length, before);
    assert.equal(harness.lifecycle.snapshot().phase, 'loading');
    harness.lifecycle.refresh();
    await harness.flush();
    assert.equal(harness.fetches.length, 1);
  });

  it('keeps an existing connected workspace when a background bootstrap times out', async () => {
    const harness = createHarness();
    harness.lifecycle.setUser('ada');
    await harness.flush();
    harness.fetches[0]!.resolve(result());
    await harness.flush();
    const connected = harness.lifecycle.snapshot().access;
    harness.lifecycle.refresh();
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'connected');
    harness.fireTimeout();
    assert.equal(harness.lifecycle.snapshot().phase, 'connected');
    assert.equal(harness.lifecycle.snapshot().access, connected);
    assert.equal(harness.fetches[1]!.signal.aborted, true);
  });

  it('does not start a background refresh while bootstrap is in flight', async () => {
    const harness = createHarness();
    harness.lifecycle.setUser('ada');
    await harness.flush();
    harness.lifecycle.refreshBackground();
    assert.equal(harness.fetches.length, 1);
    assert.equal(harness.tokenCalls, 1);
  });

  it('keeps an equivalent connected grant when a later bootstrap returns the same access', async () => {
    const harness = createHarness();
    harness.lifecycle.setUser('ada');
    await harness.flush();
    harness.fetches[0]!.resolve(result());
    await harness.flush();
    const connected = harness.lifecycle.snapshot().access;
    const firstSuccessAt = harness.lifecycle.snapshot().lastSuccessfulBootstrapAt;

    harness.setNow(harness.nowMs + 60_000);
    harness.lifecycle.refresh();
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'connected');
    harness.fetches[1]!.resolve(result(parseStudioAccess({ studio_access: { enabled: true, is_studio_creator: true } })));
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'connected');
    assert.equal(harness.lifecycle.snapshot().access, connected);
    assert.equal(harness.lifecycle.snapshot().lastSuccessfulBootstrapAt, harness.nowMs);
    assert.notEqual(harness.lifecycle.snapshot().lastSuccessfulBootstrapAt, firstSuccessAt);
  });

  it('still runs an explicit refresh inside the five-minute freshness window', async () => {
    const harness = createHarness();
    harness.lifecycle.setUser('ada');
    await harness.flush();
    harness.fetches[0]!.resolve(result());
    await harness.flush();
    assert.equal(harness.fetches.length, 1);

    harness.setNow(harness.nowMs + 30_000);
    harness.lifecycle.refresh();
    await harness.flush();
    assert.equal(harness.fetches.length, 2);
    assert.equal(harness.lifecycle.snapshot().phase, 'connected');
    harness.fetches[1]!.resolve(result());
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'connected');
    assert.equal(harness.lifecycle.snapshot().lastSuccessfulBootstrapAt, harness.nowMs);
  });

  it('clears bootstrap freshness on sign-out and on an account switch', async () => {
    const harness = createHarness();
    harness.lifecycle.setUser('ada');
    await harness.flush();
    harness.fetches[0]!.resolve(result());
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().lastSuccessfulBootstrapAt, harness.nowMs);

    harness.lifecycle.setUser(null);
    assert.equal(harness.lifecycle.snapshot().phase, 'idle');
    assert.equal(harness.lifecycle.snapshot().lastSuccessfulBootstrapAt, null);

    harness.lifecycle.setUser('ada');
    await harness.flush();
    harness.fetches[1]!.resolve(result());
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().lastSuccessfulBootstrapAt, harness.nowMs);

    harness.lifecycle.setUser('bea');
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'loading');
    assert.equal(harness.lifecycle.snapshot().userId, 'bea');
    assert.equal(harness.lifecycle.snapshot().lastSuccessfulBootstrapAt, null);
    harness.fetches[2]!.resolve(result(denied));
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'denied');
    assert.equal(harness.lifecycle.snapshot().lastSuccessfulBootstrapAt, harness.nowMs);
  });

  it('applies permission denial from a background refresh immediately', async () => {
    const harness = createHarness();
    harness.lifecycle.setUser('ada');
    await harness.flush();
    harness.fetches[0]!.resolve(result());
    await harness.flush();

    harness.setNow(harness.nowMs + 10_000);
    harness.lifecycle.refreshBackground();
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'connected');
    harness.fetches[1]!.resolve(result(denied));
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().phase, 'denied');
    assert.equal(harness.lifecycle.snapshot().access, null);
    assert.equal(harness.lifecycle.snapshot().lastSuccessfulBootstrapAt, harness.nowMs);
  });

  it('keeps editorial deep links gated until bootstrap confirms access', async () => {
    const harness = createHarness();
    harness.lifecycle.setUser('ada');
    await harness.flush();
    assert.deepEqual(
      planStudioGateNavigation({
        pathname: '/studio/login',
        search: '?returnTo=%2Fstudio%2Fcontent-review%2Fsessions%2F42%3Fstep%3Dpractice',
        signedIn: true,
        authLoading: false,
        accessState: harness.lifecycle.snapshot().phase,
      }),
      { action: 'wait' },
    );
    harness.fireTimeout();
    assert.deepEqual(
      planStudioGateNavigation({
        pathname: '/studio/login',
        search: '?returnTo=%2Fstudio%2Fcontent-review%2Fsessions%2F42%3Fstep%3Dpractice',
        signedIn: true,
        authLoading: false,
        accessState: harness.lifecycle.snapshot().phase,
      }),
      { action: 'stay' },
    );
    harness.lifecycle.refresh();
    await harness.flush();
    harness.fetches[1]!.resolve(result());
    await harness.flush();
    assert.deepEqual(
      planStudioGateNavigation({
        pathname: '/studio/login',
        search: '?returnTo=%2Fstudio%2Fcontent-review%2Fsessions%2F42%3Fstep%3Dpractice',
        signedIn: true,
        authLoading: false,
        accessState: harness.lifecycle.snapshot().phase,
      }),
      {
        action: 'return',
        href: '/studio/content-review/sessions/42?step=practice',
      },
    );
  });
});

describe('Creator Update video access across account switches', () => {
  it('clears access while switching and ignores a late response from the previous account', async () => {
    const harness = createHarness();
    const videoGranted = parseStudioAccess({
      studio_access: { enabled: true, is_studio_creator: true, creator_updates: { enabled: true, can_create: true, can_upload_video: true } },
      remote_config: { feature_gates: { creator_update_video_enabled: { enabled: true } } },
    });
    const videoDenied = parseStudioAccess({
      studio_access: { enabled: true, is_studio_creator: true, creator_updates: { enabled: true, can_create: true, can_upload_video: false } },
      remote_config: { feature_gates: { creator_update_video_enabled: { enabled: false } } },
    });
    harness.lifecycle.setUser('alice');
    await harness.flush();
    harness.fetches[0]!.resolve(result(videoGranted));
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().access?.creatorUpdates.canUploadVideo, true);
    harness.lifecycle.refreshBackground();
    await harness.flush();
    const oldRequest = harness.fetches[1]!;
    harness.lifecycle.setUser('bob');
    assert.equal(harness.lifecycle.snapshot().userId, 'bob');
    assert.equal(harness.lifecycle.snapshot().access, null);
    assert.equal(harness.lifecycle.snapshot().phase, 'loading');
    assert.equal(oldRequest.signal.aborted, true);
    await harness.flush();
    oldRequest.resolve(result(videoGranted));
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().access, null);
    harness.fetches[2]!.resolve(result(videoDenied));
    await harness.flush();
    assert.equal(harness.lifecycle.snapshot().userId, 'bob');
    assert.equal(harness.lifecycle.snapshot().access?.creatorUpdates.canUploadVideo, false);
    harness.lifecycle.dispose();
  });
});
