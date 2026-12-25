import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  overlayEditorialPermittedActions,
  parseContentReviewEditorialNote,
  parseContentReviewEditorialSummary,
  parseContentReviewHistoryEvent,
  parseContentReviewHistoryResponse,
  parseContentReviewNotesResponse,
  parseContentReviewPermissions,
  parseContentReviewPublicationContract,
  parseContentReviewQueueItem,
  parseContentReviewSessionDetail,
} from '@/lib/api/studioContentReview';
import { parseStudioGuidedSession } from '@/lib/api/studioGuidedSessions';
import {
  buildPracticeFlowPatch,
  buildPracticeFlowReconfirmationPatch,
  formFromPracticeFlowSnapshot,
  practiceFlowSaveBlockedByReconfirmation,
  practiceFlowScoringChanged,
} from '@/lib/studio/contentReviewPracticeFlowEditor';
import { metadataEditableForLifecycle } from '@/lib/studio/contentReviewMetadataEditor';
import {
  buildRejectBody,
  buildRequestChangesBody,
  buildResubmitBody,
  canAddEditorialNote,
  canRejectSession,
  canRequestChanges,
  canStartReview,
  creatorCanEditSession,
  creatorCanResubmitSession,
  dedupeEditorialHistory,
  editorialAllowsReviewerMutations,
  editorialStatusLabelKey,
  hasPhase4BEditorialContract,
  isBlankFeedback,
  publicationBlockedByEditorial,
  assignedLastReviewerLabel,
  editorialActorLabel,
  historyActorAssigned,
  historyActorLabel,
  publicationReviewerLabel,
  usableEditorialDisplayName,
  reviewerCanAssignSafety,
  reviewerCanConfirmSafety,
  reviewerCanEditEditorialMetadata,
  reviewerCanEditPracticeFlow,
  reviewerCanRestoreToApp,
  isConcurrencyConflict,
  isSafetyReconfirmationRequired,
} from '@/lib/studio/contentReviewLifecycle';
import { studioEditorCapabilities } from '@/lib/studio/guidedSessionCapabilities';
import { publicationBlockedByEditorial as blocked } from '@/lib/studio/contentReviewLifecycle';
import { isContentReviewWorkspaceDirty } from '@/lib/studio/contentReviewWorkspace';

const TOKEN = '2026-12-22T00:11:22.123456+00:00';

function permissions(overrides: Record<string, unknown> = {}) {
  return parseContentReviewPermissions({
    can_review: true,
    can_publish: true,
    permitted_actions: {
      start_review: true,
      request_changes: true,
      reject: true,
      add_note: true,
      publish: true,
      edit_editorial_metadata: true,
      edit_practice_flow: true,
      ...(overrides.permitted_actions as object | undefined),
    },
    ...overrides,
  });
}

function editorial(overrides: Record<string, unknown> = {}) {
  return parseContentReviewEditorialSummary({
    editorial_status: 'pending_review',
    review_round: 1,
    original_submitted_at: TOKEN,
    latest_submitted_at: TOKEN,
    review_started_at: null,
    last_reviewer_user_id: 9,
    flow_reconfirmation_required: false,
    creator_feedback: null,
    permitted_actions: {
      start_review: true,
      request_changes: true,
      reject: true,
      publish: true,
      add_note: true,
      edit_editorial_metadata: true,
    },
    ...overrides,
  });
}

describe('editorial statuses and older backends', () => {
  it('labels every editorial state and stays compatible without editorial_status', () => {
    assert.equal(editorialStatusLabelKey('draft'), 'editorialStatus.draft');
    assert.equal(editorialStatusLabelKey('pending_review'), 'editorialStatus.pendingReview');
    assert.equal(editorialStatusLabelKey('in_review'), 'editorialStatus.inReview');
    assert.equal(editorialStatusLabelKey('changes_requested'), 'editorialStatus.changesRequested');
    assert.equal(editorialStatusLabelKey('resubmitted'), 'editorialStatus.resubmitted');
    assert.equal(editorialStatusLabelKey('approved'), 'editorialStatus.approved');
    assert.equal(editorialStatusLabelKey('live'), 'editorialStatus.live');
    assert.equal(editorialStatusLabelKey('rejected'), 'editorialStatus.rejected');
    assert.equal(hasPhase4BEditorialContract(null, null), false);
    assert.equal(metadataEditableForLifecycle('pending_review'), true);
    assert.equal(metadataEditableForLifecycle('offline'), true);
  });

  it('does not treat returned or rejected sessions as reviewer-editable from review_status alone', () => {
    assert.equal(
      editorialAllowsReviewerMutations({
        editorialStatus: 'changes_requested',
        reviewStatus: 'pending_review',
      }),
      false,
    );
    assert.equal(
      editorialAllowsReviewerMutations({
        editorialStatus: 'rejected',
        reviewStatus: 'pending_review',
      }),
      false,
    );
    assert.equal(
      editorialAllowsReviewerMutations({
        editorialStatus: 'in_review',
        reviewStatus: 'pending_review',
      }),
      true,
    );
    assert.equal(
      editorialAllowsReviewerMutations({
        editorialStatus: 'resubmitted',
        reviewStatus: 'pending_review',
      }),
      true,
    );
  });
});

