import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseContentReviewSessionDetail } from '@/lib/api/studioContentReview';
import { parsePracticeFlowResponse } from '@/lib/api/studioContentReviewEditorial';
import {
  buildPracticeFlowPatch,
  buildPracticeFlowReconfirmationPatch,
  formFromPracticeFlowSnapshot,
} from '@/lib/studio/contentReviewPracticeFlowEditor';
import {
  mergePracticeFlowPublication,
  mergePracticeFlowSavedDetail,
  practiceFlowResponseIsAuthoritative,
  practiceFlowSaveFollowUp,
  shouldApplyWorkspaceRefresh,
} from '@/lib/studio/contentReviewPracticeFlowWorkspace';
import { buildPublishGate } from '@/lib/studio/contentReviewPublication';

const TOKEN = '2026-12-22T00:11:22.123456+00:00';
const NEXT_TOKEN = '2026-12-22T00:12:00.000000+00:00';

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
      start_review: true,
      request_changes: true,
      reject: true,
      add_note: true,
    },
    ...overrides,
  };
}

function publicationContract(overrides: Record<string, unknown> = {}) {
  return {
    human_confirmation_required: true,
    confirmation_field: 'content_review_confirmed',
    permitted: true,
    technically_ready: true,
    lifecycle_eligible: true,
    can_publish_now: true,
    concurrency: {
      expected_updated_at: NEXT_TOKEN,
      expected_catalog_revision: 13,
    },
    approval: null,
    blocking_reasons: [],
    ...overrides,
  };
}

function fullReadiness(publication = publicationContract()) {
  return {
    ready_to_publish: true,
    editorial_ready: true,
    lifecycle_eligible_for_initial_publication: true,
    eligible_for_initial_publication: true,
    overall_state: 'ready',
    review_status: 'pending_review',
    editorial_status: 'in_review',
    safety_enforcement_enabled: false,
    blocking_issue_count: 0,
    blocking_issues: [],
    editorial_blocking_issues: [],
    lifecycle_blocking_issues: [],
    sections: {
      practice_flow: { key: 'practice_flow', state: 'ready', issues: [], details: {} },
    },
    legacy_publish_ready_codes: [],
    practice_flow_section: {
      key: 'practice_flow',
      state: 'ready',
      issues: [],
      details: {},
    },
    publication,
  };
}

function editorial(overrides: Record<string, unknown> = {}) {
  return {
    editorial_status: 'in_review',
    review_round: 1,
    original_submitted_at: TOKEN,
    latest_submitted_at: TOKEN,
    review_started_at: TOKEN,
    last_reviewer_user_id: 12,
    last_reviewer_display_name: 'Ada',
    flow_reconfirmation_required: false,
    creator_feedback: null,
    permitted_actions: {
      start_review: false,
      request_changes: true,
      reject: false,
      publish: true,
      add_note: true,
      edit_editorial_metadata: true,
    },
    ...overrides,
  };
}

function completeFlowPayload(overrides: Record<string, unknown> = {}) {
  const publication = publicationContract(
    (overrides.publication as Record<string, unknown> | undefined) ?? {},
  );
  return {
    id: 42,
    session_id: 'cr-pub-pending',
    review_status: 'pending_review',
    editorial_status: 'in_review',
    editorial: editorial(),
    permitted_actions: {
      start_review: false,
      request_changes: true,
      reject: false,
      publish: true,
      add_note: true,
      edit_editorial_metadata: true,
    },
    permissions: permissions(),
    decision: 'suitable',
    values: {
      flow_curation_state: 'suitable',
      flow_eligible: true,
      flow_roles: ['opening'],
      energy_direction: 'lowering',
      intensity: 'gentle',
      recommended_next_categories: ['calm'],
      avoid_after_categories: [],
      recommended_next_session_ids: ['gs_2'],
    },
    derived: {
      flow_eligible: true,
      suitable_for_flows: true,
      explicit_decision: true,
    },
    concurrency: { expected_updated_at: NEXT_TOKEN, token_field: 'expected_updated_at' },
    ...overrides,
    publication,
    readiness: fullReadiness(publication),
  };
}

