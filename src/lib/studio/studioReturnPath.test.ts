import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  currentStudioLocation,
  planStudioGateNavigation,
  resolveStudioPostLoginPath,
  studioLoginHref,
  validateStudioReturnPath,
} from '@/lib/studio/studioReturnPath';

describe('safe Studio return-path validation', () => {
  it('accepts reviewer, creator, published, and rejected Studio destinations', () => {
    assert.equal(
      validateStudioReturnPath('/studio/content-review/sessions/42'),
      '/studio/content-review/sessions/42',
    );
    assert.equal(
      validateStudioReturnPath('/studio/guided-sessions/17'),
      '/studio/guided-sessions/17',
    );
    assert.equal(
      validateStudioReturnPath('/studio/guided-sessions/17?section=publish'),
      '/studio/guided-sessions/17?section=publish',
    );
    assert.equal(
      validateStudioReturnPath('/studio/content-review/sessions/42?step=summary&returnTo=/studio/content-review'),
      '/studio/content-review/sessions/42?step=summary&returnTo=%2Fstudio%2Fcontent-review',
    );
    assert.equal(validateStudioReturnPath('/studio?tab=sessions'), '/studio?tab=sessions');
  });

  it('rejects external, protocol-relative, login, and credential-bearing targets', () => {
    assert.equal(validateStudioReturnPath('https://evil.example/studio'), null);
    assert.equal(validateStudioReturnPath('//evil.example/studio'), null);
    assert.equal(validateStudioReturnPath('/studio/login'), null);
    assert.equal(validateStudioReturnPath('/studio/login?returnTo=/studio'), null);
    assert.equal(validateStudioReturnPath('/guided-sessions/1'), null);
    assert.equal(validateStudioReturnPath('/studio/../admin'), null);
    assert.equal(validateStudioReturnPath('javascript:alert(1)'), null);
    assert.equal(validateStudioReturnPath('/studio/guided-sessions/1#token'), null);
    assert.equal(
      validateStudioReturnPath('/studio/guided-sessions/1?idToken=abc'),
      '/studio/guided-sessions/1',
    );
    assert.equal(studioLoginHref('https://evil.example'), '/studio/login');
  });
});

