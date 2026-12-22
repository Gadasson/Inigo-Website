import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildContentReviewPublishBody,
  parseContentReviewApiFailure,
  parseContentReviewPublication,
  parseContentReviewReadiness,
  parseContentReviewSessionDetail,
  type ContentReviewSessionDetail,
} from '@/lib/api/studioContentReview';
import { StudioApiError } from '@/lib/api/studioApiClient';
import {
  CONTENT_REVIEW_PUBLICATION_ERROR_CODES,
  blockingPublicationReasons,
  buildPublishGate,
  canPublishFromPermissions,
  hasPhase4APublicationContract,
  hasUnresolvedPublicationWork,
  isAlreadyLiveSession,
  isLifecycleAmbiguous,
  isSuccessfulPublication,
  publicationContractFromDetail,
  publicationErrorMessageKey,
  publicationFingerprint,
  publicationTokens,
  recommendationIssues,
  shouldReconcileUncertainPublish,
  shouldResetConfirmation,
  unsavedPublicationSections,
} from '@/lib/studio/contentReviewPublication';

const TOKEN = '2026-12-22T00:11:22.123456+00:00';

function phase4Publication(overrides: Record<string, unknown> = {}) {
  return {
    status: 'available',
    is_available: false,
    published_at: null,
    created_at: '2026-12-21T18:00:00.000000+00:00',
    updated_at: TOKEN,
    review_status: 'pending_review',
    human_confirmation_required: true,
    confirmation_field: 'content_review_confirmed',
    permitted: true,
    technically_ready: true,
    lifecycle_eligible: true,
    can_publish_now: true,
    concurrency: {
      expected_updated_at: TOKEN,
      expected_catalog_revision: 12,
    },
    approval: null,
    blocking_reasons: [],
    submitted_for_review_at: '2026-12-21T18:04:11.000000+00:00',
    ...overrides,
  };
}

function permissions(overrides: Record<string, unknown> = {}) {
  return {
    can_review: true,
    can_publish: true,
    can_confirm_safety: true,
    can_approve_safety_profiles: false,
    can_edit_safety_drafts: false,
    permitted_actions: {
      view_queue: true,
      view_detail: true,
      view_readiness: true,
      publish: true,
      confirm_safety_review: true,
      assign_safety_profiles: true,
      view_safety_library: true,
      view_safety_drafts: false,
      edit_safety_drafts: false,
      approve_safety_profiles: false,
      manage_safety_profiles: false,
      edit_practice_flow: true,
      edit_editorial_metadata: true,
      return_to_creator: false,
    },
    ...overrides,
  };
}

function detailFixture(
  publication: Record<string, unknown> = phase4Publication(),
  extra: Record<string, unknown> = {},
): ContentReviewSessionDetail {
  return parseContentReviewSessionDetail(
    {
      id: 42,
      session_id: 'cr-pub-pending',
      review_status: extra.review_status ?? 'pending_review',
      permissions: extra.permissions ?? permissions(),
      creator: { user_id: 3, username: 'alex', email: null, display_name: 'Alex' },
      creator_metadata: {
        title: 'Publication Draft',
        description: 'A calm practice',
        duration: '0:10:00',
        duration_minutes: 10,
        duration_seconds: 600,
        language: 'en',
      },
      editorial_metadata: { access_tier: 'free', is_new: true, owner_user_id: 3 },
      taxonomy: {
        primary_category: 'breathing',
        category: 'calm',
        sub_category_codes: [],
        library_topic_codes: [],
        internal_classification_codes: [],
      },
      media: {
        has_audio: true,
        has_video: false,
        audio_url: 'https://cdn.example.com/audio.mp3',
      },
      safety: {
        safety_review_state: 'reviewed',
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
      },
      practice_flow: {
        flow_curation_state: 'suitable',
        flow_eligible: true,
        flow_roles: ['opening'],
        energy_direction: 'lowering',
        intensity: 'gentle',
      },
      publication,
      readiness: extra.readiness ?? {
        ready_to_publish: true,
        editorial_ready: true,
        lifecycle_eligible_for_initial_publication: true,
        eligible_for_initial_publication: true,
        overall_state: 'ready',
        safety_enforcement_enabled: true,
        blocking_issue_count: 0,
        sections: {
          taxonomy: {
            key: 'taxonomy',
            state: 'warning',
            issues: [
              {
                code: 'no_sub_categories',
                severity: 'recommendation',
                message: 'Adding sub-categories is recommended.',
              },
            ],
            details: {},
          },
        },
        publication,
      },
      review_scope: { kind: 'initial_publication', note: null },
      ...extra,
    },
    42,
  );
}