function legacyFlowPayload() {
  return {
    id: 42,
    session_id: 'cr-pub-pending',
    review_status: 'pending_review',
    permissions: permissions(),
    decision: 'suitable',
    values: {
      flow_curation_state: 'suitable',
      flow_eligible: true,
      flow_roles: ['opening'],
      energy_direction: 'lowering',
      intensity: 'gentle',
      recommended_next_categories: [],
      avoid_after_categories: [],
      recommended_next_session_ids: [],
    },
    concurrency: { expected_updated_at: NEXT_TOKEN, token_field: 'expected_updated_at' },
    readiness: { ready_to_publish: false },
  };
}

function currentDetail() {
  return parseContentReviewSessionDetail(
    {
      id: 42,
      session_id: 'cr-pub-pending',
      review_status: 'pending_review',
      editorial_status: 'pending_review',
      editorial: editorial({
        editorial_status: 'pending_review',
        flow_reconfirmation_required: true,
        permitted_actions: {
          start_review: true,
          request_changes: false,
          reject: false,
          publish: false,
          add_note: true,
          edit_editorial_metadata: true,
        },
      }),
      permissions: permissions({
        permitted_actions: {
          ...permissions().permitted_actions,
          publish: false,
          start_review: true,
          request_changes: false,
        },
      }),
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
        assignments: [],
        catalog_revision: 12,
      },
      practice_flow: {
        flow_curation_state: 'unchecked',
        flow_eligible: false,
        flow_roles: [],
        energy_direction: '',
        intensity: '',
        recommended_next_categories: [],
        avoid_after_categories: [],
        recommended_next_session_ids: [],
      },
      publication: {
        status: 'available',
        is_available: false,
        published_at: '2026-12-20T00:00:00+00:00',
        created_at: '2026-12-19T00:00:00+00:00',
        updated_at: TOKEN,
        review_status: 'pending_review',
        human_confirmation_required: true,
        confirmation_field: 'content_review_confirmed',
        permitted: false,
        technically_ready: false,
        lifecycle_eligible: true,
        can_publish_now: false,
        concurrency: {
          expected_updated_at: TOKEN,
          expected_catalog_revision: 12,
        },
        approval: null,
        blocking_reasons: [
          { code: 'flow_reconfirmation_required', severity: 'blocking', message: 'Reconfirm flow' },
        ],
      },
      readiness: {
        ready_to_publish: false,
        editorial_ready: false,
        overall_state: 'blocked',
        blocking_issue_count: 1,
        sections: {},
      },
      review_scope: { kind: 'initial_publication', note: null },
    },
    42,
  );
}

