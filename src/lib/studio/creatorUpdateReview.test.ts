import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  hasCreatorUpdatesReviewStudioAccess,
  hasCreatorUpdatesStudioAccess,
  parseStudioAccess,
} from '@/lib/api/studioBootstrap';
import {
  CREATOR_UPDATES_REVIEW_HREF,
  resolveStudioHomeTab,
  studioHomeView,
} from '@/lib/studio/studioAreas';
import {
  CREATOR_UPDATES_REVIEW_NAV,
  resolveStudioNavActiveId,
  studioNavigationItemIds,
} from '@/lib/studio/studioNavigation';
import { creatorUpdateExternalHostname } from '@/lib/studio/creatorUpdate';
import {
  creatorUpdateReviewChangedFields,
  creatorUpdateReviewDetailPath,
  creatorUpdateReviewItemHref,
  creatorUpdateReviewListRequestPath,
  creatorUpdateReviewPublicVersion,
  creatorUpdateReviewQueueHref,
  creatorUpdateReviewVisibleRows,
  parseCreatorUpdatePublisherIdentity,
  parseCreatorUpdateReviewFilter,
  parseCreatorUpdateReviewListPage,
  parseCreatorUpdateReviewRecord,
  parseCreatorUpdateReviewSearchParams,
  validateCreatorUpdateReviewFeedback,
  type CreatorUpdateReviewRecord,
} from '@/lib/studio/creatorUpdateReview';

function access(studio_access: Record<string, unknown>) {
  return parseStudioAccess({ studio_access });
}

function source(file: string): string {
  return readFileSync(join(process.cwd(), file), 'utf8');
}

function creatorUpdateExternalHostnameSafe(): string | null {
  return creatorUpdateExternalHostname('https://example.com/workshop');
}

const PENDING = {
  id: 11,
  kind: 'invitation',
  status: 'pending_review',
  publisher_id: 4,
  created_by_id: 4,
  world_signal_id: null,
  title: 'Sunday workshop',
  body: 'A free gathering.',
  image_url: 'https://cdn.example.com/workshop.jpg',
  external_url: 'https://example.com/workshop',
  expires_at: '2027-02-02T00:00:00+02:00',
  promotion_ends_at: '2027-01-20T00:00:00+02:00',
  approved: null,
  published_at: null,
  promotion_starts_at: null,
  promotion_ended_at: null,
  withdrawn_at: null,
  review_feedback: null,
  created_at: '2026-12-20T10:00:00+00:00',
  updated_at: '2026-12-25T10:00:00+00:00',
  publicly_available: false,
  promotion_eligible: false,
  permitted_actions: {
    approve: true,
    request_changes: true,
    reject: true,
    withdraw: false,
    end_promotion: false,
  },
};

const LIVE_EDIT = {
  ...PENDING,
  id: 12,
  world_signal_id: 90,
  title: 'Sunday workshop updated',
  body: 'A free gathering with tea.',
  published_at: '2026-12-01T10:00:00+00:00',
  publicly_available: true,
  promotion_eligible: true,
  approved: {
    title: 'Sunday workshop',
    body: 'A free gathering.',
    image_url: 'https://cdn.example.com/workshop.jpg',
    external_url: 'https://example.com/workshop',
    expires_at: '2027-02-02T00:00:00+02:00',
    promotion_ends_at: '2027-01-20T00:00:00+02:00',
  },
  permitted_actions: {
    approve: true,
    request_changes: true,
    reject: true,
    withdraw: true,
    end_promotion: true,
  },
};

function record(value: unknown): CreatorUpdateReviewRecord {
  const parsed = parseCreatorUpdateReviewRecord(value);
  assert.ok(parsed);
  return parsed;
}

const reviewOnly = access({
  enabled: true,
  capabilities: { guided_sessions: false, challenges: false, recipes: false },
  creator_updates: {
    enabled: true,
    can_create: false,
    can_review: true,
    can_publish: false,
  },
});

const publishOnly = access({
  enabled: true,
  capabilities: { guided_sessions: false, challenges: false, recipes: false },
  creator_updates: {
    enabled: true,
    can_create: false,
    can_review: false,
    can_publish: true,
  },
});

const creatorOnly = access({
  enabled: true,
  capabilities: { guided_sessions: true },
  creator_updates: {
    enabled: true,
    can_create: true,
    can_review: false,
    can_publish: false,
  },
});