describe('permission combinations', () => {
  it('uses permitted_actions rather than status alone', () => {
    const reviewOnly = permissions({
      can_publish: false,
      permitted_actions: {
        start_review: true,
        request_changes: true,
        reject: false,
        add_note: true,
      },
    });
    const publishOnly = permissions({
      can_review: false,
      permitted_actions: {
        start_review: true,
        request_changes: false,
        reject: true,
        add_note: true,
      },
    });
    const pending = editorial({
      editorial_status: 'pending_review',
      permitted_actions: {
        start_review: true,
        request_changes: true,
        reject: false,
        publish: false,
        add_note: true,
        edit_editorial_metadata: true,
      },
    });
    assert.equal(canStartReview(reviewOnly, pending), true);
    assert.equal(canRequestChanges(reviewOnly, pending), true);
    assert.equal(canRejectSession(reviewOnly, pending), false);
    assert.equal(
      canRejectSession(
        publishOnly,
        editorial({
          editorial_status: 'pending_review',
          permitted_actions: {
            start_review: true,
            request_changes: false,
            reject: true,
            publish: true,
            add_note: true,
            edit_editorial_metadata: false,
          },
        }),
      ),
      true,
    );
    assert.equal(canAddEditorialNote(publishOnly, pending), true);
    assert.equal(
      canRequestChanges(reviewOnly, editorial({
        editorial_status: 'changes_requested',
        permitted_actions: {
          start_review: false,
          request_changes: false,
          reject: false,
          publish: false,
          add_note: true,
          edit_editorial_metadata: false,
        },
      })),
      false,
    );
  });
});

describe('lifecycle mutation bodies', () => {
  it('rejects blank feedback and requires explicit rejection confirmation', () => {
    assert.equal(isBlankFeedback('   '), true);
    assert.deepEqual(buildRequestChangesBody('  fix audio  ', TOKEN), {
      message: 'fix audio',
      expected_updated_at: TOKEN,
    });
    assert.equal(buildRejectBody('not suitable', TOKEN, false), null);
    const confirmed = buildRejectBody('not suitable', TOKEN, true);
    assert.equal(confirmed?.rejection_confirmed, true);
    assert.deepEqual(buildResubmitBody(TOKEN, '  updated  '), {
      expected_updated_at: TOKEN,
      message: 'updated',
    });
    assert.deepEqual(buildResubmitBody(TOKEN, '   '), { expected_updated_at: TOKEN });
  });
});

describe('notes privacy and history', () => {
  it('parses notes without exposing them in creator payloads', () => {
    const notes = parseContentReviewNotesResponse(
      {
        id: 7,
        session_id: 'gs_7',
        notes: [{ id: 1, author_user_id: 4, review_round: 2, body: 'Internal audio concern.', created_at: TOKEN }],
      },
      7,
    );
    assert.equal(notes.notes[0]?.body, 'Internal audio concern.');
    const creator = parseStudioGuidedSession({
      id: 7,
      session_id: 'gs_7',
      title: 'Returned',
      status: 'available',
      editorial_status: 'changes_requested',
      editorial: {
        editorial_status: 'changes_requested',
        feedback: 'Please clarify the description.',
        can_edit: true,
        can_resubmit: false,
        history: [{ kind: 'changes_requested', review_round: 1, message: 'Please clarify the description.', created_at: TOKEN }],
      },
    });
    assert.equal(creator?.editorial?.feedback, 'Please clarify the description.');
    assert.equal('notes' in (creator as object), false);
    assert.equal(JSON.stringify(creator).includes('Internal audio concern.'), false);
    assert.equal(JSON.stringify(creator?.editorial?.history).includes('author_user_id'), false);
  });

  it('dedupes publication events and notes in reviewer history', () => {
    const history = parseContentReviewHistoryResponse(
      {
        id: 7,
        session_id: 'gs_7',
        history: [
          { source: 'editorial_event', kind: 'submitted', review_round: 1, message: '', created_at: TOKEN },
          { source: 'editorial_event', kind: 'published', review_round: 1, message: '', created_at: TOKEN },
          { source: 'publication_event', kind: 'initial_publication', created_at: TOKEN, message: '' },
          { source: 'internal_note', kind: 'internal_note', message: 'note', created_at: TOKEN },
          { source: 'internal_note', kind: 'internal_note', message: 'note', created_at: TOKEN },
        ],
      },
      7,
    );
    const deduped = dedupeEditorialHistory(history.history);
    assert.equal(deduped.filter((event) => event.kind === 'published' || event.kind === 'initial_publication').length, 1);
    assert.equal(deduped.filter((event) => event.kind === 'internal_note').length, 1);
  });
});