describe('Practice Flow additive workspace merge', () => {
  it('parses a complete response and treats it as authoritative', () => {
    const parsed = parsePracticeFlowResponse(completeFlowPayload());
    assert.equal(practiceFlowResponseIsAuthoritative(parsed), true);
    assert.deepEqual(practiceFlowSaveFollowUp(parsed), {
      patch: 1,
      sessionDetailGet: 0,
      readinessGet: 0,
    });
  });

  it('merges complete Flow state without dropping detail-only publication fields', () => {
    const current = currentDetail();
    const parsed = parsePracticeFlowResponse(completeFlowPayload());
    const merged = mergePracticeFlowSavedDetail(current, parsed);

    assert.equal(merged.practice_flow.flow_curation_state, 'suitable');
    assert.equal(merged.practice_flow.intensity, 'gentle');
    assert.deepEqual(merged.practice_flow.recommended_next_session_ids, ['gs_2']);
    assert.equal(merged.editorial_status, 'in_review');
    assert.equal(merged.editorial?.flow_reconfirmation_required, false);
    assert.equal(merged.editorial?.last_reviewer_display_name, 'Ada');
    assert.equal(merged.permissions.permitted_actions.publish, true);
    assert.equal(merged.permissions.permitted_actions.edit_practice_flow, true);
    assert.equal(merged.permissions.permitted_actions.start_review, false);
    assert.equal(merged.readiness.overall_state, 'ready');
    assert.equal(merged.readiness.blocking_issue_count, 0);
    assert.equal(merged.publication.can_publish_now, true);
    assert.equal(merged.publication.concurrency?.expected_updated_at, NEXT_TOKEN);
    assert.equal(merged.publication.concurrency?.expected_catalog_revision, 13);
    assert.equal(merged.publication.status, 'available');
    assert.equal(merged.publication.is_available, false);
    assert.equal(merged.publication.published_at, '2026-12-20T00:00:00+00:00');
    assert.equal(merged.publication.created_at, '2026-12-19T00:00:00+00:00');
    assert.equal(merged.publication.review_status, 'pending_review');
    assert.equal(merged.publication.updated_at, NEXT_TOKEN);
    assert.equal(merged.creator_metadata.title, 'Publication Draft');
    assert.equal(merged.media.audio_url, 'https://cdn.example.com/audio.mp3');
    assert.equal(merged.safety.catalog_revision, 12);
  });

  it('keeps publication detail-only fields when overlaying a contract', () => {
    const current = currentDetail();
    const merged = mergePracticeFlowPublication(current.publication, {
      human_confirmation_required: true,
      confirmation_field: 'content_review_confirmed',
      permitted: true,
      technically_ready: true,
      lifecycle_eligible: true,
      can_publish_now: true,
      concurrency: { expected_updated_at: NEXT_TOKEN, expected_catalog_revision: 13 },
      approval: null,
      blocking_reasons: [],
      submitted_for_review_at: null,
    });
    assert.equal(merged.is_available, false);
    assert.equal(merged.published_at, '2026-12-20T00:00:00+00:00');
    assert.equal(merged.can_publish_now, true);
    assert.equal(merged.concurrency?.expected_catalog_revision, 13);
  });

  it('replaces stale authorization and readiness instead of keeping old values', () => {
    const current = currentDetail();
    const parsed = parsePracticeFlowResponse(
      completeFlowPayload({
        publication: publicationContract({
          permitted: false,
          technically_ready: false,
          can_publish_now: false,
          blocking_reasons: [
            { code: 'flow_curation_required', severity: 'blocking', message: 'Need a flow decision' },
          ],
        }),
        editorial: editorial({ flow_reconfirmation_required: true }),
        permitted_actions: {
          start_review: false,
          request_changes: true,
          reject: false,
          publish: false,
          add_note: true,
          edit_editorial_metadata: true,
        },
      }),
    );
    const merged = mergePracticeFlowSavedDetail(current, parsed);
    assert.equal(merged.publication.can_publish_now, false);
    assert.equal(merged.publication.blocking_reasons[0]?.code, 'flow_curation_required');
    assert.equal(merged.permissions.permitted_actions.publish, false);
    assert.equal(merged.editorial?.flow_reconfirmation_required, true);
  });

  it('falls back to a session-detail GET for legacy incomplete responses', () => {
    const parsed = parsePracticeFlowResponse(legacyFlowPayload());
    assert.equal(practiceFlowResponseIsAuthoritative(parsed), false);
    assert.deepEqual(practiceFlowSaveFollowUp(parsed), {
      patch: 1,
      sessionDetailGet: 1,
      readinessGet: 0,
    });
    const current = currentDetail();
    const merged = mergePracticeFlowSavedDetail(current, parsed);
    assert.equal(merged.practice_flow.flow_curation_state, 'suitable');
    assert.equal(merged.publication.can_publish_now, false);
    assert.equal(merged.publication.is_available, false);
    assert.equal(merged.publication.published_at, '2026-12-20T00:00:00+00:00');
    assert.equal(merged.editorial?.flow_reconfirmation_required, true);
  });

  it('does not infer publication readiness from missing additive fields', () => {
    const parsed = parsePracticeFlowResponse({
      ...legacyFlowPayload(),
      editorial_status: 'in_review',
      editorial: editorial(),
      permitted_actions: editorial().permitted_actions,
      readiness: fullReadiness(),
    });
    assert.equal(parsed.publication, null);
    assert.equal(practiceFlowResponseIsAuthoritative(parsed), false);
    const merged = mergePracticeFlowSavedDetail(currentDetail(), parsed);
    assert.equal(merged.publication.can_publish_now, false);
  });

  it('blocks publication while authoritative state is pending', () => {
    const detail = currentDetail();
    const ready = mergePracticeFlowSavedDetail(
      detail,
      parsePracticeFlowResponse(completeFlowPayload()),
    );
    const blocked = buildPublishGate({
      contract: ready.publication,
      permissions: ready.permissions,
      confirmed: true,
      workspace: {
        dirtyDetails: false,
        dirtyPractice: false,
        dirtySafety: false,
        savingDetails: false,
        savingPractice: false,
        savingSafety: false,
        conflictDetails: false,
        conflictPractice: false,
        conflictSafety: false,
        publicationStatePending: true,
      },
      publishing: false,
    });
    assert.equal(blocked.enabled, false);
    const open = buildPublishGate({
      contract: ready.publication,
      permissions: ready.permissions,
      confirmed: true,
      workspace: {
        dirtyDetails: false,
        dirtyPractice: false,
        dirtySafety: false,
        savingDetails: false,
        savingPractice: false,
        savingSafety: false,
        conflictDetails: false,
        conflictPractice: false,
        conflictSafety: false,
        publicationStatePending: false,
      },
      publishing: false,
    });
    assert.equal(open.enabled, true);
  });

  it('ignores a stale in-flight GET after a newer Flow save', () => {
    assert.equal(shouldApplyWorkspaceRefresh(1, 1), true);
    assert.equal(shouldApplyWorkspaceRefresh(1, 2), false);
  });
});

