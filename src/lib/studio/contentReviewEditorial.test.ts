import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseContentReviewPermissions } from '@/lib/api/studioContentReview';
import {
  parseEditorialMetadataResponse,
  parseMetadataSafetyImpactResponse,
  parsePracticeFlowResponse,
} from '@/lib/api/studioContentReviewEditorial';
import {
  buildMetadataPatch,
  canEditEditorialMetadata,
  canEditPracticeFlow,
  formFromMetadataValues,
  metadataEditableForLifecycle,
  metadataImpactRequiresExplicitSafetyConfirmation,
  metadataPatchAfterExplicitSafetyConfirmation,
} from '@/lib/studio/contentReviewMetadataEditor';
import {
  buildPracticeFlowPatch,
  canPersistPracticeFlowDecision,
  formFromPracticeFlowSnapshot,
  missingSuitableScoringFields,
} from '@/lib/studio/contentReviewPracticeFlowEditor';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const emptyValues = formFromMetadataValues({
  session_id: 'gs_1',
  title: 'Morning',
  description: 'Calm start',
  duration: '0:10:00',
  duration_seconds: 600,
  duration_minutes: 10,
  difficulty: 'beginner',
  category: 'calm',
  primary_category: 'breathing',
  instructor: 'Alex',
  environment: 'indoor',
  background_music: 'ambient',
  background_music_creator: '',
  language: 'en',
  sound_gender: 'neutral',
  access_tier: 'free',
  tags: ['calm'],
  time_suitability: ['morning'],
  practice_start_audio_seconds: null,
  practice_start_video_seconds: null,
  sub_category_codes: [],
  library_topic_codes: ['focus'],
  internal_classification_codes: [],
});

describe('phase 3 permission gating', () => {
  it('requires explicit permitted_actions and does not invent from can_review', () => {
    const reviewOnly = parseContentReviewPermissions({
      can_review: true,
      can_publish: false,
      permitted_actions: {
        edit_editorial_metadata: false,
        edit_practice_flow: false,
      },
    });
    assert.equal(canEditEditorialMetadata(reviewOnly), false);
    assert.equal(canEditPracticeFlow(reviewOnly), false);

    const editor = parseContentReviewPermissions({
      can_review: true,
      permitted_actions: {
        edit_editorial_metadata: true,
        edit_practice_flow: true,
      },
    });
    assert.equal(canEditEditorialMetadata(editor), true);
    assert.equal(canEditPracticeFlow(editor), true);
    assert.equal(metadataEditableForLifecycle('pending_review'), true);
    assert.equal(metadataEditableForLifecycle('offline'), true);
  });
});

describe('metadata PATCH generation', () => {
  it('sends only changed fields and never both classification lists', () => {
    const next = {
      ...emptyValues,
      title: 'Revised',
      classificationMode: 'library_topics' as const,
      library_topic_codes: ['focus', 'calm'],
      sub_category_codes: ['legacy-focus'],
    };
    const patch = buildMetadataPatch(emptyValues, next, '2026-04-01T12:00:00+00:00');
    assert.ok(patch);
    assert.equal(patch!.title, 'Revised');
    assert.deepEqual(patch!.library_topic_codes, ['focus', 'calm']);
    assert.equal('sub_category_codes' in patch!, false);
    assert.equal(patch!.expected_updated_at, '2026-04-01T12:00:00+00:00');
  });

  it('returns null for no-op edits', () => {
    assert.equal(
      buildMetadataPatch(emptyValues, { ...emptyValues }, '2026-04-01T12:00:00+00:00'),
      null,
    );
  });

  it('omits unchanged scalars while allowing explicit empty clears for offsets', () => {
    const baseline = {
      ...emptyValues,
      practice_start_audio_seconds: '12',
    };
    const next = {
      ...baseline,
      practice_start_audio_seconds: '',
    };
    const patch = buildMetadataPatch(baseline, next, 'token');
    assert.ok(patch);
    assert.equal(patch!.practice_start_audio_seconds, null);
    assert.equal('title' in patch!, false);
  });
});