const cleanWorkspace = {
  dirtyDetails: false,
  dirtyPractice: false,
  dirtySafety: false,
  savingDetails: false,
  savingPractice: false,
  savingSafety: false,
  conflictDetails: false,
  conflictPractice: false,
  conflictSafety: false,
};

describe('Phase 4A publication contract parsing', () => {
  it('detects a complete Phase 4A publication contract', () => {
    const parsed = parseContentReviewPublication(phase4Publication());
    assert.equal(hasPhase4APublicationContract(parsed), true);
    assert.equal(parsed.can_publish_now, true);
    assert.equal(parsed.concurrency?.expected_updated_at, TOKEN);
    assert.equal(parsed.concurrency?.expected_catalog_revision, 12);
  });

  it('keeps older backends without Phase 4A fields unsupported', () => {
    const parsed = parseContentReviewPublication({
      status: 'available',
      is_available: false,
      published_at: null,
      updated_at: TOKEN,
      review_status: 'pending_review',
    });
    assert.equal(hasPhase4APublicationContract(parsed), false);
    assert.equal(parsed.can_publish_now, null);
    const detail = detailFixture({
      status: 'available',
      is_available: false,
      published_at: null,
      updated_at: TOKEN,
      review_status: 'pending_review',
    });
    const gate = buildPublishGate({
      contract: publicationContractFromDetail(detail),
      permissions: detail.permissions,
      confirmed: true,
      workspace: cleanWorkspace,
      publishing: false,
    });
    assert.equal(gate.supported, false);
    assert.equal(gate.enabled, false);
  });

  it('does not treat Phase 1 readiness booleans as Phase 4A eligibility', () => {
    const readiness = parseContentReviewReadiness({
      ready_to_publish: true,
      editorial_ready: true,
      lifecycle_eligible_for_initial_publication: true,
      eligible_for_initial_publication: true,
      overall_state: 'ready',
      sections: {},
    });
    assert.equal(readiness.publication, null);
    assert.equal(hasPhase4APublicationContract(readiness.publication), false);
  });
});

describe('publication permissions and eligibility', () => {
  it('blocks reviewers without publication permission', () => {
    const detail = detailFixture(phase4Publication({ permitted: false, can_publish_now: false }), {
      permissions: permissions({
        can_publish: false,
        permitted_actions: { ...permissions().permitted_actions, publish: false },
      }),
    });
    assert.equal(canPublishFromPermissions(detail.permissions, detail.publication), false);
    const gate = buildPublishGate({
      contract: detail.publication,
      permissions: detail.permissions,
      confirmed: true,
      workspace: cleanWorkspace,
      publishing: false,
    });
    assert.equal(gate.enabled, false);
  });

  it('allows publisher-only accounts when the server says can_publish_now', () => {
    const detail = detailFixture(phase4Publication(), {
      permissions: permissions({
        can_review: false,
        can_publish: true,
        permitted_actions: {
          ...permissions().permitted_actions,
          publish: true,
          edit_editorial_metadata: false,
          edit_practice_flow: false,
        },
      }),
    });
    const gate = buildPublishGate({
      contract: detail.publication,
      permissions: detail.permissions,
      confirmed: true,
      workspace: cleanWorkspace,
      publishing: false,
    });
    assert.equal(gate.permitted, true);
    assert.equal(gate.enabled, true);
  });

  it('separates technical readiness from lifecycle eligibility', () => {
    const technicallyReady = parseContentReviewPublication(
      phase4Publication({
        technically_ready: true,
        lifecycle_eligible: false,
        can_publish_now: false,
        blocking_reasons: [
          {
            code: 'lifecycle_not_eligible',
            severity: 'blocking',
            message: 'Offline restoration is not allowed.',
          },
        ],
      }),
    );
    assert.equal(technicallyReady.technically_ready, true);
    assert.equal(technicallyReady.lifecycle_eligible, false);
    assert.equal(technicallyReady.can_publish_now, false);
  });

  it('treats ambiguous historical sessions as non-publishable', () => {
    const contract = parseContentReviewPublication(
      phase4Publication({
        lifecycle_eligible: false,
        can_publish_now: false,
        blocking_reasons: [
          {
            code: 'lifecycle_ambiguous',
            severity: 'blocking',
            message: 'Historical row needs admin verification.',
          },
        ],
      }),
    );
    assert.equal(isLifecycleAmbiguous(contract), true);
    const gate = buildPublishGate({
      contract,
      permissions: permissions() as never,
      confirmed: true,
      workspace: cleanWorkspace,
      publishing: false,
    });
    assert.equal(gate.enabled, false);
  });
});