describe('creator updates review access', () => {
  it('opens for review-only and publish-only accounts without can_create', () => {
    assert.equal(hasCreatorUpdatesReviewStudioAccess(reviewOnly), true);
    assert.equal(hasCreatorUpdatesStudioAccess(reviewOnly), false);
    assert.equal(studioHomeView(reviewOnly).showCreatorUpdatesReview, true);
    assert.equal(studioHomeView(reviewOnly).showCreatorUpdates, false);
    assert.equal(studioHomeView(reviewOnly).showContentManagement, true);
    assert.equal(studioHomeView(reviewOnly).showNeutralEmpty, false);
    assert.equal(resolveStudioHomeTab(null, reviewOnly), 'manage');
    assert.equal(studioNavigationItemIds(reviewOnly).includes('updates-review'), true);
    assert.equal(studioNavigationItemIds(reviewOnly).includes('updates'), false);

    assert.equal(hasCreatorUpdatesReviewStudioAccess(publishOnly), true);
    assert.equal(hasCreatorUpdatesStudioAccess(publishOnly), false);
    assert.equal(studioNavigationItemIds(publishOnly).includes('updates-review'), true);
    assert.equal(resolveStudioHomeTab('manage', publishOnly), 'manage');
  });

  it('denies creator-only accounts and keeps creator routes separate', () => {
    assert.equal(hasCreatorUpdatesReviewStudioAccess(creatorOnly), false);
    assert.equal(hasCreatorUpdatesStudioAccess(creatorOnly), true);
    assert.equal(studioHomeView(creatorOnly).showCreatorUpdatesReview, false);
    assert.equal(studioNavigationItemIds(creatorOnly).includes('updates-review'), false);
    assert.equal(resolveStudioNavActiveId('/studio/updates/review', null, creatorOnly), 'updates-review');
    assert.equal(CREATOR_UPDATES_REVIEW_HREF, '/studio/updates/review');
    assert.equal(CREATOR_UPDATES_REVIEW_NAV.href, CREATOR_UPDATES_REVIEW_HREF);

    const parentLayout = source('src/app/studio/updates/layout.tsx');
    assert.equal(parentLayout.includes('CreatorUpdateCapabilityGate'), false);
    assert.match(source('src/app/studio/updates/new/page.tsx'), /CreatorUpdateCapabilityGate/);
    assert.match(source('src/app/studio/updates/[id]/page.tsx'), /CreatorUpdateCapabilityGate/);
    assert.match(source('src/app/studio/updates/review/layout.tsx'), /CreatorUpdateReviewCapabilityGate/);
    assert.equal(
      source('src/app/studio/updates/review/layout.tsx').includes('CreatorUpdateCapabilityGate'),
      false,
    );
    const creatorGate = source('src/components/studio/updates/CreatorUpdateCapabilityGate.tsx');
    assert.match(creatorGate, /hasCreatorUpdatesStudioAccess/);
    const reviewGate = source('src/components/studio/updates/CreatorUpdateReviewCapabilityGate.tsx');
    assert.match(reviewGate, /hasCreatorUpdatesReviewStudioAccess/);
    assert.equal(reviewGate.includes('hasCreatorUpdatesStudioAccess'), false);
  });
});

describe('creator updates review queue contract', () => {
  it('defaults to pending review and paginates with the backend query', () => {
    assert.equal(parseCreatorUpdateReviewFilter(null), 'pending_review');
    assert.equal(parseCreatorUpdateReviewFilter('published'), 'published');
    assert.equal(parseCreatorUpdateReviewFilter('draft'), 'pending_review');
    assert.deepEqual(
      parseCreatorUpdateReviewSearchParams(new URLSearchParams('')),
      { filter: 'pending_review', page: 1 },
    );
    assert.deepEqual(
      parseCreatorUpdateReviewSearchParams(new URLSearchParams('status=rejected&page=3')),
      { filter: 'rejected', page: 3 },
    );
    assert.equal(
      creatorUpdateReviewListRequestPath({ filter: 'pending_review', page: 2, pageSize: 20 }),
      '/api/studio/content-review/creator-updates/?page=2&page_size=20&status=pending_review',
    );
    assert.equal(
      creatorUpdateReviewListRequestPath({ filter: 'all', page: 1, pageSize: 20 }),
      '/api/studio/content-review/creator-updates/?page=1&page_size=20&status=all',
    );
    assert.equal(creatorUpdateReviewQueueHref(), '/studio/updates/review');
    assert.equal(
      creatorUpdateReviewQueueHref({ filter: 'withdrawn', page: 2 }),
      '/studio/updates/review?status=withdrawn&page=2',
    );
    assert.equal(
      creatorUpdateReviewItemHref(11, { filter: 'pending_review', page: 2 }),
      '/studio/updates/review/11?page=2',
    );
    assert.equal(creatorUpdateReviewDetailPath(11), '/api/studio/content-review/creator-updates/11/');
  });

  it('parses editorial list rows and hides mismatched backend statuses', () => {
    const page = parseCreatorUpdateReviewListPage({
      results: [PENDING, { ...PENDING, id: 13, status: 'published' }],
      total_count: 2,
      current_page: 1,
      page_size: 20,
      has_more: false,
    });
    assert.equal(page?.results.length, 2);
    assert.equal(page?.results[0]?.permittedActions.approve, true);
    assert.equal(
      creatorUpdateReviewVisibleRows(page?.results ?? [], 'pending_review').map((row) => row.id).join(','),
      '11',
    );
    assert.equal(creatorUpdateReviewVisibleRows(page?.results ?? [], 'all').length, 2);
  });
});