describe('practice flow validation', () => {
  it('requires complete suitable scoring and never invents flow_eligible', () => {
    const incomplete = formFromPracticeFlowSnapshot({
      flow_curation_state: 'unchecked',
      flow_eligible: false,
      flow_roles: [],
      energy_direction: '',
      intensity: '',
      recommended_next_categories: [],
      avoid_after_categories: [],
      recommended_next_session_ids: [],
    });
    incomplete.decision = 'suitable';
    assert.deepEqual(missingSuitableScoringFields(incomplete), [
      'flow_roles',
      'energy_direction',
      'intensity',
    ]);
    assert.equal(canPersistPracticeFlowDecision(incomplete), false);

    const complete = {
      ...incomplete,
      flow_roles: ['opening'],
      energy_direction: 'raising',
      intensity: 'gentle',
    };
    assert.equal(canPersistPracticeFlowDecision(complete), true);
    const patch = buildPracticeFlowPatch(incomplete, complete, 'token');
    assert.ok(patch);
    assert.equal(patch!.flow_curation_state, 'suitable');
    assert.equal('flow_eligible' in patch!, false);
    assert.equal('flow_reconfirmed' in patch!, false);
  });

  it('allows not_suitable without scoring and preserves recommendations unless changed', () => {
    const baseline = formFromPracticeFlowSnapshot({
      flow_curation_state: 'suitable',
      flow_eligible: true,
      flow_roles: ['opening'],
      energy_direction: 'raising',
      intensity: 'gentle',
      recommended_next_categories: ['breathing'],
      avoid_after_categories: [],
      recommended_next_session_ids: [],
    });
    const next = {
      ...baseline,
      decision: 'not_suitable' as const,
    };
    assert.equal(canPersistPracticeFlowDecision(next), true);
    const patch = buildPracticeFlowPatch(baseline, next, 'token');
    assert.ok(patch);
    assert.equal(patch!.flow_curation_state, 'not_suitable');
    assert.equal('flow_roles' in patch!, false);
    assert.equal('clear_scoring_metadata' in patch!, false);
    assert.equal('flow_reconfirmed' in patch!, false);
  });
});

describe('phase 3 response parsers', () => {
  it('parses metadata and practice-flow contracts used by the editors', () => {
    const metadata = parseEditorialMetadataResponse({
      id: 1,
      session_id: 'gs_1',
      review_status: 'pending_review',
      permissions: { permitted_actions: { edit_editorial_metadata: true } },
      values: {
        title: 'Morning',
        description: 'Desc',
        duration: '0:10:00',
        duration_seconds: 600,
        language: 'en',
        primary_category: 'breathing',
        library_topic_codes: ['focus'],
        sub_category_codes: [],
        tags: [],
        time_suitability: ['anytime'],
      },
      concurrency: { expected_updated_at: '2026-04-01T12:00:00+00:00' },
      safety: { safety_review_state: 'reviewed', material_fields: ['description'] },
      readiness: { ready_to_publish: false },
    });
    assert.equal(metadata.values.title, 'Morning');
    assert.equal(metadata.concurrency.expected_updated_at, '2026-04-01T12:00:00+00:00');
    assert.equal(metadata.permitted_actions, null);

    const liveMetadata = parseEditorialMetadataResponse({
      id: 1,
      session_id: 'gs_1',
      review_status: 'live',
      permissions: {
        can_review: true,
        permitted_actions: { edit_editorial_metadata: true, edit_practice_flow: true },
      },
      permitted_actions: {
        edit_editorial_metadata: true,
        edit_practice_flow: true,
        post_publication_editorial_edit: true,
      },
      values: { title: 'RAM', library_topic_codes: [], sub_category_codes: [], tags: [] },
      concurrency: { expected_updated_at: '2026-04-01T12:00:00+00:00' },
      safety: { safety_review_state: 'reviewed' },
      readiness: { ready_to_publish: false },
    });
    assert.equal(liveMetadata.permitted_actions?.edit_editorial_metadata, true);
    assert.equal(liveMetadata.permissions.permitted_actions.edit_editorial_metadata, true);

    const flow = parsePracticeFlowResponse({
      id: 1,
      session_id: 'gs_1',
      decision: 'unchecked',
      values: {
        flow_curation_state: 'unchecked',
        flow_eligible: false,
        flow_roles: [],
        energy_direction: '',
        intensity: '',
        recommended_next_categories: [],
        avoid_after_categories: [],
        recommended_next_session_ids: [],
      },
      concurrency: { expected_updated_at: 'token' },
      readiness: { ready_to_publish: false },
    });
    assert.equal(flow.decision, 'unchecked');
    assert.equal(flow.values.flow_eligible, false);
    assert.equal(flow.editorial, null);
    assert.equal(flow.editorial_status, null);
    assert.equal(flow.permitted_actions, null);
    assert.equal(flow.publication, null);
  });

  it('parses additive Practice Flow workspace fields', () => {
    const flow = parsePracticeFlowResponse({
      id: 1,
      session_id: 'gs_1',
      review_status: 'pending_review',
      editorial_status: 'in_review',
      editorial: {
        editorial_status: 'in_review',
        review_round: 1,
        original_submitted_at: '2026-04-01T12:00:00+00:00',
        latest_submitted_at: '2026-04-01T12:00:00+00:00',
        review_started_at: '2026-04-01T12:05:00+00:00',
        last_reviewer_user_id: 12,
        last_reviewer_display_name: 'Ada',
        flow_reconfirmation_required: false,
        creator_feedback: null,
        permitted_actions: {
          start_review: false,
          request_changes: true,
          reject: false,
          publish: false,
          add_note: true,
          edit_editorial_metadata: true,
        },
      },
      permitted_actions: {
        start_review: false,
        request_changes: true,
        reject: false,
        publish: false,
        add_note: true,
        edit_editorial_metadata: true,
      },
      permissions: {
        can_review: true,
        can_publish: true,
        permitted_actions: {
          view_queue: true,
          view_detail: true,
          edit_practice_flow: true,
          publish: true,
          start_review: true,
          request_changes: true,
          reject: true,
          add_note: true,
          edit_editorial_metadata: true,
        },
      },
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
      concurrency: { expected_updated_at: 'token', token_field: 'expected_updated_at' },
      publication: {
        human_confirmation_required: true,
        confirmation_field: 'content_review_confirmed',
        permitted: false,
        technically_ready: true,
        lifecycle_eligible: true,
        can_publish_now: false,
        concurrency: {
          expected_updated_at: 'token',
          expected_catalog_revision: 12,
        },
        approval: null,
        blocking_reasons: [],
      },
      readiness: {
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
        sections: {},
        publication: {
          can_publish_now: false,
          technically_ready: true,
          lifecycle_eligible: true,
          permitted: false,
          concurrency: {
            expected_updated_at: 'token',
            expected_catalog_revision: 12,
          },
        },
        practice_flow_section: { key: 'practice_flow', state: 'ready', issues: [] },
      },
    });
    assert.equal(flow.editorial_status, 'in_review');
    assert.equal(flow.editorial?.flow_reconfirmation_required, false);
    assert.equal(flow.editorial?.last_reviewer_display_name, 'Ada');
    assert.equal(flow.permitted_actions?.request_changes, true);
    assert.equal(flow.permissions.permitted_actions.edit_practice_flow, true);
    assert.equal(flow.permissions.permitted_actions.publish, false);
    assert.equal(flow.publication?.can_publish_now, false);
    assert.equal(flow.publication?.concurrency?.expected_catalog_revision, 12);
    assert.equal(flow.readiness.overall_state, 'ready');
    assert.equal(flow.readiness.publication?.technically_ready, true);
    assert.equal(flow.readiness.practice_flow_section?.state, 'ready');
    assert.equal(flow.values.flow_eligible, true);
  });
});