describe('human confirmation and unsaved work', () => {
  it('requires explicit human confirmation', () => {
    const detail = detailFixture();
    const gate = buildPublishGate({
      contract: detail.publication,
      permissions: detail.permissions,
      confirmed: false,
      workspace: cleanWorkspace,
      publishing: false,
    });
    assert.equal(gate.canPublishNow, true);
    assert.equal(gate.enabled, false);
  });

  it('resets confirmation when publication tokens or reviewed data change', () => {
    const detail = detailFixture();
    const first = publicationFingerprint({
      sessionId: 42,
      contract: detail.publication,
      detail,
    });
    const changed = detailFixture(
      phase4Publication({
        concurrency: {
          expected_updated_at: '2026-12-22T00:15:00.000000+00:00',
          expected_catalog_revision: 13,
        },
      }),
    );
    const second = publicationFingerprint({
      sessionId: 42,
      contract: changed.publication,
      detail: changed,
    });
    assert.equal(
      shouldResetConfirmation({ previousFingerprint: first, nextFingerprint: second }),
      true,
    );
    assert.equal(
      shouldResetConfirmation({
        previousFingerprint: first,
        nextFingerprint: first,
        conflict: true,
      }),
      true,
    );
  });

  it('blocks publication for unsaved metadata, flow, and safety work', () => {
    assert.deepEqual(
      unsavedPublicationSections({ ...cleanWorkspace, dirtyDetails: true }),
      ['details'],
    );
    assert.deepEqual(
      unsavedPublicationSections({ ...cleanWorkspace, dirtyPractice: true }),
      ['practice'],
    );
    assert.deepEqual(
      unsavedPublicationSections({ ...cleanWorkspace, dirtySafety: true }),
      ['safety'],
    );
    assert.equal(
      hasUnresolvedPublicationWork({ ...cleanWorkspace, savingSafety: true }),
      true,
    );
    const detail = detailFixture();
    const gate = buildPublishGate({
      contract: detail.publication,
      permissions: detail.permissions,
      confirmed: true,
      workspace: { ...cleanWorkspace, dirtyDetails: true },
      publishing: false,
    });
    assert.equal(gate.enabled, false);
  });

  it('blocks publication while workspace publication state is pending', () => {
    const detail = detailFixture();
    const gate = buildPublishGate({
      contract: detail.publication,
      permissions: detail.permissions,
      confirmed: true,
      workspace: { ...cleanWorkspace, publicationStatePending: true },
      publishing: false,
    });
    assert.equal(gate.enabled, false);
  });

  it('requires both concurrency tokens', () => {
    const missingUpdated = parseContentReviewPublication(
      phase4Publication({
        concurrency: { expected_updated_at: '', expected_catalog_revision: 12 },
      }),
    );
    const missingRevision = parseContentReviewPublication(
      phase4Publication({
        concurrency: { expected_updated_at: TOKEN, expected_catalog_revision: null },
      }),
    );
    assert.equal(publicationTokens(missingUpdated), null);
    assert.equal(publicationTokens(missingRevision), null);
    const detail = detailFixture();
    const gate = buildPublishGate({
      contract: missingRevision,
      permissions: detail.permissions,
      confirmed: true,
      workspace: cleanWorkspace,
      publishing: false,
    });
    assert.equal(gate.tokensPresent, false);
    assert.equal(gate.enabled, false);
  });
});