describe('creator updates review workspace contract', () => {
  it('keeps the approved public version separate from proposed edits', () => {
    const live = record(LIVE_EDIT);
    const publicVersion = creatorUpdateReviewPublicVersion(live);
    assert.ok(publicVersion);
    assert.equal(publicVersion.title, 'Sunday workshop');
    assert.equal(publicVersion.body, 'A free gathering.');
    assert.notEqual(publicVersion.title, live.title);
    const changed = creatorUpdateReviewChangedFields(live);
    assert.equal(changed?.title, true);
    assert.equal(changed?.body, true);
    assert.equal(changed?.image, false);
    assert.equal(changed?.url, false);
    const urlChanged = creatorUpdateReviewChangedFields(
      record({
        ...LIVE_EDIT,
        external_url: 'https://example.com/new-workshop',
      }),
    );
    assert.equal(urlChanged?.url, true);

    const first = record(PENDING);
    assert.equal(creatorUpdateReviewPublicVersion(first), null);
    assert.equal(creatorUpdateReviewChangedFields(first), null);
  });

  it('never substitutes reviewer identity for the publisher', () => {
    const missing = parseCreatorUpdatePublisherIdentity(PENDING);
    assert.equal(missing.displayName, null);
    assert.equal(missing.photoUrl, null);
    const named = parseCreatorUpdatePublisherIdentity({
      ...PENDING,
      publisher_display_name: 'Noa Lee',
      publisher_photo_url: 'https://cdn.example.com/noa.jpg',
    });
    assert.equal(named.displayName, 'Noa Lee');
    assert.equal(named.photoUrl, 'https://cdn.example.com/noa.jpg');
    const email = parseCreatorUpdatePublisherIdentity({
      ...PENDING,
      publisher_display_name: 'reviewer@inigo.example',
    });
    assert.equal(email.displayName, null);

    const workspace = source('src/components/studio/updates/CreatorUpdateReviewWorkspace.tsx');
    assert.equal(workspace.includes('creatorIdentity'), false);
    assert.equal(workspace.includes('useStudioAccess'), false);
    assert.equal(workspace.includes('photoURL'), false);
    assert.match(workspace, /publisherDisplayName/);
    assert.match(workspace, /identityUnavailable/);
    assert.match(workspace, /CreatorUpdatePreview/);
    assert.match(workspace, /publicVersionHeading/);
    assert.match(workspace, /proposedVersionHeading/);
    assert.match(workspace, /CreatorUpdateReviewExternalLink/);
    assert.match(workspace, /ReviewImageAndLink/);
    assert.match(workspace, /object-fit|studio-update-review__image/);
    const link = source('src/components/studio/updates/CreatorUpdateReviewExternalLink.tsx');
    assert.match(link, /rel="noopener noreferrer"/);
    assert.match(link, /openLinkForReview/);
    assert.match(link, /isValidHttpsUrl/);
    assert.match(link, /dir="ltr"/);
    assert.equal(link.includes('fetch('), false);
    assert.equal(link.includes('window.open'), false);
    assert.equal(creatorUpdateExternalHostnameSafe(), 'example.com');
    const css = source('src/app/studio/studio.css');
    assert.match(css, /studio-update-review-link\.studio-update-review__field--changed/);
    const previewCall = workspace.slice(workspace.indexOf('publicVersion ?'));
    assert.match(previewCall, /title=\{publicVersion\.title\}/);
    assert.equal(previewCall.includes('title={record.title}'), true);
  });

  it('uses server permitted_actions and validates feedback', () => {
    const pending = record(PENDING);
    assert.equal(pending.permittedActions.approve, true);
    assert.equal(pending.permittedActions.request_changes, true);
    assert.equal(pending.permittedActions.reject, true);
    assert.equal(pending.permittedActions.withdraw, false);
    assert.equal(pending.permittedActions.end_promotion, false);

    const reviewActions = record({
      ...PENDING,
      permitted_actions: {
        approve: false,
        request_changes: true,
        reject: true,
        withdraw: false,
        end_promotion: false,
      },
    });
    assert.equal(reviewActions.permittedActions.approve, false);
    assert.equal(reviewActions.permittedActions.request_changes, true);

    assert.equal(validateCreatorUpdateReviewFeedback(''), 'required');
    assert.equal(validateCreatorUpdateReviewFeedback('   '), 'required');
    assert.equal(validateCreatorUpdateReviewFeedback('x'.repeat(2001)), 'tooLong');
    assert.equal(validateCreatorUpdateReviewFeedback('Please add the venue.'), null);

    const workspace = source('src/components/studio/updates/CreatorUpdateReviewWorkspace.tsx');
    assert.match(workspace, /permittedActions\.approve/);
    assert.match(workspace, /permittedActions\.request_changes/);
    assert.match(workspace, /permittedActions\.reject/);
    assert.match(workspace, /permittedActions\.end_promotion/);
    assert.match(workspace, /permittedActions\.withdraw/);
    assert.match(workspace, /validateCreatorUpdateReviewFeedback/);
    assert.match(workspace, /concurrency_conflict/);
    assert.match(workspace, /busyAction/);
    assert.match(workspace, /StudioConfirmDialog/);
    assert.match(workspace, /useStudioUnsavedFlag/);
    assert.match(workspace, /promotionVsWithdraw/);
  });
});

