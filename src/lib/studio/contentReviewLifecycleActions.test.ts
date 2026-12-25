import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  approveContentReviewSession,
  parseContentReviewEditorialSummary,
  parseContentReviewPublicationContract,
  parseContentReviewSessionDetail,
  restoreContentReviewSession,
  takeContentReviewSessionOffline,
} from '@/lib/api/studioContentReview';
import {
  approvalRequiresReapproval,
  canStartReview,
  hasApprovalLifecycleContract,
  managementStatusPresentation,
  reviewerCanApprove,
  reviewerCanApproveAndPublish,
  reviewerCanEditEditorialMetadata,
  reviewerCanEditPracticeFlow,
  reviewerCanPublishApproved,
  reviewerCanRestoreToApp,
  reviewerCanTakeOffline,
} from '@/lib/studio/contentReviewLifecycle';
import { isAlreadyLiveSession, canPublishFromPermissions } from '@/lib/studio/contentReviewPublication';
import { parseStudioGuidedSession } from '@/lib/api/studioGuidedSessions';

const TOKEN = '2026-12-22T00:11:22.123456+00:00';

function editorial(overrides: Record<string, unknown> = {}) {
  return parseContentReviewEditorialSummary({
    editorial_status: 'in_review',
    approval_current: false,
    permitted_actions: {
      start_review: true,
      request_changes: true,
      reject: true,
      publish: true,
      add_note: true,
      edit_editorial_metadata: true,
      approve: true,
      approve_and_publish: true,
      publish_approved: false,
      take_offline: false,
      restore: false,
    },
    ...overrides,
  });
}

function pendingDetail(overrides: Record<string, unknown> = {}) {
  return parseContentReviewSessionDetail(
    {
      id: 12,
      session_id: 'morning',
      review_status: 'pending_review',
      editorial_status: 'in_review',
      permissions: {
        can_review: true,
        can_publish: true,
        permitted_actions: { publish: true, can_review: true },
      },
      creator_metadata: { title: 'Morning', language: 'en' },
      editorial_metadata: { access_tier: 'free' },
      taxonomy: { sub_category_codes: [] },
      media: { has_audio: true },
      safety: { safety_review_state: 'reviewed', assignments: [] },
      practice_flow: { flow_curation_state: 'not_suitable' },
      readiness: { overall_state: 'ready', sections: {} },
      publication: {
        status: 'available',
        is_available: false,
        published_at: null,
        human_confirmation_required: true,
        confirmation_field: 'content_review_confirmed',
        permitted: true,
        technically_ready: true,
        lifecycle_eligible: true,
        can_publish_now: true,
        concurrency: { expected_updated_at: TOKEN, expected_catalog_revision: 12 },
        approval: null,
        blocking_reasons: [],
        restoration_blockers: [],
      },
      editorial: editorial(),
      ...overrides,
    },
    12,
  );
}

describe('independent statuses and automatic review start', () => {
  it('does not infer editorial approval from availability', () => {
    const published = managementStatusPresentation({
      editorialStatus: 'approved',
      reviewStatus: 'live',
    });
    assert.equal(published.primaryKey, 'queueFilters.published');
    assert.equal(published.secondaryKey, null);

    const awaiting = managementStatusPresentation({
      editorialStatus: 'approved',
      reviewStatus: 'pending_review',
    });
    assert.equal(awaiting.primaryKey, 'editorialStatus.approved');
    assert.equal(awaiting.secondaryKey, 'queueFilters.approvedAwaitingPublication');
  });

  it('hides Start Review when the approval lifecycle is advertised', () => {
    const summary = editorial();
    assert.equal(hasApprovalLifecycleContract(summary), true);
    assert.equal(
      canStartReview(
        {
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
            return_to_creator: true,
            start_review: true,
            request_changes: true,
            reject: true,
            add_note: true,
          },
        },
        summary,
      ),
      false,
    );
  });

  it('keeps Start Review available for older backends that still require it', () => {
    const legacy = parseContentReviewEditorialSummary({
      editorial_status: 'pending_review',
      permitted_actions: {
        start_review: true,
        request_changes: true,
        reject: true,
        publish: true,
        add_note: true,
        edit_editorial_metadata: true,
      },
    });
    assert.equal(hasApprovalLifecycleContract(legacy), false);
    assert.equal(
      canStartReview(
        {
          can_review: true,
          can_publish: false,
          can_confirm_safety: false,
          can_approve_safety_profiles: false,
          can_edit_safety_drafts: false,
          permitted_actions: {
            view_queue: true,
            view_detail: true,
            view_readiness: true,
            publish: false,
            confirm_safety_review: false,
            assign_safety_profiles: false,
            view_safety_library: true,
            view_safety_drafts: false,
            edit_safety_drafts: false,
            approve_safety_profiles: false,
            manage_safety_profiles: false,
            edit_practice_flow: true,
            edit_editorial_metadata: true,
            return_to_creator: true,
            start_review: true,
            request_changes: true,
            reject: false,
            add_note: true,
          },
        },
        legacy,
      ),
      true,
    );
  });
});