describe('creator returned sessions', () => {
  it('allows returned editing and resubmission from server flags only', () => {
    const returned = parseStudioGuidedSession({
      id: 8,
      session_id: 'gs_8',
      title: 'Returned',
      status: 'available',
      editorial_status: 'changes_requested',
      updated_at: TOKEN,
      editorial: { can_edit: true, can_resubmit: true, feedback: 'Fix the cover.' },
    });
    assert.equal(creatorCanEditSession(returned ?? {}), true);
    assert.equal(creatorCanResubmitSession(returned ?? {}), true);
    assert.equal(studioEditorCapabilities(returned).canEditDraft, true);

    const pending = parseStudioGuidedSession({
      id: 9,
      session_id: 'gs_9',
      title: 'Pending',
      status: 'available',
      editorial_status: 'pending_review',
      editorial: { can_edit: false, can_resubmit: false },
    });
    assert.equal(studioEditorCapabilities(pending).canEditDraft, false);

    const rejected = parseStudioGuidedSession({
      id: 10,
      session_id: 'gs_10',
      title: 'Rejected',
      status: 'available',
      editorial_status: 'rejected',
      editorial: { can_edit: false, can_resubmit: false, feedback: 'Not suitable.' },
    });
    assert.equal(studioEditorCapabilities(rejected).canEditDraft, false);
    assert.equal(creatorCanResubmitSession(rejected ?? {}), false);
  });

  it('keeps draft editing on older backends without editorial', () => {
    assert.equal(studioEditorCapabilities({ status: 'draft', is_available: false }).canEditDraft, true);
    assert.equal(studioEditorCapabilities({ status: 'available', is_available: false }).canEditDraft, false);
  });
});

