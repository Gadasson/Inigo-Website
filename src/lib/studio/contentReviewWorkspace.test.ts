import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSessionSafetyResponse } from '@/lib/api/studioContentReviewSafety';
import {
  isContentReviewWorkspaceDirty,
  isSafetyAssignmentDirty,
  isSafetyStepDirty,
  nextSessionConcurrencyToken,
  sessionConcurrencyTokenFromSafety,
} from '@/lib/studio/contentReviewWorkspace';
import { isSafetyAssignmentSelectionDirty } from '@/lib/studio/safetyProfileEditor';

describe('content review workspace dirty flags', () => {
  it('is clean when no step reports unsaved work', () => {
    assert.equal(isContentReviewWorkspaceDirty({}), false);
    assert.equal(
      isContentReviewWorkspaceDirty({ details: false, practice: false, safety: false }),
      false,
    );
  });

  it('includes Practice Safety alongside details and practice flow', () => {
    assert.equal(isContentReviewWorkspaceDirty({ safety: true }), true);
    assert.equal(isContentReviewWorkspaceDirty({ details: true }), true);
    assert.equal(isContentReviewWorkspaceDirty({ practice: true }), true);
    assert.equal(
      isContentReviewWorkspaceDirty({ details: false, practice: false, safety: true }),
      true,
    );
  });

  it('treats assignment selection, removal, and reorder as dirty', () => {
    assert.equal(isSafetyAssignmentDirty([1, 2], [1, 2]), false);
    assert.equal(isSafetyAssignmentSelectionDirty([1, 2], [1, 2]), false);
    assert.equal(isSafetyAssignmentDirty([1, 3], [1, 2]), true);
    assert.equal(isSafetyAssignmentDirty([1], [1, 2]), true);
    assert.equal(isSafetyAssignmentDirty([2, 1], [1, 2]), true);
  });

  it('combines assignment dirty with open profile editor dirty', () => {
    assert.equal(isSafetyStepDirty({ assignmentDirty: false, editorDirty: false }), false);
    assert.equal(isSafetyStepDirty({ assignmentDirty: true, editorDirty: false }), true);
    assert.equal(isSafetyStepDirty({ assignmentDirty: false, editorDirty: true }), true);
    assert.equal(
      isSafetyStepDirty({ assignmentDirty: false, editorDirty: false, editorOpen: true }),
      true,
    );
  });
});