describe('Practice Flow request counts and reconfirmation', () => {
  it('keeps ordinary saves omitting flow_reconfirmed and dedicated reconfirm sending true', () => {
    const baseline = formFromPracticeFlowSnapshot(
      {
        flow_curation_state: 'suitable',
        flow_eligible: true,
        flow_roles: ['opening'],
        energy_direction: 'lowering',
        intensity: 'gentle',
        recommended_next_categories: [],
        avoid_after_categories: [],
        recommended_next_session_ids: [],
      },
      'suitable',
    );
    const recommendationOnly = {
      ...baseline,
      recommended_next_categories: ['calm'],
    };
    const scoringOnly = { ...baseline, intensity: 'moderate' };
    const recommendationPatch = buildPracticeFlowPatch(baseline, recommendationOnly, TOKEN);
    const scoringPatch = buildPracticeFlowPatch(baseline, scoringOnly, TOKEN);
    const reconfirm = buildPracticeFlowReconfirmationPatch(baseline, TOKEN);
    assert.ok(recommendationPatch);
    assert.ok(scoringPatch);
    assert.equal('flow_reconfirmed' in (recommendationPatch ?? {}), false);
    assert.equal('flow_reconfirmed' in (scoringPatch ?? {}), false);
    assert.equal(reconfirm?.flow_reconfirmed, true);
  });

  it('does not issue a follow-up GET after an authoritative Flow save', () => {
    const workspace = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewWorkspace.tsx'),
      'utf8',
    );
    const step = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewPracticeFlowStep.tsx'),
      'utf8',
    );
    const applyStart = workspace.indexOf('const applyPracticeFlowSaved');
    const applyEnd = workspace.indexOf('const applySafetyUpdated');
    const applyBody = workspace.slice(applyStart, applyEnd);
    assert.match(applyBody, /practiceFlowResponseIsAuthoritative/);
    assert.match(applyBody, /mergePracticeFlowSavedDetail/);
    assert.match(applyBody, /if \(authoritative\) return;/);
    assert.match(applyBody, /refreshPublicationState/);
    assert.match(workspace, /shouldApplyWorkspaceRefresh/);
    assert.match(workspace, /publicationRefreshGeneration/);
    assert.match(workspace, /setConfirmed\(false\)/);
    assert.equal((step.match(/fetchPracticeFlow\(/g) ?? []).length, 2);
    assert.match(step, /const payload = await fetchPracticeFlow\(sessionId, token\);/);
    assert.match(step, /const patch = buildPracticeFlowPatch\(baseline, form, concurrencyToken\)/);
    assert.match(step, /buildPracticeFlowReconfirmationPatch\(form, concurrencyToken\)/);
    assert.match(step, /reloadFromServer/);
    assert.match(workspace, /Media stays mounted across steps so playback is not reset/);
    assert.match(workspace, /Keep editors mounted so unsaved work survives step changes/);
  });
});