describe('flow reconfirmation and publication gates', () => {
  it('reconfirms unchanged suitable and not_suitable values with a boolean flag', () => {
    const suitable = formFromPracticeFlowSnapshot({
      flow_curation_state: 'suitable',
      flow_eligible: true,
      flow_roles: ['opening'],
      energy_direction: 'raising',
      intensity: 'gentle',
      recommended_next_categories: ['breathing'],
      avoid_after_categories: [],
      recommended_next_session_ids: [],
    });
    assert.equal(buildPracticeFlowPatch(suitable, suitable, TOKEN), null);
    const suitablePatch = buildPracticeFlowReconfirmationPatch(suitable, TOKEN);
    assert.deepEqual(suitablePatch, {
      expected_updated_at: TOKEN,
      flow_curation_state: 'suitable',
      flow_reconfirmed: true,
      flow_roles: ['opening'],
      energy_direction: 'raising',
      intensity: 'gentle',
      recommended_next_categories: ['breathing'],
      avoid_after_categories: [],
      recommended_next_session_ids: [],
    });
    assert.equal(typeof suitablePatch?.flow_reconfirmed, 'boolean');

    const notSuitable = formFromPracticeFlowSnapshot({
      flow_curation_state: 'not_suitable',
      flow_eligible: false,
      flow_roles: [],
      energy_direction: '',
      intensity: '',
      recommended_next_categories: [],
      avoid_after_categories: ['breathing'],
      recommended_next_session_ids: [],
    });
    const notSuitablePatch = buildPracticeFlowReconfirmationPatch(notSuitable, TOKEN);
    assert.deepEqual(notSuitablePatch, {
      expected_updated_at: TOKEN,
      flow_curation_state: 'not_suitable',
      flow_reconfirmed: true,
      recommended_next_categories: [],
      avoid_after_categories: ['breathing'],
      recommended_next_session_ids: [],
    });
    assert.equal(practiceFlowScoringChanged(suitable, suitable), false);
    assert.equal(
      practiceFlowSaveBlockedByReconfirmation({
        reconfirmationRequired: true,
        scoringChanged: false,
        recommendationOnlyChange: true,
      }),
      true,
    );
  });

  it('omits flow_reconfirmed from ordinary recommendation and scoring saves', () => {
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
    const recommendationOnly = {
      ...baseline,
      recommended_next_categories: ['breathing', 'yoga'],
    };
    const scoringOnly = {
      ...baseline,
      intensity: 'moderate',
    };
    const recommendationPatch = buildPracticeFlowPatch(baseline, recommendationOnly, TOKEN);
    const scoringPatch = buildPracticeFlowPatch(baseline, scoringOnly, TOKEN);
    assert.ok(recommendationPatch);
    assert.ok(scoringPatch);
    assert.equal('flow_reconfirmed' in (recommendationPatch ?? {}), false);
    assert.equal('flow_reconfirmed' in (scoringPatch ?? {}), false);
    assert.equal(scoringPatch?.intensity, 'moderate');

    const step = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewPracticeFlowStep.tsx'),
      'utf8',
    );
    const workspace = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewWorkspace.tsx'),
      'utf8',
    );
    assert.match(step, /const patch = buildPracticeFlowPatch\(baseline, form, concurrencyToken\)/);
    assert.match(step, /buildPracticeFlowReconfirmationPatch\(form, concurrencyToken\)/);
    assert.doesNotMatch(
      step,
      /flowReconfirmationRequired && scoringChanged\s*\?\s*buildPracticeFlowReconfirmationPatch/,
    );
    assert.match(workspace, /applyPracticeFlowSaved/);
    assert.match(workspace, /refreshPublicationState/);
    assert.match(workspace, /practiceFlowResponseIsAuthoritative/);
    assert.match(workspace, /mergePracticeFlowSavedDetail/);
    assert.match(workspace, /setConfirmed\(false\)/);
  });

  it('blocks publication for returned and rejected editorial states', () => {
    assert.equal(publicationBlockedByEditorial('changes_requested'), true);
    assert.equal(publicationBlockedByEditorial('rejected'), true);
    assert.equal(publicationBlockedByEditorial('pending_review'), false);
    assert.equal(publicationBlockedByEditorial('in_review'), false);
    assert.equal(publicationBlockedByEditorial('resubmitted'), false);
    assert.equal(blocked('resubmitted'), false);
  });
});

describe('workspace wiring and unsaved work', () => {
  it('starts review only from an explicit action and keeps notes separate', () => {
    const workspace = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewWorkspace.tsx'),
      'utf8',
    );
    const notes = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewNotesPanel.tsx'),
      'utf8',
    );
    const share = readFileSync(
      join(process.cwd(), 'src/components/studio/guided-session/GuidedSessionShareSection.tsx'),
      'utf8',
    );
    const queue = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewQueue.tsx'),
      'utf8',
    );
    assert.match(workspace, /startContentReviewSession/);
    assert.match(workspace, /requestContentReviewChanges/);
    assert.match(workspace, /rejectContentReviewSession/);
    assert.match(workspace, /buildRejectBody\(rejectFeedback, expected, rejectConfirmed\)/);
    assert.match(workspace, /if \(!rejectBody \|\| isBlankFeedback\(rejectFeedback\)\) return;/);
    assert.match(workspace, /lifecycle.startReview/);
    assert.match(workspace, /hasApprovalLifecycleContract/);
    assert.doesNotMatch(workspace, /startContentReviewSession\([^)]*useEffect/);
    assert.match(notes, /if \(!open \|\| loaded\) return/);
    assert.match(notes, /onDraftChange/);
    assert.match(share, /resubmitGuidedSession/);
    assert.doesNotMatch(share, /publishGuidedSession\(sessionId, token\);\s*onSessionResubmitted/);
    assert.match(queue, /requires_attention|DEFAULT_MANAGEMENT_FILTER/);
    assert.doesNotMatch(queue, /last_reviewer_user_id|reviewer_user_id/);
    const historyPanel = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewHistoryPanel.tsx'),
      'utf8',
    );
    assert.doesNotMatch(historyPanel, /actor_user_id|author_user_id|reviewer_user_id/);
    assert.doesNotMatch(notes, /author_user_id|reviewer_user_id/);
    assert.equal(isContentReviewWorkspaceDirty({ details: true }), true);
  });

  it('parses Phase 4B detail fields when present', () => {
    const detail = parseContentReviewSessionDetail(
      {
        id: 42,
        session_id: 'gs_42',
        review_status: 'pending_review',
        editorial_status: 'resubmitted',
        editorial: {
          editorial_status: 'resubmitted',
          review_round: 2,
          latest_submitted_at: TOKEN,
          flow_reconfirmation_required: true,
          creator_feedback: { message: 'Updated the audio.', at: TOKEN },
          permitted_actions: { start_review: true, request_changes: true, reject: true, add_note: true },
        },
        permissions: permissions(),
        creator_metadata: { title: 'Round two' },
        editorial_metadata: {},
        taxonomy: {},
        media: {},
        safety: {},
        practice_flow: {},
        publication: {},
        readiness: { sections: {} },
      },
      42,
    );
    assert.equal(detail.editorial_status, 'resubmitted');
    assert.equal(detail.editorial?.review_round, 2);
    assert.equal(detail.editorial?.flow_reconfirmation_required, true);
    assert.equal(detail.review_status, 'pending_review');
  });
});

