import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseContentReviewSessionDetail } from '@/lib/api/studioContentReview';
import {
  restoreSectionVisible,
  restoreToAppReadiness,
} from '@/lib/studio/contentReviewRestore';
import {
  approvalRequiresReapproval,
  reviewerCanApprove,
  reviewerCanEditEditorialMetadata,
  reviewerCanRestoreToApp,
} from '@/lib/studio/contentReviewLifecycle';
import en from '../../../messages/studio.en.json';
import he from '../../../messages/studio.he.json';

const TOKEN = '2026-12-22T00:11:22.123456+00:00';

function offlineDetail(overrides: Record<string, unknown> = {}) {
  return parseContentReviewSessionDetail(
    {
      id: 88,
      session_id: 'ram',
      review_status: 'offline',
      permissions: {
        can_review: true,
        can_publish: true,
        permitted_actions: {
          view_queue: true,
          view_detail: true,
          view_readiness: true,
          publish: false,
          confirm_safety_review: true,
          assign_safety_profiles: true,
          edit_practice_flow: true,
          edit_editorial_metadata: true,
        },
      },
      creator: { user_id: 3, username: 'alex', email: null, display_name: 'Alex' },
      creator_metadata: {
        title: 'RAM',
        description: 'A calm practice',
        duration: '0:10:00',
        duration_minutes: 10,
        duration_seconds: 600,
        language: 'en',
      },
      editorial_metadata: { access_tier: 'free', is_new: false, owner_user_id: 3 },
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
            profile_code: 'guided_gentle_mantra',
            sort_order: 0,
            has_public_approved_version: true,
            approved_title_en: 'Gentle mantra',
          },
        ],
      },
      practice_flow: { flow_curation_state: 'not_suitable', flow_eligible: false },
      readiness: {
        overall_state: 'blocked',
        blocking_issue_count: 1,
        sections: {
          safety: {
            state: 'blocked',
            issues: [
              {
                code: 'safety_review_unconfirmed',
                severity: 'blocking',
                message: 'Confirm safety',
                section: 'safety',
              },
            ],
          },
          publication: {
            state: 'blocked',
            issues: [
              {
                code: 'previously_published_offline',
                severity: 'blocking',
                message: 'Offline',
                section: 'publication',
              },
            ],
          },
        },
      },
      publication: {
        status: 'available',
        is_available: false,
        published_at: TOKEN,
        restoration_blockers: [
          {
            code: 'safety_review_incomplete',
            message: 'Confirm safety',
            section: 'safety',
          },
        ],
      },
      editorial: {
        editorial_status: 'approved',
        approval_current: false,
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
          restore: false,
        },
      },
      ...overrides,
    },
    88,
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

