import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseContentReviewPermissions } from '@/lib/api/studioContentReview';
import {
  parseEditorialMetadataResponse,
  parsePracticeFlowResponse,
} from '@/lib/api/studioContentReviewEditorial';
import {
  buildMetadataPatch,
  canEditEditorialMetadata,
  canEditPracticeFlow,
  formFromMetadataValues,
  metadataEditableForLifecycle,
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
    assert.equal(metadataEditableForLifecycle('offline'), false);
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