describe('creator updates review network and copy', () => {
  it('loads the queue only on the review screen and detail only when selected', () => {
    const files = [
      'src/lib/studio/studioNavigation.ts',
      'src/components/studio/StudioSidebar.tsx',
      'src/components/studio/StudioWorkspaceLayout.tsx',
      'src/components/studio/CreatorHome.tsx',
      'src/app/studio/updates/layout.tsx',
    ];
    for (const file of files) {
      const text = source(file);
      assert.equal(text.includes('listCreatorUpdateReviews'), false, file);
      assert.equal(text.includes('getCreatorUpdateReview'), false, file);
      assert.equal(text.includes('/api/studio/content-review/creator-updates'), false, file);
      assert.equal(text.includes('setInterval'), false, file);
    }
    const queue = source('src/components/studio/updates/CreatorUpdateReviewQueue.tsx');
    assert.match(queue, /listCreatorUpdateReviews/);
    assert.equal(queue.includes('getCreatorUpdateReview'), false);
    assert.equal(queue.includes('setInterval'), false);
    assert.match(queue, /emptyPendingTitle/);
    const workspace = source('src/components/studio/updates/CreatorUpdateReviewWorkspace.tsx');
    assert.match(workspace, /getCreatorUpdateReview/);
    assert.equal(workspace.includes('listCreatorUpdateReviews'), false);
    assert.equal(workspace.includes('setInterval'), false);
    const api = source('src/lib/api/studioCreatorUpdateReview.ts');
    const paths = source('src/lib/studio/creatorUpdateReview.ts');
    assert.match(paths, /\/api\/studio\/content-review\/creator-updates\//);
    assert.match(api, /expected_updated_at/);
    assert.match(api, /feedback/);
    assert.match(paths, /approve\//);
    assert.match(paths, /request-changes\//);
    assert.match(paths, /reject\//);
    assert.match(paths, /withdraw\//);
    assert.match(paths, /end-promotion\//);
  });

  it('uses the requested Hebrew and English review copy', () => {
    const he = JSON.parse(source('messages/studio.he.json')) as {
      nav: Record<string, string>;
      updatesReview: Record<string, string>;
    };
    const en = JSON.parse(source('messages/studio.en.json')) as {
      nav: Record<string, string>;
      updatesReview: Record<string, string>;
    };
    assert.equal(he.nav.communityUpdatesReview, 'אישור עדכוני קהילה');
    assert.equal(en.nav.communityUpdatesReview, 'Community Updates Review');
    assert.equal(he.updatesReview.filterPending, 'ממתינים לאישור');
    assert.equal(he.updatesReview.filterChanges, 'נדרשו תיקונים');
    assert.equal(he.updatesReview.filterPublished, 'פורסמו');
    assert.equal(he.updatesReview.filterRejected, 'נדחו');
    assert.equal(he.updatesReview.filterWithdrawn, 'הוסרו');
    assert.equal(he.updatesReview.filterAll, 'הכל');
    assert.equal(he.updatesReview.actionApprove, 'אישור ופרסום');
    assert.equal(he.updatesReview.actionRequestChanges, 'החזרה לתיקונים');
    assert.equal(he.updatesReview.actionReject, 'דחייה');
    assert.equal(he.updatesReview.actionEndPromotion, 'הפסקת קידום');
    assert.equal(he.updatesReview.actionWithdraw, 'הסרת פרסום');
    assert.equal(en.updatesReview.actionApprove, 'Approve and publish');
    assert.equal(he.updatesReview.externalLinkHeading, 'קישור חיצוני');
    assert.equal(he.updatesReview.openLinkForReview, 'פתיחת הקישור לבדיקה');
    assert.equal(en.updatesReview.externalLinkHeading, 'External link');
    assert.equal(en.updatesReview.openLinkForReview, 'Open link for review');
  });
});
