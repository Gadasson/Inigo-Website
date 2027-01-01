import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  isCurrentGuidedSessionListResponse,
  resolveGuidedSessionLibraryScope,
  shouldShowGuidedSessionsForScope,
} from '@/lib/studio/guidedSessionLibraryScope';
import type { GuidedSessionOnBehalfListScope } from '@/lib/api/studioGuidedSessionOnBehalf';

const SCOPES: GuidedSessionOnBehalfListScope[] = ['mine', 'created_on_behalf', 'platform'];

describe('Guided Session library scope consistency', () => {
  it('restores the saved delegated scope after navigation remount without exposing the old mine result', () => {
    const resolvedScope = resolveGuidedSessionLibraryScope('created_on_behalf', SCOPES, 'mine');
    const activeKey = `operator:${resolvedScope}`;
    assert.equal(resolvedScope, 'created_on_behalf');
    assert.equal(shouldShowGuidedSessionsForScope('operator:mine', activeKey, true), false);
    assert.equal(shouldShowGuidedSessionsForScope(activeKey, activeKey, true), true);
    assert.equal(shouldShowGuidedSessionsForScope('operator:mine', activeKey, false), false);
  });

  it('retains all three scopes and safely falls back only when saved scope is unavailable', () => {
    for (const scope of SCOPES) {
      assert.equal(resolveGuidedSessionLibraryScope(scope, SCOPES, 'mine'), scope);
    }
    assert.equal(resolveGuidedSessionLibraryScope('platform', ['mine', 'created_on_behalf'], 'created_on_behalf'), 'created_on_behalf');
  });

  it('rejects out-of-order responses during rapid switching, including a late earlier request', () => {
    const firstRequest = { requestId: 1, latestRequestId: 2, requestScopeKey: 'user:mine', activeScopeKey: 'user:created_on_behalf' };
    const secondRequest = { requestId: 2, latestRequestId: 2, requestScopeKey: 'user:created_on_behalf', activeScopeKey: 'user:created_on_behalf' };
    assert.equal(isCurrentGuidedSessionListResponse(firstRequest), false);
    assert.equal(isCurrentGuidedSessionListResponse(secondRequest), true);
    assert.equal(isCurrentGuidedSessionListResponse({ ...firstRequest, latestRequestId: 3, activeScopeKey: 'user:platform' }), false);
  });

  it('wires resolved scope, scope-tagged rendering and request guards through the workspace', () => {
    const workspace = readFileSync(join(process.cwd(), 'src/components/studio/MyGuidedSessions.tsx'), 'utf8');
    assert.match(workspace, /if \(!active \|\| !user \|\| !canLoadSessions \|\| !scopeResolved\) return/);
    assert.match(workspace, /setSessionsScopeKey\(requestScopeKey\)/);
    assert.match(workspace, /shouldShowGuidedSessionsForScope\(/);
    assert.match(workspace, /visibleSessions\.filter\(/);
    assert.match(workspace, /visibleSessions\.length/);
  });
});
