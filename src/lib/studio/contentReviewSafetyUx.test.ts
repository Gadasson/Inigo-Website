import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  parseSafetyAssignment,
  parseSafetyAssignments,
} from '@/lib/api/studioContentReview';
import { parseSessionSafetyResponse } from '@/lib/api/studioContentReviewSafety';
import { assignmentTitle } from '@/lib/studio/safetyProfileEditor';
import {
  assignmentNeedsAuthoritativeRefresh,
  assignmentsNeedAuthoritativeRefresh,
  mergeAssignmentTitles,
  safetyAssignmentApproval,
  safetyAssignmentsArePublishable,
  safetyReviewIsConfirmed,
  safetyStepUxState,
  selectedAssignmentsApproval,
} from '@/lib/studio/contentReviewSafetyUx';

const approved = {
  profile_id: 3,
  profile_code: 'guided_gentle_mantra',
  sort_order: 0,
  has_public_approved_version: true as boolean | null,
  approved_title_en: 'Gentle mantra',
  approved_title_he: 'מנטרה עדינה',
};

describe('safety assignment approval contract', () => {
  it('keeps missing has_public_approved_version unknown instead of false', () => {
    const parsed = parseSafetyAssignment({
      profile_id: 8,
      profile_code: 'guided_gentle_mantra',
      sort_order: 0,
      approved_title_en: 'Gentle mantra',
      approved_title_he: 'מנטרה עדינה',
    });
    assert.equal(parsed?.has_public_approved_version, null);
    assert.equal(safetyAssignmentApproval(parsed?.has_public_approved_version), 'unknown');
  });

  it('preserves explicit approved and unapproved values', () => {
    assert.equal(
      parseSafetyAssignment({
        profile_id: 1,
        has_public_approved_version: true,
      })?.has_public_approved_version,
      true,
    );
    assert.equal(
      parseSafetyAssignment({
        profile_id: 2,
        has_public_approved_version: false,
      })?.has_public_approved_version,
      false,
    );
    assert.equal(safetyAssignmentApproval(true), 'approved');
    assert.equal(safetyAssignmentApproval(false), 'unapproved');
  });

  it('reads nested session safety payloads without fabricating approval', () => {
    const parsed = parseSessionSafetyResponse({
      id: 7,
      session_id: 'gs_7',
      review_status: 'pending_review',
      permissions: {},
      safety: {
        safety_review_state: 'reviewed',
        safety_reviewed_at: '2026-12-25T08:00:00+00:00',
        assignments: [
          {
            profile_id: 8,
            profile_code: 'guided_gentle_mantra',
            sort_order: 0,
          },
        ],
      },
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
    assert.equal(parsed.safety_review_state, 'reviewed');
    assert.equal(parsed.assignments[0]?.has_public_approved_version, null);
    assert.equal(safetyAssignmentsArePublishable(parsed.assignments), false);
  });
});

describe('human-readable assignment titles', () => {
  it('prefers the current Studio language and falls back to the other title', () => {
    assert.equal(assignmentTitle(approved, 'he'), 'מנטרה עדינה');
    assert.equal(assignmentTitle(approved, 'en'), 'Gentle mantra');
    assert.equal(
      assignmentTitle({ ...approved, approved_title_he: null }, 'he'),
      'Gentle mantra',
    );
  });

  it('does not use a raw profile code as the primary title', () => {
    assert.equal(
      assignmentTitle(
        {
          approved_title_en: null,
          approved_title_he: null,
          profile_code: 'guided_gentle_mantra',
        },
        'he',
      ),
      '',
    );
    assert.equal(
      assignmentNeedsAuthoritativeRefresh(
        {
          ...approved,
          approved_title_en: null,
          approved_title_he: null,
        },
        'he',
      ),
      true,
    );
  });

  it('fills missing titles from profile content without changing approval', () => {
    const merged = mergeAssignmentTitles(
      {
        ...approved,
        has_public_approved_version: null,
        approved_title_en: null,
        approved_title_he: null,
      },
      { title_en: 'Gentle mantra', title_he: 'מנטרה עדינה' },
    );
    assert.equal(merged.approved_title_he, 'מנטרה עדינה');
    assert.equal(merged.has_public_approved_version, null);
  });
});

describe('safety step UX states', () => {
  it('asks for guidance when nothing is assigned', () => {
    assert.equal(
      safetyStepUxState({
        pendingOnly: true,
        resolving: false,
        resolveFailed: false,
        selectedCount: 0,
        dirty: false,
        safetyState: 'unreviewed',
        approval: 'unknown',
      }),
      'no_assignment',
    );
  });

  it('requires saving unsaved assignment changes before confirmation', () => {
    assert.equal(
      safetyStepUxState({
        pendingOnly: true,
        resolving: false,
        resolveFailed: false,
        selectedCount: 1,
        dirty: true,
        safetyState: 'reviewed',
        approval: 'approved',
      }),
      'unsaved_changes',
    );
  });

  it('asks for explicit confirmation after a valid save', () => {
    assert.equal(
      safetyStepUxState({
        pendingOnly: true,
        resolving: false,
        resolveFailed: false,
        selectedCount: 1,
        dirty: false,
        safetyState: 'unreviewed',
        approval: 'approved',
      }),
      'awaiting_confirmation',
    );
  });

  it('shows a completed state only when confirmation and approval are both known', () => {
    assert.equal(
      safetyStepUxState({
        pendingOnly: true,
        resolving: false,
        resolveFailed: false,
        selectedCount: 1,
        dirty: false,
        safetyState: 'reviewed',
        approval: 'approved',
      }),
      'complete',
    );
    assert.equal(safetyReviewIsConfirmed('confirmed'), true);
  });

  it('does not treat missing approval as success or as an unapproved error', () => {
    const assignments = parseSafetyAssignments([
      {
        profile_id: 8,
        profile_code: 'guided_gentle_mantra',
        sort_order: 0,
        approved_title_he: 'מנטרה עדינה',
      },
    ]);
    assert.equal(selectedAssignmentsApproval(assignments), 'unknown');
    assert.equal(assignmentsNeedAuthoritativeRefresh(assignments, 'he'), true);
    assert.equal(
      safetyStepUxState({
        pendingOnly: true,
        resolving: false,
        resolveFailed: false,
        selectedCount: 1,
        dirty: false,
        safetyState: 'reviewed',
        approval: selectedAssignmentsApproval(assignments),
      }),
      'unknown_approval',
    );
    assert.equal(safetyAssignmentsArePublishable(assignments), false);
  });

  it('explains an explicit unapproved assignment', () => {
    assert.equal(
      safetyStepUxState({
        pendingOnly: true,
        resolving: false,
        resolveFailed: false,
        selectedCount: 1,
        dirty: false,
        safetyState: 'reviewed',
        approval: 'unapproved',
      }),
      'invalid_assignment',
    );
  });

  it('keeps unresolved safety information from looking publishable', () => {
    assert.equal(safetyAssignmentsArePublishable([approved]), true);
    assert.equal(
      safetyAssignmentsArePublishable([{ ...approved, has_public_approved_version: null }]),
      false,
    );
    assert.equal(
      safetyAssignmentsArePublishable([{ ...approved, has_public_approved_version: false }]),
      false,
    );
  });
});

describe('safety step copy and wiring', () => {
  it('uses the simplified Hebrew labels and resolves incomplete payloads from session safety', () => {
    const he = JSON.parse(
      readFileSync(join(process.cwd(), 'messages/studio.he.json'), 'utf8'),
    ) as { contentReview: { safety: Record<string, string> } };
    assert.equal(he.contentReview.safety.reviewComplete, 'בדיקת הבטיחות הושלמה');
    assert.equal(he.contentReview.safety.chooseGuidance, 'בחירת הנחיות בטיחות');
    assert.equal(he.contentReview.safety.addGuidance, 'הוספת הנחיות בטיחות');
    assert.equal(he.contentReview.safety.saveChanges, 'שמירת שינויים');
    assert.equal(he.contentReview.safety.confirmReview, 'אישור בדיקת בטיחות');

    const stepSource = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewSafetyStep.tsx'),
      'utf8',
    );
    assert.match(stepSource, /fetchSessionSafety/);
    assert.match(stepSource, /hydrateFromAuthoritativeSafety/);
    assert.match(stepSource, /reviewComplete/);
    assert.match(stepSource, /viewGuidance/);
    assert.doesNotMatch(stepSource, /has_public_approved_version: true,\n          approved_title_en: null/);
    assert.equal(stepSource.includes("t('safety.openPicker')"), false);
    assert.equal(stepSource.includes("t('safety.saveAssignments')"), false);
  });
});