describe('publication request, success, and errors', () => {
  it('sends the exact publication payload and does not reformat timestamps', () => {
    assert.deepEqual(
      buildContentReviewPublishBody({
        expected_updated_at: TOKEN,
        expected_catalog_revision: 12,
      }),
      {
        expected_updated_at: TOKEN,
        expected_catalog_revision: 12,
        content_review_confirmed: true,
      },
    );
  });

  it('treats duplicate in-flight publication as disabled', () => {
    const detail = detailFixture();
    const gate = buildPublishGate({
      contract: detail.publication,
      permissions: detail.permissions,
      confirmed: true,
      workspace: cleanWorkspace,
      publishing: true,
    });
    assert.equal(gate.enabled, false);
  });

  it('accepts a live 200 payload as successful publication', () => {
    const published = detailFixture(
      phase4Publication({
        is_available: true,
        published_at: '2026-12-22T00:12:01.000000+00:00',
        review_status: 'live',
        can_publish_now: false,
        lifecycle_eligible: false,
        approval: {
          kind: 'initial_publication',
          source: 'studio_content_review',
          reviewer_user_id: 9,
          reviewer_display_name: 'Noa Levi',
          confirmed_at: '2026-12-22T00:12:01.000000+00:00',
          published_at: '2026-12-22T00:12:01.000000+00:00',
          reviewed_updated_at: TOKEN,
          catalog_revision: 12,
          snapshot: { title: 'should not be required for UI' },
        },
      }),
      { review_status: 'live' },
    );
    assert.equal(isSuccessfulPublication(published), true);
    assert.equal(isAlreadyLiveSession(published), true);
    assert.equal(published.publication.approval?.reviewer_user_id, 9);
    assert.equal(published.publication.approval?.reviewer_display_name, 'Noa Levi');
  });

  it('maps all documented Phase 4A errors', () => {
    for (const code of CONTENT_REVIEW_PUBLICATION_ERROR_CODES) {
      const failure = parseContentReviewApiFailure(
        new StudioApiError('failed', code.startsWith('lifecycle') || code.includes('published') || code.includes('stale') || code.includes('safety_guidance') ? 409 : code === 'permission_denied' ? 403 : code === 'not_found' ? 404 : 400, {
          error: 'failed',
          code,
          issues: [{ code: 'media_required', severity: 'blocking', message: 'Need media' }],
          readiness: { overall_state: 'blocked', sections: {} },
        }),
      );
      assert.equal(failure.code, code);
      assert.equal(publicationErrorMessageKey(code), `publication.errors.${code}`);
      assert.equal(failure.issues[0]?.code, 'media_required');
      assert.equal(failure.readiness?.overall_state, 'blocked');
    }
  });

  it('handles already-published, stale revision, and safety conflicts', () => {
    const published = detailFixture(
      phase4Publication({
        is_available: true,
        published_at: '2026-12-22T00:12:01.000000+00:00',
        can_publish_now: false,
        approval: {
          kind: 'initial_publication',
          source: 'studio_content_review',
          reviewer_user_id: 9,
          confirmed_at: TOKEN,
          published_at: TOKEN,
        },
      }),
      { review_status: 'live' },
    );
    assert.equal(isAlreadyLiveSession(published), true);
    assert.equal(
      publicationErrorMessageKey('already_published'),
      'publication.errors.already_published',
    );
    assert.equal(
      shouldResetConfirmation({
        previousFingerprint: 'a',
        nextFingerprint: 'a',
        conflict: true,
      }),
      true,
    );
    assert.equal(publicationErrorMessageKey('stale_session_revision').includes('stale'), true);
    assert.equal(
      publicationErrorMessageKey('safety_guidance_changed').includes('safety_guidance'),
      true,
    );
  });

  it('reconciles network timeouts before another publication attempt', () => {
    assert.equal(shouldReconcileUncertainPublish(new TypeError('Failed to fetch')), true);
    assert.equal(
      shouldReconcileUncertainPublish(new StudioApiError('nope', 409, { code: 'already_published' })),
      false,
    );
  });

  it('keeps taxonomy recommendations out of publication blockers', () => {
    const detail = detailFixture();
    const blockers = blockingPublicationReasons(detail.publication);
    assert.equal(
      blockers.some((reason) => reason.code === 'no_sub_categories'),
      false,
    );
    assert.equal(
      recommendationIssues(detail.readiness).some((issue) => issue.code === 'no_sub_categories'),
      true,
    );
  });
});

describe('publication workspace wiring', () => {
  it('publishes from the summary step and refreshes queue navigation', () => {
    const workspace = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewWorkspace.tsx'),
      'utf8',
    );
    const summary = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewSummaryStep.tsx'),
      'utf8',
    );
    const success = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewPublishSuccess.tsx'),
      'utf8',
    );
    assert.match(workspace, /publishContentReviewSession/);
    assert.match(workspace, /publishingLock/);
    assert.match(workspace, /refreshPublicationState/);
    assert.match(workspace, /ContentReviewSummaryStep/);
    assert.match(workspace, /ContentReviewPublishSuccess/);
    assert.match(workspace, /registerBusy=\{setSavingDetails\}/);
    assert.match(workspace, /registerConflict=\{setConflictSafety\}/);
    assert.match(summary, /publication\.confirmLabel/);
    assert.match(workspace, /failure\.issues/);
    assert.match(workspace, /publishIssues/);
    assert.match(workspace, /resolveContentReviewReturnTo/);
    assert.match(summary, /checked=\{confirmed\}/);
    assert.match(summary, /can_publish_now|canPublishNow|gate\.enabled/);
    assert.match(success, /publication\.backToReview/);
    assert.match(success, /CONTENT_MANAGEMENT_HREF/);
    assert.doesNotMatch(summary, /StudioConfirmDialog/);
    assert.doesNotMatch(summary, /approvalReviewerId|reviewer_user_id/);
    assert.doesNotMatch(success, /approvalReviewerId|reviewer_user_id/);
    assert.match(summary, /publicationReviewerLabel\(contract\.approval/);
    assert.match(success, /publicationReviewerLabel\(contract\.approval/);
    assert.match(summary, /publication.approvedBy/);
    assert.match(success, /publication.approvedBy/);
  });
});