describe('Studio login return planning', () => {
  it('sends unauthenticated reviewer and creator deep links through login', () => {
    const reviewer = planStudioGateNavigation({
      pathname: '/studio/content-review/sessions/42',
      search: '?step=practice',
      signedIn: false,
      authLoading: false,
      accessState: 'idle',
    });
    assert.deepEqual(reviewer, {
      action: 'login',
      href: '/studio/login?returnTo=%2Fstudio%2Fcontent-review%2Fsessions%2F42%3Fstep%3Dpractice',
    });

    const creator = planStudioGateNavigation({
      pathname: '/studio/guided-sessions/17',
      signedIn: false,
      authLoading: false,
      accessState: 'idle',
    });
    assert.deepEqual(creator, {
      action: 'login',
      href: '/studio/login?returnTo=%2Fstudio%2Fguided-sessions%2F17',
    });
  });

  it('returns authenticated users to the original destination after access resolves', () => {
    assert.deepEqual(
      planStudioGateNavigation({
        pathname: '/studio/login',
        search: '?returnTo=%2Fstudio%2Fcontent-review%2Fsessions%2F42',
        signedIn: true,
        authLoading: false,
        accessState: 'loading',
      }),
      { action: 'wait' },
    );
    assert.deepEqual(
      planStudioGateNavigation({
        pathname: '/studio/login',
        search: '?returnTo=%2Fstudio%2Fcontent-review%2Fsessions%2F42',
        signedIn: true,
        authLoading: false,
        accessState: 'connected',
      }),
      { action: 'return', href: '/studio/content-review/sessions/42' },
    );
    assert.equal(
      resolveStudioPostLoginPath('/studio/guided-sessions/17'),
      '/studio/guided-sessions/17',
    );
  });

  it('keeps published, rejected, missing, and refresh destinations on the same session URL', () => {
    for (const path of [
      '/studio/guided-sessions/17',
      '/studio/guided-sessions/99',
      '/studio/content-review/sessions/42',
    ]) {
      assert.equal(resolveStudioPostLoginPath(path), path);
      assert.deepEqual(
        planStudioGateNavigation({
          pathname: path,
          signedIn: true,
          authLoading: false,
          accessState: 'connected',
        }),
        { action: 'stay' },
      );
    }
  });

  it('preserves the destination when authentication expires', () => {
    const plan = planStudioGateNavigation({
      pathname: '/studio/guided-sessions/17',
      search: '?section=publish',
      signedIn: false,
      authLoading: false,
      accessState: 'idle',
    });
    assert.equal(plan.action, 'login');
    if (plan.action === 'login') {
      assert.match(plan.href, /returnTo=/);
      assert.match(decodeURIComponent(plan.href), /\/studio\/guided-sessions\/17\?section=publish/);
    }
  });

  it('does not bounce unauthorized signed-in accounts to another login automatically', () => {
    assert.deepEqual(
      planStudioGateNavigation({
        pathname: '/studio/login',
        search: '?returnTo=%2Fstudio%2Fcontent-review%2Fsessions%2F42',
        signedIn: true,
        authLoading: false,
        accessState: 'denied',
      }),
      { action: 'stay' },
    );
    assert.deepEqual(
      planStudioGateNavigation({
        pathname: '/studio/content-review/sessions/42',
        signedIn: true,
        authLoading: false,
        accessState: 'connected',
      }),
      { action: 'stay' },
    );
  });

  it('keeps existing Studio home navigation and login-page visits working', () => {
    assert.equal(currentStudioLocation('/studio', 'tab=sessions'), '/studio?tab=sessions');
    assert.deepEqual(
      planStudioGateNavigation({
        pathname: '/studio',
        search: '?tab=sessions',
        signedIn: false,
        authLoading: false,
        accessState: 'idle',
      }),
      {
        action: 'login',
        href: '/studio/login?returnTo=%2Fstudio%3Ftab%3Dsessions',
      },
    );
    assert.deepEqual(
      planStudioGateNavigation({
        pathname: '/studio/login',
        signedIn: false,
        authLoading: false,
        accessState: 'idle',
      }),
      { action: 'stay' },
    );
    assert.equal(resolveStudioPostLoginPath(null), '/studio');
  });
});

describe('Studio gate and destination wiring', () => {
  it('uses validated return paths and never auto-starts editorial mutations', () => {
    const gate = readFileSync(join(process.cwd(), 'src/components/studio/StudioGate.tsx'), 'utf8');
    const workspace = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewWorkspace.tsx'),
      'utf8',
    );
    const editor = readFileSync(
      join(process.cwd(), 'src/components/studio/GuidedSessionEditor.tsx'),
      'utf8',
    );
    const reviewGate = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewCapabilityGate.tsx'),
      'utf8',
    );
    const creatorGate = readFileSync(
      join(process.cwd(), 'src/components/studio/GuidedSessionCapabilityGate.tsx'),
      'utf8',
    );
    assert.match(gate, /planStudioGateNavigation/);
    assert.match(gate, /redirectHref/);
    assert.doesNotMatch(gate, /router\.replace\(['"]\/studio['"]\)/);
    assert.match(workspace, /fetchContentReviewSession/);
    assert.doesNotMatch(workspace, /startContentReviewSession\([^)]*useEffect/);
    assert.match(editor, /getGuidedSession/);
    assert.match(reviewGate, /unavailableTitle/);
    assert.match(reviewGate, /backToStudio/);
    assert.match(creatorGate, /guidedSessionsTitle/);
    assert.match(creatorGate, /backToStudio/);
    assert.equal(
      validateStudioReturnPath('/studio/content-review/sessions/42'),
      '/studio/content-review/sessions/42',
    );
    assert.equal(
      validateStudioReturnPath('/studio/guided-sessions/17'),
      '/studio/guided-sessions/17',
    );
  });
});