describe('post-publication metadata safety confirmation', () => {
  it('requires an explicit confirm dialog for live material edits', () => {
    const pendingImpact = parseMetadataSafetyImpactResponse({
      would_invalidate_safety_confirmation: true,
      requires_safety_reconfirmation: false,
      changed_material_fields: ['description'],
    });
    const liveImpact = parseMetadataSafetyImpactResponse({
      would_invalidate_safety_confirmation: false,
      requires_safety_reconfirmation: true,
      changed_material_fields: ['description'],
    });
    assert.equal(metadataImpactRequiresExplicitSafetyConfirmation(pendingImpact), true);
    assert.equal(metadataImpactRequiresExplicitSafetyConfirmation(liveImpact), true);
    assert.equal(
      metadataImpactRequiresExplicitSafetyConfirmation(
        parseMetadataSafetyImpactResponse({
          would_invalidate_safety_confirmation: false,
          requires_safety_reconfirmation: false,
        }),
      ),
      false,
    );

    const patch = {
      description: 'Updated',
      expected_updated_at: 'token',
    };
    assert.equal('confirm_safety' in patch, false);
    assert.deepEqual(metadataPatchAfterExplicitSafetyConfirmation(patch, 'pending_review'), patch);
    assert.deepEqual(metadataPatchAfterExplicitSafetyConfirmation(patch, 'live'), {
      ...patch,
      confirm_safety: true,
    });
    assert.deepEqual(metadataPatchAfterExplicitSafetyConfirmation(patch, 'offline'), {
      ...patch,
      confirm_safety: true,
    });
  });

  it('never sends confirm_safety before the reviewer confirms', () => {
    const metadata = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewMetadataStep.tsx'),
      'utf8',
    );
    const safety = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewSafetyStep.tsx'),
      'utf8',
    );
    assert.match(metadata, /metadataImpactRequiresExplicitSafetyConfirmation/);
    assert.match(metadata, /metadataPatchAfterExplicitSafetyConfirmation/);
    assert.doesNotMatch(metadata, /confirm_safety:\s*true/);
    assert.match(safety, /if \(!canAssign \|\| !pendingOnly \|\| postPublication\) return/);
    assert.match(safety, /profile_ids: selectedIds/);
    assert.match(safety, /isSafetyReconfirmationRequired/);
  });
});

describe('phase 3 copy wiring', () => {
  it('includes Hebrew editorial prompts and safety-impact confirmation', () => {
    const he = JSON.parse(
      readFileSync(join(process.cwd(), 'messages/studio.he.json'), 'utf8'),
    ) as {
      contentReview: {
        metadata: Record<string, string>;
        practiceFlow: Record<string, string>;
      };
    };
    assert.equal(he.contentReview.metadata.safetyImpactTitle, 'נדרשת בדיקת בטיחות נוספת');
    assert.match(he.contentReview.metadata.safetyImpactBody, /אישור מחדש/);
    assert.equal(he.contentReview.practiceFlow.q1, 'האם התרגול מתאים להשתלבות ברצף תרגולים?');
    assert.equal(he.contentReview.practiceFlow.suitableTitle, 'כן, מתאים לשילוב ברצף');
    assert.equal(he.contentReview.practiceFlow.showAdvanced, 'התאמות מתקדמות');
  });
});