describe('session concurrency vs safety catalog revision', () => {
  it('reads session token from safety concurrency without using catalog_revision', () => {
    assert.equal(
      sessionConcurrencyTokenFromSafety({
        catalog_revision: 99,
        concurrency: { expected_updated_at: '2026-04-01T12:00:00+00:00' },
        updated_at: '2026-04-01T12:00:00+00:00',
      }),
      '2026-04-01T12:00:00+00:00',
    );
    assert.equal(
      sessionConcurrencyTokenFromSafety({
        catalog_revision: 99,
        updated_at: null,
        concurrency: { expected_updated_at: '' },
      }),
      null,
    );
    assert.equal(
      sessionConcurrencyTokenFromSafety({
        catalog_revision: 12,
        updated_at: '2026-04-01T13:00:00+00:00',
      }),
      '2026-04-01T13:00:00+00:00',
    );
  });

  it('keeps the current session token when a safety payload omits concurrency', () => {
    assert.equal(nextSessionConcurrencyToken('token-a', null), 'token-a');
    assert.equal(nextSessionConcurrencyToken('token-a', ''), 'token-a');
    assert.equal(nextSessionConcurrencyToken('token-a', 'token-b'), 'token-b');
  });

  it('parses session concurrency separately from catalog_revision on safety responses', () => {
    const parsed = parseSessionSafetyResponse({
      id: 7,
      session_id: 'gs_7',
      review_status: 'pending_review',
      permissions: {
        can_review: true,
        can_publish: false,
        can_confirm_safety: true,
        can_approve_safety_profiles: false,
        can_edit_safety_drafts: false,
        permitted_actions: {
          assign_safety_profiles: true,
          confirm_safety_review: true,
        },
      },
      safety_review_state: 'reviewed',
      safety_reviewed_at: '2026-04-01T12:30:00+00:00',
      safety_reviewed_by_id: 3,
      assignments: [
        {
          profile_id: 3,
          profile_code: 'calm',
          sort_order: 0,
          has_public_approved_version: true,
          approved_title_en: 'Calm',
          approved_title_he: 'רגוע',
        },
      ],
      catalog_revision: 12,
      updated_at: '2026-04-01T12:30:00+00:00',
      concurrency: {
        expected_updated_at: '2026-04-01T12:30:00+00:00',
        token_field: 'expected_updated_at',
      },
      readiness: {
        overall_state: 'ready',
        editorial_ready: true,
        publish_ready: false,
        sections: {},
        blocking_issues: [],
        warning_issues: [],
        info_issues: [],
      },
    });

    assert.equal(parsed.catalog_revision, 12);
    assert.equal(parsed.updated_at, '2026-04-01T12:30:00+00:00');
    assert.equal(parsed.concurrency.expected_updated_at, '2026-04-01T12:30:00+00:00');
    assert.equal(
      sessionConcurrencyTokenFromSafety(parsed),
      '2026-04-01T12:30:00+00:00',
    );
  });

  it('tolerates older safety payloads that omit session concurrency fields', () => {
    const parsed = parseSessionSafetyResponse({
      id: 7,
      session_id: 'gs_7',
      review_status: 'pending_review',
      permissions: {},
      safety_review_state: 'unreviewed',
      assignments: [],
      catalog_revision: 4,
      readiness: {
        overall_state: 'blocked',
        editorial_ready: false,
        publish_ready: false,
        sections: {},
        blocking_issues: [],
        warning_issues: [],
        info_issues: [],
      },
    });
    assert.equal(parsed.catalog_revision, 4);
    assert.equal(parsed.updated_at, null);
    assert.equal(parsed.concurrency.expected_updated_at, '');
    assert.equal(sessionConcurrencyTokenFromSafety(parsed), null);
    assert.equal(nextSessionConcurrencyToken('keep-me', sessionConcurrencyTokenFromSafety(parsed)), 'keep-me');
  });
});

describe('workspace integration wiring', () => {
  it('registers safety dirty and syncs session concurrency from safety mutations', () => {
    const workspaceSource = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewWorkspace.tsx'),
      'utf8',
    );
    assert.match(workspaceSource, /dirtySafety/);
    assert.match(workspaceSource, /registerDirty=\{setDirtySafety\}/);
    assert.match(workspaceSource, /nextSessionConcurrencyToken/);
    assert.match(workspaceSource, /applySafetyUpdated/);
    assert.match(workspaceSource, /beforeunload/);
    assert.match(workspaceSource, /requestLeaveWorkspace/);
    assert.match(workspaceSource, /ContentReviewMediaPreview/);
    assert.match(
      workspaceSource,
      /Keep editors mounted so unsaved work survives step changes/,
    );

    const safetySource = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewSafetyStep.tsx'),
      'utf8',
    );
    assert.match(safetySource, /registerDirty/);
    assert.match(safetySource, /editorDirty/);
    assert.match(safetySource, /sessionConcurrencyTokenFromSafety/);
    assert.match(safetySource, /isSafetyAssignmentSelectionDirty/);

    const editorSource = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/SafetyProfileEditorDialog.tsx'),
      'utf8',
    );
    assert.match(editorSource, /registerDirty/);
  });

  it('keeps media preview mounted outside step-gated content', () => {
    const workspaceSource = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewWorkspace.tsx'),
      'utf8',
    );
    const mediaIndex = workspaceSource.indexOf('<ContentReviewMediaPreview');
    const detailsHidden = workspaceSource.indexOf("hidden={step !== 'details'}");
    assert.ok(mediaIndex > 0);
    assert.ok(detailsHidden > mediaIndex);
  });
});