describe('confirmed lifecycle grants', () => {
  it('reads approve, publish, offline, and restore grants from editorial actions only', () => {
    const pending = editorial();
    assert.equal(reviewerCanApprove(pending), true);
    assert.equal(reviewerCanApproveAndPublish(pending), true);
    assert.equal(reviewerCanPublishApproved(pending), false);
    assert.equal(reviewerCanTakeOffline(pending), false);
    assert.equal(reviewerCanRestoreToApp(pending), false);

    const approved = editorial({
      editorial_status: 'approved',
      approval_current: true,
      permitted_actions: {
        approve: false,
        approve_and_publish: false,
        publish: true,
        publish_approved: true,
        take_offline: false,
        restore: false,
        start_review: false,
        request_changes: false,
        reject: false,
        add_note: true,
        edit_editorial_metadata: false,
      },
    });
    assert.equal(reviewerCanPublishApproved(approved), true);
    assert.equal(
      canPublishFromPermissions(
        pendingDetail().permissions,
        pendingDetail().publication,
        approved,
      ),
      true,
    );
  });

  it('does not treat approval without publication as already live', () => {
    const approved = pendingDetail({
      editorial_status: 'approved',
      review_status: 'pending_review',
      publication: {
        ...pendingDetail().publication,
        approval: {
          kind: 'editorial_approval',
          reviewer_user_id: 9,
          confirmed_at: TOKEN,
        },
        can_publish_now: true,
      },
    });
    assert.equal(isAlreadyLiveSession(approved), false);
  });

  it('keeps missing lifecycle grants from enabling new mutations', () => {
    const missing = parseContentReviewEditorialSummary({
      editorial_status: 'approved',
      permitted_actions: {
        start_review: false,
        request_changes: false,
        reject: false,
        publish: false,
        add_note: true,
        edit_editorial_metadata: true,
      },
    });
    assert.equal(reviewerCanApprove(missing), false);
    assert.equal(reviewerCanRestoreToApp(missing), false);
    assert.equal(reviewerCanTakeOffline(missing), false);
  });

  it('parses restoration blockers from the publication contract', () => {
    const contract = parseContentReviewPublicationContract({
      human_confirmation_required: true,
      confirmation_field: 'content_review_confirmed',
      permitted: true,
      technically_ready: true,
      lifecycle_eligible: false,
      can_publish_now: false,
      restoration_blockers: [
        { code: 'approval_required', message: 'Approve first', section: 'publication' },
      ],
    });
    assert.equal(contract.restoration_blockers?.[0]?.code, 'approval_required');
  });

  it('requires reapproval when an approved practice has a stale approval', () => {
    const stale = editorial({
      editorial_status: 'approved',
      approval_current: false,
      permitted_actions: {
        approve: true,
        approve_and_publish: false,
        publish: false,
        publish_approved: false,
        take_offline: false,
        restore: false,
        start_review: false,
        request_changes: false,
        reject: false,
        add_note: true,
        edit_editorial_metadata: true,
        edit_practice_flow: true,
      },
    });
    assert.equal(approvalRequiresReapproval(stale), true);
    assert.equal(reviewerCanApprove(stale), true);
    assert.equal(reviewerCanPublishApproved(stale), false);
    assert.equal(
      approvalRequiresReapproval(
        editorial({ editorial_status: 'in_review', approval_current: false }),
      ),
      false,
    );
    assert.equal(
      approvalRequiresReapproval(
        editorial({ editorial_status: 'approved', approval_current: true }),
      ),
      false,
    );
  });

  it('keeps approved unpublished editorial editing available from permitted_actions', () => {
    const approved = editorial({
      editorial_status: 'approved',
      approval_current: true,
      permitted_actions: {
        approve: false,
        approve_and_publish: false,
        publish_approved: true,
        edit_editorial_metadata: true,
        edit_practice_flow: true,
        add_note: true,
        start_review: false,
        request_changes: false,
        reject: false,
        publish: true,
      },
    });
    assert.equal(
      reviewerCanEditEditorialMetadata({
        editorial: approved,
        reviewStatus: 'pending_review',
        editorialStatus: 'approved',
      }),
      true,
    );
    assert.equal(
      reviewerCanEditPracticeFlow({
        editorial: approved,
        reviewStatus: 'pending_review',
        editorialStatus: 'approved',
      }),
      true,
    );
  });
});

describe('lifecycle mutation wiring', () => {
  it('posts the confirmed endpoints and never auto-starts review on load', () => {
    const api = readFileSync(join(process.cwd(), 'src/lib/api/studioContentReview.ts'), 'utf8');
    const workspace = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewWorkspace.tsx'),
      'utf8',
    );
    assert.match(api, /\/approve\//);
    assert.match(api, /\/offline\//);
    assert.match(api, /\/restore\//);
    assert.match(api, /expected_updated_at: tokens.expected_updated_at/);
    assert.equal(typeof approveContentReviewSession, 'function');
    assert.equal(typeof takeContentReviewSessionOffline, 'function');
    assert.equal(typeof restoreContentReviewSession, 'function');
    assert.match(workspace, /approveContentReviewSession/);
    assert.match(workspace, /takeContentReviewSessionOffline/);
    assert.match(workspace, /restoreContentReviewSession/);
    const summary = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewSummaryStep.tsx'),
      'utf8',
    );
    assert.match(summary, /approvalRequiresReapproval/);
    assert.match(summary, /lifecycle.approveAgain/);
    assert.match(summary, /lifecycle.reapprovalBody/);
    assert.match(workspace, /lifecycle.offlineTitle/);
    assert.match(workspace, /restore.confirmTitle/);
    assert.doesNotMatch(workspace, /startContentReviewSession\([^)]*useEffect/);
    assert.doesNotMatch(workspace, /approveContentReviewSession\([^)]*useEffect/);
  });

  it('keeps creator-facing approved labels compatible', () => {
    const session = parseStudioGuidedSession({
      id: 4,
      session_id: 'creator',
      title: 'Creator practice',
      status: 'available',
      editorial_status: 'approved',
      editorial: { editorial_status: 'approved', can_edit: false, can_resubmit: false },
    });
    assert.equal(session?.editorial_status ?? session?.editorial?.editorial_status, 'approved');
  });
});