describe('offline restore readiness', () => {
  it('explains remaining restoration blockers and does not invent a restore grant', () => {
    const restore = restoreToAppReadiness(offlineDetail(), cleanWorkspace);
    assert.equal(restore.advertised, false);
    assert.equal(restore.enabled, false);
    assert.deepEqual(
      restore.blockers.map((item) => item.code),
      ['safety_review_incomplete'],
    );
    assert.equal(restore.blockers[0]?.step, 'safety');
  });

  it('keeps unsaved safety edits as a restore blocker linked to the safety step', () => {
    const restore = restoreToAppReadiness(offlineDetail(), {
      ...cleanWorkspace,
      dirtySafety: true,
    });
    assert.deepEqual(restore.unsavedSteps, ['safety']);
    assert.equal(restore.enabled, false);
  });

  it('enables restore only when the server grants restore and blockers are clear', () => {
    const ready = offlineDetail({
      publication: {
        status: 'available',
        is_available: false,
        published_at: TOKEN,
        restoration_blockers: [],
      },
      editorial: {
        editorial_status: 'approved',
        approval_current: true,
        permitted_actions: {
          start_review: false,
          request_changes: false,
          reject: false,
          publish: false,
          add_note: true,
          edit_editorial_metadata: true,
          restore: true,
        },
      },
      readiness: { overall_state: 'ready', blocking_issue_count: 0, sections: {} },
    });
    const restore = restoreToAppReadiness(ready, cleanWorkspace);
    assert.equal(restore.advertised, true);
    assert.equal(restore.enabled, true);
  });

  it('discovers historical Itamar-style offline rows from restoration blockers', () => {
    const historical = offlineDetail({
      review_status: 'unavailable',
      publication: {
        status: 'available',
        is_available: false,
        published_at: null,
        restoration_blockers: [
          {
            code: 'approval_required',
            message: 'Restore requires current editorial approval.',
          },
        ],
      },
      editorial: {
        editorial_status: 'pending_review',
        approval_current: false,
        permitted_actions: {
          approve: true,
          restore: false,
          start_review: false,
          request_changes: false,
          reject: false,
          publish: false,
          add_note: true,
          edit_editorial_metadata: true,
        },
      },
    });
    assert.equal(restoreSectionVisible(historical), true);
    const restore = restoreToAppReadiness(historical, cleanWorkspace);
    assert.equal(restore.enabled, false);
    assert.equal(restore.blockers[0]?.code, 'approval_required');
    assert.equal(restore.blockers[0]?.step, 'summary');
  });

  it('lets a historical offline session finish requirements, receive approval, and restore', () => {
    const historical = offlineDetail({
      review_status: 'offline',
      publication: {
        status: 'available',
        is_available: false,
        published_at: TOKEN,
        restoration_blockers: [
          {
            code: 'approval_required',
            message: 'Restore requires current editorial approval.',
            section: 'publication',
          },
        ],
      },
      editorial: {
        editorial_status: 'in_review',
        approval_current: false,
        permitted_actions: {
          approve: true,
          restore: false,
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
      },
    });
    assert.equal(restoreSectionVisible(historical), true);
    assert.equal(reviewerCanApprove(historical.editorial), true);
    assert.equal(
      reviewerCanEditEditorialMetadata({
        editorial: historical.editorial,
        reviewStatus: historical.review_status,
        editorialStatus: historical.editorial?.editorial_status,
      }),
      true,
    );
    const blocked = restoreToAppReadiness(historical, cleanWorkspace);
    assert.equal(blocked.enabled, false);
    assert.equal(blocked.blockers[0]?.code, 'approval_required');

    const approved = offlineDetail({
      review_status: 'offline',
      publication: {
        status: 'available',
        is_available: false,
        published_at: TOKEN,
        restoration_blockers: [],
      },
      editorial: {
        editorial_status: 'approved',
        approval_current: true,
        permitted_actions: {
          approve: false,
          restore: true,
          start_review: false,
          request_changes: false,
          reject: false,
          publish: false,
          add_note: true,
          edit_editorial_metadata: true,
        },
      },
      readiness: { overall_state: 'ready', blocking_issue_count: 0, sections: {} },
    });
    assert.equal(reviewerCanRestoreToApp(approved.editorial), true);
    assert.equal(restoreToAppReadiness(approved, cleanWorkspace).enabled, true);
  });

  it('asks for reapproval before restoring an offline practice with stale approval', () => {
    const stale = offlineDetail({
      review_status: 'offline',
      publication: {
        status: 'available',
        is_available: false,
        published_at: TOKEN,
        restoration_blockers: [
          {
            code: 'approval_stale',
            message: 'Approval is no longer current.',
            section: 'publication',
          },
        ],
      },
      editorial: {
        editorial_status: 'approved',
        approval_current: false,
        permitted_actions: {
          approve: true,
          restore: false,
          start_review: false,
          request_changes: false,
          reject: false,
          publish: false,
          add_note: true,
          edit_editorial_metadata: true,
        },
      },
    });
    assert.equal(
      approvalRequiresReapproval(stale.editorial, {
        restorationBlockers: stale.publication.restoration_blockers,
      }),
      true,
    );
    assert.equal(reviewerCanApprove(stale.editorial), true);
    const restore = restoreToAppReadiness(stale, cleanWorkspace);
    assert.equal(restore.enabled, false);
    assert.equal(restore.blockers[0]?.code, 'approval_stale');
    assert.equal(restore.blockers[0]?.step, 'summary');
  });

  it('ships bilingual restore copy and queue discovery actions', () => {
    assert.equal(en.contentReview.restore.cta, 'Restore to the app');
    assert.equal(he.contentReview.restore.cta, 'החזרה לאפליקציה');
    assert.equal(he.contentReview.publication.blockers.approval_stale, 'התרגול השתנה אחרי האישור. עברו על העדכונים ואשרו אותו מחדש לפני ההחזרה לאפליקציה.');
    assert.equal(en.contentReview.publication.blockers.approval_stale, 'The practice changed after approval. Review the updates and approve it again before restoring it to the app.');
    assert.equal(en.contentReview.filterSearchPlaceholder, 'Search by title, instructor, or guide');
    assert.equal(he.contentReview.filterSearchPlaceholder, 'חיפוש לפי כותרת, מדריך או מדריכה');
    assert.equal(en.contentReview.lifecycle.approveAgain, 'Approve again');
    assert.equal(he.contentReview.lifecycle.approveAgain, 'אישור מחדש');
    assert.equal(en.contentReview.queueFilters.published, 'Published');
    assert.equal(he.contentReview.queueFilters.offline, 'הוסרו מהאפליקציה');
    assert.equal(he.sessions.ownershipFilter.created_for_others, 'תרגולים שהעליתי עבור אחרים');
    const queue = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewQueue.tsx'),
      'utf8',
    );
    const library = readFileSync(
      join(process.cwd(), 'src/components/studio/MyGuidedSessions.tsx'),
      'utf8',
    );
    assert.match(queue, /management/);
    assert.match(queue, /requires_attention|DEFAULT_MANAGEMENT_FILTER/);
    assert.match(queue, /searchPublishedCta/);
    assert.match(library, /created_for_others/);
    assert.match(library, /emptyMineHint/);
    assert.match(library, /statusOffline/);
    assert.match(library, /created_on_behalf/);
    const metadata = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewMetadataStep.tsx'),
      'utf8',
    );
    const workspace = readFileSync(
      join(process.cwd(), 'src/components/studio/content-review/ContentReviewWorkspace.tsx'),
      'utf8',
    );
    assert.match(metadata, /reviewStatus === 'offline'/);
    assert.match(workspace, /shouldApplyWorkspaceRefresh/);
    assert.match(workspace, /restoreContentReviewSession/);
    assert.match(workspace, /\/restore\/|restoreContentReviewSession/);
  });
});