describe('editorial actor display names', () => {
  it('parses valid Hebrew and English names and keeps numeric IDs internal', () => {
    const queue = parseContentReviewQueueItem({
      id: 42,
      session_id: 'gs_42',
      title: 'Morning',
      last_reviewer_user_id: 9,
      last_reviewer_display_name: '  רוני כהן  ',
      editorial: {
        editorial_status: 'in_review',
        last_reviewer_user_id: 9,
        last_reviewer_display_name: 'רוני כהן',
      },
    });
    assert.equal(queue?.last_reviewer_user_id, 9);
    assert.equal(queue?.last_reviewer_display_name, 'רוני כהן');
    assert.equal(queue?.editorial?.last_reviewer_display_name, 'רוני כהן');
    assert.equal(assignedLastReviewerLabel(queue ?? {}, 'צוות איניגו'), 'רוני כהן');

    const note = parseContentReviewNotesResponse(
      {
        id: 42,
        session_id: 'gs_42',
        notes: [
          {
            id: 1,
            author_user_id: 9,
            author_display_name: 'Maya Cohen',
            review_round: 1,
            body: 'Internal audio concern.',
            created_at: TOKEN,
          },
        ],
      },
      42,
    );
    assert.equal(note.notes[0]?.author_user_id, 9);
    assert.equal(note.notes[0]?.author_display_name, 'Maya Cohen');

    const history = parseContentReviewHistoryEvent({
      source: 'editorial_event',
      kind: 'review_started',
      actor_user_id: 9,
      actor_display_name: 'Maya Cohen',
      review_round: 1,
      message: '',
      created_at: TOKEN,
    });
    assert.equal(history?.actor_user_id, 9);
    assert.equal(history?.actor_display_name, 'Maya Cohen');
    assert.equal(historyActorAssigned(history ?? {}), true);

    const approval = parseContentReviewPublicationContract({
      approval: {
        kind: 'initial_publication',
        reviewer_user_id: 11,
        reviewer_display_name: 'Noa Levi',
        confirmed_at: TOKEN,
        published_at: TOKEN,
      },
    });
    assert.equal(approval.approval?.reviewer_user_id, 11);
    assert.equal(approval.approval?.reviewer_display_name, 'Noa Levi');
  });

  it('uses a team fallback for missing, empty, and whitespace-only names', () => {
    assert.equal(usableEditorialDisplayName(null), null);
    assert.equal(usableEditorialDisplayName(''), null);
    assert.equal(usableEditorialDisplayName('   '), null);
    assert.equal(editorialActorLabel('  ', 'Inigo team'), 'Inigo team');
    assert.equal(editorialActorLabel(undefined, 'צוות איניגו'), 'צוות איניגו');

    const assignedBlank = parseContentReviewQueueItem({
      id: 8,
      session_id: 'gs_8',
      last_reviewer_user_id: 9,
      last_reviewer_display_name: '   ',
      editorial: { last_reviewer_user_id: 9, last_reviewer_display_name: '' },
    });
    assert.equal(assignedBlank?.last_reviewer_display_name, '');
    assert.equal(assignedLastReviewerLabel(assignedBlank ?? {}, 'Inigo team'), 'Inigo team');

    const unassigned = parseContentReviewQueueItem({
      id: 9,
      session_id: 'gs_9',
      last_reviewer_user_id: null,
      last_reviewer_display_name: '',
    });
    assert.equal(assignedLastReviewerLabel(unassigned ?? {}, 'Inigo team'), null);
  });

  it('stays compatible with older backends that omit display-name fields', () => {
    const editorial = parseContentReviewEditorialSummary({
      editorial_status: 'in_review',
      last_reviewer_user_id: 9,
    });
    assert.equal(editorial?.last_reviewer_user_id, 9);
    assert.equal(editorial?.last_reviewer_display_name, null);
    assert.equal(
      assignedLastReviewerLabel({ editorial }, 'Inigo team'),
      'Inigo team',
    );

    const notes = parseContentReviewNotesResponse(
      {
        id: 7,
        notes: [{ id: 1, author_user_id: 4, body: 'Older note.', created_at: TOKEN }],
      },
      7,
    );
    assert.equal(notes.notes[0]?.author_display_name, null);
    assert.equal(editorialActorLabel(notes.notes[0]?.author_display_name, 'Inigo team'), 'Inigo team');

    const history = parseContentReviewHistoryEvent({
      kind: 'submitted',
      actor_user_id: 3,
      message: '',
    });
    assert.equal(history?.actor_display_name, null);
    assert.equal(historyActorAssigned(history ?? {}), true);

    const approval = parseContentReviewPublicationContract({
      approval: { reviewer_user_id: 9, confirmed_at: TOKEN },
    });
    assert.equal(approval.approval?.reviewer_user_id, 9);
    assert.equal(approval.approval?.reviewer_display_name, null);
  });

  it('never renders raw reviewer IDs, usernames, or emails as actor names', () => {
    const queue = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewQueue.tsx'),
      'utf8',
    );
    const workspace = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewWorkspace.tsx'),
      'utf8',
    );
    const notes = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewNotesPanel.tsx'),
      'utf8',
    );
    const history = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewHistoryPanel.tsx'),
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
    for (const source of [queue, workspace, notes, history, summary, success]) {
      assert.doesNotMatch(source, /last_reviewer_user_id|reviewer_user_id|author_user_id|actor_user_id/);
      assert.doesNotMatch(source, /approvalReviewerId/);
    }
    assert.match(queue, /assignedLastReviewerLabel/);
    assert.match(queue, /lifecycle.lastReviewedBy/);
    assert.match(workspace, /lifecycle.lastReviewedBy/);
    assert.match(notes, /author_display_name/);
    assert.match(history, /historyActorLabel\(event/);
    assert.match(summary, /publicationReviewerLabel\(contract\.approval/);
    assert.match(success, /publicationReviewerLabel\(contract\.approval/);
    assert.match(summary, /publication.approvedBy/);
    assert.match(success, /publication.approvedBy/);
  });

  it('keeps reviewer identities off creator-facing session payloads and screens', () => {
    const creator = parseStudioGuidedSession({
      id: 7,
      session_id: 'gs_7',
      title: 'Returned',
      status: 'available',
      last_reviewer_user_id: 9,
      last_reviewer_display_name: 'Maya Cohen',
      reviewer_display_name: 'Noa Levi',
      editorial_status: 'changes_requested',
      editorial: {
        editorial_status: 'changes_requested',
        feedback: 'Please clarify the description.',
        last_reviewer_display_name: 'Maya Cohen',
        can_edit: true,
        can_resubmit: false,
        history: [
          {
            kind: 'changes_requested',
            review_round: 1,
            message: 'Please clarify the description.',
            created_at: TOKEN,
            actor_user_id: 9,
            actor_display_name: 'Maya Cohen',
          },
        ],
      },
    });
    const serialized = JSON.stringify(creator);
    assert.equal(serialized.includes('Maya Cohen'), false);
    assert.equal(serialized.includes('Noa Levi'), false);
    assert.equal(serialized.includes('last_reviewer_display_name'), false);
    assert.equal(serialized.includes('actor_display_name'), false);
    assert.equal(serialized.includes('reviewer_display_name'), false);
    assert.equal(creator?.editorial?.feedback, 'Please clarify the description.');

    const editor = readFileSync(
      join(process.cwd(), 'src/components/studio/GuidedSessionEditor.tsx'),
      'utf8',
    );
    const share = readFileSync(
      join(process.cwd(), 'src/components/studio/guided-session/GuidedSessionShareSection.tsx'),
      'utf8',
    );
    const library = readFileSync(
      join(process.cwd(), 'src/components/studio/MyGuidedSessions.tsx'),
      'utf8',
    );
    for (const source of [editor, share, library]) {
      assert.doesNotMatch(
        source,
        /last_reviewer_display_name|author_display_name|actor_display_name|reviewer_display_name/,
      );
    }
  });

  it('displays each staff display-name field on its authorized editorial surface', () => {
    const he = JSON.parse(
      readFileSync(join(process.cwd(), 'messages/studio.he.json'), 'utf8'),
    ) as { contentReview: Record<string, Record<string, string>> };
    const en = JSON.parse(
      readFileSync(join(process.cwd(), 'messages/studio.en.json'), 'utf8'),
    ) as { contentReview: Record<string, Record<string, string>> };

    const queueOnlyEditorialName = parseContentReviewQueueItem({
      id: 42,
      session_id: 'gs_42',
      last_reviewer_user_id: 9,
      editorial: {
        editorial_status: 'in_review',
        last_reviewer_user_id: 9,
        last_reviewer_display_name: 'רוני כהן',
      },
    });
    const queueName = assignedLastReviewerLabel(queueOnlyEditorialName ?? {}, he.contentReview.actors.teamFallback);
    assert.equal(queueName, 'רוני כהן');
    assert.equal(
      he.contentReview.lifecycle.lastReviewedBy.replace('{name}', queueName ?? ''),
      'נבדק לאחרונה על ידי רוני כהן',
    );

    const detail = parseContentReviewSessionDetail(
      {
        id: 42,
        session_id: 'gs_42',
        review_status: 'pending_review',
        editorial: {
          editorial_status: 'in_review',
          last_reviewer_user_id: 9,
          last_reviewer_display_name: 'רוני כהן',
        },
        publication: {
          can_publish_now: false,
          technically_ready: true,
          lifecycle_eligible: true,
          permitted: true,
          approval: {
            reviewer_user_id: 11,
            reviewer_display_name: 'נטלי לוי',
            confirmed_at: TOKEN,
            published_at: TOKEN,
          },
        },
      },
      42,
    );
    assert.equal(detail.editorial?.last_reviewer_display_name, 'רוני כהן');
    assert.equal(
      assignedLastReviewerLabel({ editorial: detail.editorial }, he.contentReview.actors.teamFallback),
      'רוני כהן',
    );
    assert.equal(detail.publication.approval?.reviewer_display_name, 'נטלי לוי');
    assert.equal(
      he.contentReview.publication.approvedBy.replace(
        '{name}',
        publicationReviewerLabel(detail.publication.approval, he.contentReview.actors.teamFallback) ?? '',
      ),
      'אושר לפרסום על ידי נטלי לוי',
    );
    assert.equal(
      en.contentReview.publication.approvedBy.replace(
        '{name}',
        publicationReviewerLabel(detail.publication.approval, en.contentReview.actors.teamFallback) ?? '',
      ),
      'Approved for publication by נטלי לוי',
    );

    const createdNote = parseContentReviewEditorialNote({
      id: 3,
      author_user_id: 9,
      author_display_name: 'Maya Cohen',
      review_round: 1,
      body: 'Internal audio concern.',
      created_at: TOKEN,
    });
    assert.equal(createdNote?.author_display_name, 'Maya Cohen');
    assert.equal(
      editorialActorLabel(createdNote?.author_display_name, en.contentReview.actors.teamFallback),
      'Maya Cohen',
    );

    const historyEvent = parseContentReviewHistoryEvent({
      kind: 'review_started',
      actor_user_id: 9,
      actor_display_name: 'Maya Cohen',
      message: '',
      created_at: TOKEN,
    });
    assert.equal(
      historyActorLabel(historyEvent ?? {}, en.contentReview.actors.teamFallback),
      'Maya Cohen',
    );
    assert.equal(
      historyActorLabel(
        { actor_user_id: 9, actor_display_name: '  ' },
        he.contentReview.actors.teamFallback,
      ),
      'צוות איניגו',
    );
    assert.equal(
      publicationReviewerLabel({ reviewer_display_name: '' }, he.contentReview.actors.teamFallback),
      'צוות איניגו',
    );

    const queue = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewQueue.tsx'),
      'utf8',
    );
    const workspace = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewWorkspace.tsx'),
      'utf8',
    );
    const notes = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewNotesPanel.tsx'),
      'utf8',
    );
    const history = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewHistoryPanel.tsx'),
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
    assert.match(queue, /assignedLastReviewerLabel\(row/);
    assert.match(queue, /lifecycle.lastReviewedBy/);
    assert.match(workspace, /assignedLastReviewerLabel\(\s*\{ editorial: detail\?\.editorial \}/);
    assert.match(workspace, /lifecycle.lastReviewedBy/);
    assert.match(notes, /note\.author_display_name/);
    assert.match(notes, /created\.id/);
    assert.match(history, /historyActorLabel\(event/);
    assert.match(summary, /publicationReviewerLabel\(contract\.approval/);
    assert.match(success, /publicationReviewerLabel\(contract\.approval/);
    assert.doesNotMatch(notes, /fetch\(|\/users\/|profile/);
    assert.match(notes, /if \(!open \|\| loaded\) return/);
    assert.match(history, /if \(!open\) return/);
  });
});

describe('post-publication editorial permissions', () => {
  it('keeps live and offline sessions read-only until editorial actions are advertised', () => {
    const topLevel = permissions();
    const liveWithoutPostPublicationGrant = editorial({
      editorial_status: 'live',
      permitted_actions: {
        start_review: false,
        request_changes: false,
        reject: false,
        publish: false,
        add_note: true,
        edit_editorial_metadata: false,
      },
    });
    assert.equal(
      reviewerCanEditEditorialMetadata({
        permissions: topLevel,
        editorial: liveWithoutPostPublicationGrant,
        reviewStatus: 'live',
        editorialStatus: 'live',
      }),
      false,
    );
    assert.equal(
      reviewerCanEditPracticeFlow({
        permissions: topLevel,
        editorial: liveWithoutPostPublicationGrant,
        reviewStatus: 'offline',
        editorialStatus: 'live',
      }),
      false,
    );
    assert.equal(
      reviewerCanAssignSafety({
        permissions: topLevel,
        editorial: liveWithoutPostPublicationGrant,
        reviewStatus: 'live',
        editorialStatus: 'live',
      }),
      false,
    );
    assert.equal(reviewerCanRestoreToApp(liveWithoutPostPublicationGrant), false);
  });

  it('enables published edits from editorial permitted_actions, not top-level reviewer grants', () => {
    const liveEditorial = editorial({
      editorial_status: 'live',
      permitted_actions: {
        start_review: false,
        request_changes: false,
        reject: false,
        publish: false,
        add_note: true,
        edit_editorial_metadata: true,
        edit_practice_flow: true,
        assign_safety_profiles: true,
        confirm_safety_review: true,
        post_publication_editorial_edit: true,
      },
    });
    assert.equal(
      reviewerCanEditEditorialMetadata({
        permissions: permissions({
          permitted_actions: { edit_editorial_metadata: false, edit_practice_flow: false },
        }),
        editorial: liveEditorial,
        reviewStatus: 'live',
        editorialStatus: 'live',
      }),
      true,
    );
    assert.equal(
      reviewerCanEditPracticeFlow({
        permissions: permissions(),
        editorial: liveEditorial,
        reviewStatus: 'offline',
        editorialStatus: 'live',
      }),
      true,
    );
    assert.equal(
      reviewerCanAssignSafety({
        permissions: permissions(),
        editorial: liveEditorial,
        reviewStatus: 'live',
        editorialStatus: 'live',
      }),
      true,
    );
    assert.equal(canStartReview(permissions(), liveEditorial), false);
  });

  it('overlays lifecycle permitted_actions from detail without trusting capability-wide grants', () => {
    const detail = parseContentReviewSessionDetail(
      {
        id: 88,
        session_id: 'ram',
        review_status: 'live',
        editorial_status: 'live',
        editorial: {
          editorial_status: 'live',
          permitted_actions: {
            start_review: false,
            request_changes: false,
            reject: false,
            publish: false,
            add_note: true,
            edit_editorial_metadata: false,
          },
        },
        permitted_actions: {
          start_review: false,
          request_changes: false,
          reject: false,
          publish: false,
          add_note: true,
          edit_editorial_metadata: true,
          edit_practice_flow: true,
          assign_safety_profiles: true,
          confirm_safety_review: true,
          post_publication_editorial_edit: true,
        },
        permissions: permissions(),
      },
      88,
    );
    assert.equal(detail.editorial?.permitted_actions.edit_editorial_metadata, true);
    assert.equal(detail.editorial?.permitted_actions.edit_practice_flow, true);
    assert.equal(
      reviewerCanEditEditorialMetadata({
        permissions: permissions(),
        editorial: detail.editorial,
        reviewStatus: 'live',
        editorialStatus: 'live',
      }),
      true,
    );
    assert.equal(
      reviewerCanConfirmSafety({
        permissions: permissions(),
        editorial: overlayEditorialPermittedActions(detail.editorial, {
          confirm_safety_review: false,
          assign_safety_profiles: false,
        }),
        reviewStatus: 'offline',
        editorialStatus: 'live',
      }),
      false,
    );
    assert.equal(
      isSafetyReconfirmationRequired({
        status: 409,
        code: 'safety_reconfirmation_required',
      }),
      true,
    );
    assert.equal(
      isConcurrencyConflict({
        status: 409,
        code: 'safety_reconfirmation_required',
      }),
      false,
    );
    assert.equal(isConcurrencyConflict({ status: 409, code: 'conflict' }), true);
  });
});
