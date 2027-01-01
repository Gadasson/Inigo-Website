import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  approveContentReviewMediaReplacement,
  canApproveContentReviewMediaReplacement,
  mergeContentReviewMediaReplacementRefresh,
  parseContentReviewHistoryResponse,
  parseContentReviewQueueItem,
  parseContentReviewSessionDetail,
  rejectContentReviewMediaReplacement,
} from '@/lib/api/studioContentReview';
import { parseContentReviewQueueSearchParams, toContentReviewQueueApiParams } from '@/lib/studio/contentReviewEditor';
import en from '../../../messages/studio.en.json';
import he from '../../../messages/studio.he.json';

describe('media replacement review contract', () => {
  it('preserves multiple tasks and a replacement summary on one queue row', () => {
    const item = parseContentReviewQueueItem({ id: 8, review_tasks: ['initial_publication', 'media_replacement', 'restoration'], review_task_type: 'multiple', media_replacement: { id: 22, generation: 'g2', media_role: 'video', status: 'ready_for_review', submitted_at: '2027-01-01T00:00:00Z' } });
    assert.deepEqual(item?.review_tasks, ['initial_publication', 'media_replacement', 'restoration']);
    assert.equal(item?.review_task_type, 'multiple');
    assert.equal(item?.media_replacement?.media_role, 'video');
  });

  it('preserves the task filter while converting it to the backend query', () => {
    const state = parseContentReviewQueueSearchParams(new URLSearchParams('management=all&task_type=media_replacement&q=RAM&page=2'));
    assert.equal(state.task_type, 'media_replacement');
    assert.deepEqual(toContentReviewQueueApiParams(state), { language: undefined, creator: undefined, q: 'RAM', task_type: 'media_replacement', page: 2, page_size: 20, management: 'all' });
  });

  it('parses history actors and only persisted media revision timestamps', () => {
    const history = parseContentReviewHistoryResponse({ media_replacements: [{ revision_id: 3, generation: 'g3', media_role: 'audio', status: 'promoted', submitted_at: '2027-01-01T00:00:00Z', submitted_by: { user_id: 5, display_name: 'A' }, reviewed_at: null, reviewed_by: null, rejection_reason: '', self_approval: true }] }, 8);
    assert.equal(history.media_replacements[0]?.submitted_by?.display_name, 'A');
    assert.equal(history.media_replacements[0]?.reviewed_at, null);
    assert.equal(history.media_replacements[0]?.self_approval, true);
  });

  it('treats backend eligibility as authoritative for authorized and blocked self-approval', () => {
    const detail = (approval: Record<string, unknown>) => parseContentReviewSessionDetail({ media_replacement: { id: 3, generation: 'g3', media_role: 'audio', status: 'ready_for_review', approval }, review_scope: { kind: 'media_replacement' } }, 8).media_replacement?.approval;
    const authorized = detail({ eligible: true, self_approval_required: true, self_approval: true });
    assert.equal(authorized?.eligible, true);
    assert.equal(authorized?.self_approval_required, true);
    assert.equal(authorized?.self_approval, true);
    const blocked = detail({ eligible: false, self_approval_required: true, self_approval: false, blocking_reasons: [{ code: 'self_approval_permission_required', message: 'Permission required.' }] });
    assert.equal(blocked?.eligible, false);
    assert.equal(blocked?.self_approval, false);
    assert.equal(blocked?.blocking_reasons[0]?.code, 'self_approval_permission_required');
  });

  it('refreshes stale self-approval permissions and opens confirmation only for the current authorized response', () => {
    const response = (authorized: boolean) => parseContentReviewSessionDetail({
      id: 29,
      review_status: 'ready_for_review',
      permissions: {
        can_review: true,
        can_confirm_safety: true,
        permitted_actions: {
          approve_media_replacement: authorized,
          reject_media_replacement: true,
        },
      },
      review_scope: { kind: 'media_replacement' },
      media_replacement: {
        id: 44,
        generation: 'revision-generation-9',
        media_role: 'video',
        status: 'ready_for_review',
        approval: authorized
          ? { eligible: true, blocking_reasons: [], self_approval_required: true, self_approval: true, required_confirmation: ['flow_metadata'] }
          : { eligible: false, blocking_reasons: [{ code: 'self_approval_permission_required', message: 'Self-approval permission required.' }], self_approval_required: true, self_approval: false, required_confirmation: ['flow_metadata'] },
      },
      practice_flow: { flow_curation_state: 'approved', flow_eligible: true, flow_roles: ['peak'], energy_direction: 'building', intensity: 'moderate' },
    }, 29);

    const detailBeforeGrant = response(false);
    assert.equal(detailBeforeGrant.review_status, 'ready_for_review');
    assert.equal(detailBeforeGrant.permissions.permitted_actions.approve_media_replacement, false);
    assert.equal(detailBeforeGrant.media_replacement?.approval.blocking_reasons[0]?.code, 'self_approval_permission_required');
    assert.equal(canApproveContentReviewMediaReplacement(detailBeforeGrant), false);

    // This is the fresh GET detail payload after Django grants self-approval.
    const refreshedDetail = response(true);
    assert.equal(refreshedDetail.media_replacement?.approval.eligible, true);
    assert.equal(refreshedDetail.media_replacement?.approval.self_approval_required, true);
    assert.equal(refreshedDetail.media_replacement?.approval.self_approval, true);
    assert.deepEqual(refreshedDetail.media_replacement?.approval.required_confirmation, ['flow_metadata']);
    assert.equal(refreshedDetail.permissions.permitted_actions.approve_media_replacement, true);
    assert.equal(canApproveContentReviewMediaReplacement(refreshedDetail), true);

    const detailWithLocalWork = {
      ...detailBeforeGrant,
      creator_metadata: { ...detailBeforeGrant.creator_metadata, title: 'Locally edited title' },
      practice_flow: { ...detailBeforeGrant.practice_flow, intensity: 'high' },
    };
    const permissionRefresh = mergeContentReviewMediaReplacementRefresh(detailWithLocalWork, refreshedDetail);
    assert.equal(permissionRefresh.permissions.permitted_actions.approve_media_replacement, true);
    assert.equal(permissionRefresh.media_replacement?.approval.eligible, true);
    assert.equal(permissionRefresh.creator_metadata.title, 'Locally edited title');
    assert.equal(permissionRefresh.practice_flow.intensity, 'high');
  });

  it('uses the exact review route and requires explicit flow snapshot confirmation', async () => {
    const originalFetch = globalThis.fetch;
    let requestedUrl = '';
    let requestedBody = '';
    globalThis.fetch = (async (input, init) => {
      requestedUrl = String(input);
      requestedBody = String(init?.body ?? '');
      return new Response(JSON.stringify({ id: 8, review_status: 'offline', permissions: {}, creator_metadata: {}, taxonomy: {}, media: {}, safety: {}, practice_flow: {}, publication: {}, readiness: {}, review_scope: { kind: 'restoration' } }), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    try {
      await approveContentReviewMediaReplacement(8, 22, { generation: 'g2', confirm_flow_metadata: true, confirmed_flow_metadata: { flow_roles: [] } }, 'token');
      assert.match(requestedUrl, /guided-sessions\/8\/media-replacements\/22\/approve\/$/);
      assert.deepEqual(JSON.parse(requestedBody), { generation: 'g2', confirm_flow_metadata: true, confirmed_flow_metadata: { flow_roles: [] } });
    } finally { globalThis.fetch = originalFetch; }
  });

  it('sends rejection generation and reviewer reason to the exact endpoint', async () => {
    const originalFetch = globalThis.fetch;
    let requestedUrl = '';
    let requestedBody = '';
    globalThis.fetch = (async (input, init) => {
      requestedUrl = String(input);
      requestedBody = String(init?.body ?? '');
      return new Response(JSON.stringify({ id: 8, permissions: {}, creator_metadata: {}, taxonomy: {}, media: {}, safety: {}, practice_flow: {}, publication: {}, readiness: {}, review_scope: { kind: 'restoration' } }), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    try {
      await rejectContentReviewMediaReplacement(8, 22, { generation: 'g2', rejection_reason: 'Replace the damaged section.' }, 'token');
      assert.match(requestedUrl, /guided-sessions\/8\/media-replacements\/22\/reject\/$/);
      assert.deepEqual(JSON.parse(requestedBody), { generation: 'g2', rejection_reason: 'Replace the damaged section.' });
    } finally { globalThis.fetch = originalFetch; }
  });

  it('keeps review permissions, signed previews lazy, and restoration separate from media approval', () => {
    const panel = readFileSync(join(process.cwd(), 'src/components/studio/content-review/ContentReviewMediaReplacementPanel.tsx'), 'utf8');
    assert.match(panel, /canApproveContentReviewMediaReplacement\(detail\)/);
    assert.match(panel, /replacement\.approval\.self_approval \? <p/);
    assert.doesNotMatch(panel, /submitterIsCreator|creator\.user_id/);
    const historyPanel = readFileSync(join(process.cwd(), 'src/components/studio/content-review/ContentReviewHistoryPanel.tsx'), 'utf8');
    assert.match(historyPanel, /item\.self_approval \?/);
    const api = readFileSync(join(process.cwd(), 'src/lib/api/studioContentReview.ts'), 'utf8');
    assert.match(api, /approve_media_replacement === true/);
    assert.match(api, /media_replacement\?\.approval\.eligible === true/);
    assert.match(panel, /refreshPermissions/);
    assert.match(panel, /self_approval_permission_required/);
    assert.match(panel, /setDialog\('approve'\)/);
    assert.match(panel, /preload="none"/);
    assert.match(panel, /confirm_flow_metadata: true/);
    assert.match(panel, /stale_generation/);
    assert.match(panel, /setDialog\('approve'\)/);
    const dialog = readFileSync(join(process.cwd(), 'src/components/studio/StudioConfirmDialog.tsx'), 'utf8');
    assert.match(dialog, /confirmBusy \|\| confirmDisabled/);
    assert.match(dialog, /className="studio-confirm-dialog__btn studio-confirm-dialog__btn--secondary"[\s\S]{0,100}disabled=\{confirmBusy\}/);
    assert.doesNotMatch(panel, /window\.(confirm|alert)/);
    const workspace = readFileSync(join(process.cwd(), 'src/components/studio/content-review/ContentReviewWorkspace.tsx'), 'utf8');
    assert.match(workspace, /ContentReviewMediaReplacementPanel/);
    assert.match(workspace, /onReviewRefreshed=\{applyMediaReplacementRefresh\}/);
    assert.match(workspace, /restoreContentReviewSession/);
    const creatorPublish = readFileSync(join(process.cwd(), 'src/components/studio/guided-session/GuidedSessionShareSection.tsx'), 'utf8');
    assert.match(creatorPublish, /session\.media_replacement/);
    assert.match(creatorPublish, /onNavigateMedia/);
    assert.match(creatorPublish, /isPreviouslyPublishedOffline \? <p>\{tReview\('mediaReview\.staysOffline'\)\}/);
    assert.match(creatorPublish, /legacyReplacement \? tReview\('mediaReview\.legacySubmitted'\)/);
    const creatorMedia = readFileSync(join(process.cwd(), 'src/components/studio/guided-session/LiveMediaReplacement.tsx'), 'utf8');
    assert.match(creatorMedia, /<article className="creator-workspace__replacement-current">[\s\S]*?replaceVideo/);
    assert.match(creatorMedia, /hasReplacementProposalContent\([\s\S]*?showCoverProposal/);
    assert.match(creatorMedia, /hasReplacementProposalContent\([\s\S]*?showPrimaryProposal/);
  });

  it('ships localized review and offline-after-approval copy', () => {
    assert.equal(en.contentReview.mediaReview.approved, 'Media replacement approved successfully');
    assert.equal(he.contentReview.mediaReview.approved, 'החלפת המדיה אושרה בהצלחה');
    assert.equal(he.contentReview.mediaReview.stillOffline, 'התרגול עדיין אינו באוויר.');
    assert.equal(he.contentReview.mediaReview.selfApprovalNotice, 'אתה מאשר החלפת מדיה שהגשת בעצמך. האישור יתועד בהיסטוריית הטיפול.');
    assert.equal(he.contentReview.mediaReview.refreshPermissions, 'רענון הרשאות הבדיקה');
    assert.equal(en.contentReview.mediaReview.refreshPermissions, 'Refresh review permissions');
    assert.equal(en.contentReview.mediaReview.confirmFlow.includes('explicitly confirm'), true);
  });
});
