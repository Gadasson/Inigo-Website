import {
  CREATOR_UPDATE_PAGE_SIZE,
  CREATOR_UPDATE_PAGE_SIZE_MAX,
  creatorUpdatePendingLiveEdit,
  parseCreatorUpdateRecord,
  type CreatorUpdateApprovedSnapshot,
  type CreatorUpdateRecord,
} from '@/lib/studio/creatorUpdate';
import { creatorUpdateVideosEqual } from '@/lib/studio/creatorUpdateVideo';

export const CREATOR_UPDATE_REVIEW_FEEDBACK_MAX = 2000;

export const CREATOR_UPDATE_REVIEW_FILTERS = [
  'pending_review',
  'changes_requested',
  'published',
  'rejected',
  'withdrawn',
  'all',
] as const;
export type CreatorUpdateReviewFilter = (typeof CREATOR_UPDATE_REVIEW_FILTERS)[number];

export const CREATOR_UPDATE_EDITORIAL_ACTIONS = [
  'approve',
  'request_changes',
  'reject',
  'withdraw',
  'end_promotion',
] as const;
export type CreatorUpdateEditorialAction = (typeof CREATOR_UPDATE_EDITORIAL_ACTIONS)[number];

export type CreatorUpdateEditorialActions = Record<CreatorUpdateEditorialAction, boolean>;

export type CreatorUpdateReviewRecord = Omit<CreatorUpdateRecord, 'permittedActions'> & {
  permittedActions: CreatorUpdateEditorialActions;
  publisherDisplayName: string | null;
  publisherPhotoUrl: string | null;
  createdByDisplayName: string | null;
  createdByAvatarUrl: string | null;
};

export type CreatorUpdateReviewListPage = {
  results: CreatorUpdateReviewRecord[];
  totalCount: number;
  currentPage: number;
  pageSize: number;
  hasMore: boolean;
};

export type CreatorUpdateReviewListQuery = {
  filter: CreatorUpdateReviewFilter;
  page: number;
  pageSize: number;
};

export type CreatorUpdateReviewChangedFields = {
  title: boolean;
  body: boolean;
  image: boolean;
  video: boolean;
  url: boolean;
  expires: boolean;
  promotion: boolean;
};

export type CreatorUpdateReviewFeedbackIssue = 'required' | 'tooLong';

const EMPTY_EDITORIAL_ACTIONS: CreatorUpdateEditorialActions = {
  approve: false,
  request_changes: false,
  reject: false,
  withdraw: false,
  end_promotion: false,
};

const CREATOR_UPDATE_REVIEW_QUEUE_PATH = '/api/studio/content-review/creator-updates/';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asTrimmedString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function httpsUrl(value: unknown): string | null {
  const trimmed = asTrimmedString(value);
  return trimmed?.startsWith('https://') ? trimmed : null;
}

function usefulPublicName(value: unknown): string | null {
  const trimmed = asTrimmedString(value);
  if (!trimmed || trimmed.includes('@')) return null;
  return trimmed;
}

function nestedRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null;
}

/**
 * Publisher public identity from the review payload, when the backend sends it.
 * Never falls back to the reviewing administrator.
 */
export function parseCreatorUpdatePublisherIdentity(value: unknown): {
  displayName: string | null;
  photoUrl: string | null;
} {
  if (!isRecord(value)) return { displayName: null, photoUrl: null };
  const nested = nestedRecord(value.publisher);
  const combined = [nested?.first_name, nested?.last_name]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .map((part) => part.trim())
    .join(' ');
  const displayName =
    usefulPublicName(value.publisher_display_name) ||
    usefulPublicName(value.publisher_public_display_name) ||
    usefulPublicName(nested?.public_display_name) ||
    usefulPublicName(nested?.display_name) ||
    usefulPublicName(combined);
  const photoUrl =
    httpsUrl(value.publisher_avatar_url) ||
    publicAvatarUrl(value.publisher_avatar_url) ||
    httpsUrl(value.publisher_photo_url) ||
    publicAvatarUrl(value.publisher_photo_url) ||
    httpsUrl(value.publisher_profile_image) ||
    publicAvatarUrl(value.publisher_profile_image) ||
    httpsUrl(nested?.profile_image) ||
    publicAvatarUrl(nested?.avatar_url) ||
    httpsUrl(nested?.photo_url);
  return { displayName, photoUrl };
}

function publicAvatarUrl(value: unknown): string | null {
  const trimmed = asTrimmedString(value);
  if (!trimmed) return null;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return trimmed;
  return null;
}

/** Operator identity only when the backend explicitly supplies a public name. */
export function parseCreatorUpdateCreatedByIdentity(value: unknown): {
  displayName: string | null;
  photoUrl: string | null;
} {
  if (!isRecord(value)) return { displayName: null, photoUrl: null };
  const nested = nestedRecord(value.created_by);
  return {
    displayName:
      usefulPublicName(value.created_by_display_name) ||
      usefulPublicName(nested?.display_name) ||
      usefulPublicName(nested?.public_display_name),
    photoUrl:
      publicAvatarUrl(value.created_by_avatar_url) ||
      publicAvatarUrl(nested?.avatar_url) ||
      publicAvatarUrl(nested?.profile_image),
  };
}

function parseEditorialActions(value: unknown): CreatorUpdateEditorialActions {
  if (!isRecord(value)) return { ...EMPTY_EDITORIAL_ACTIONS };
  return {
    approve: value.approve === true,
    request_changes: value.request_changes === true,
    reject: value.reject === true,
    withdraw: value.withdraw === true,
    end_promotion: value.end_promotion === true,
  };
}

export function isCreatorUpdateReviewFilter(value: unknown): value is CreatorUpdateReviewFilter {
  return (
    value === 'pending_review' ||
    value === 'changes_requested' ||
    value === 'published' ||
    value === 'rejected' ||
    value === 'withdrawn' ||
    value === 'all'
  );
}

export function parseCreatorUpdateReviewFilter(
  value: string | null | undefined,
): CreatorUpdateReviewFilter {
  return isCreatorUpdateReviewFilter(value) ? value : 'pending_review';
}

export function parseCreatorUpdateReviewRecord(value: unknown): CreatorUpdateReviewRecord | null {
  const base = parseCreatorUpdateRecord(value);
  if (!base || !isRecord(value)) return null;
  const identity = parseCreatorUpdatePublisherIdentity(value);
  const createdBy = parseCreatorUpdateCreatedByIdentity(value);
  return {
    ...base,
    permittedActions: parseEditorialActions(value.permitted_actions),
    publisherDisplayName: identity.displayName,
    publisherPhotoUrl: identity.photoUrl,
    createdByDisplayName: createdBy.displayName,
    createdByAvatarUrl: createdBy.photoUrl,
  };
}

export function parseCreatorUpdateReviewListPage(value: unknown): CreatorUpdateReviewListPage | null {
  if (!isRecord(value) || !Array.isArray(value.results)) return null;
  const results: CreatorUpdateReviewRecord[] = [];
  for (const row of value.results) {
    const parsed = parseCreatorUpdateReviewRecord(row);
    if (parsed) results.push(parsed);
  }
  const totalCount =
    typeof value.total_count === 'number' && Number.isFinite(value.total_count)
      ? Math.max(0, Math.round(value.total_count))
      : results.length;
  const currentPage =
    typeof value.current_page === 'number' && Number.isInteger(value.current_page) && value.current_page > 0
      ? value.current_page
      : 1;
  const pageSize =
    typeof value.page_size === 'number' && Number.isInteger(value.page_size) && value.page_size > 0
      ? Math.min(value.page_size, CREATOR_UPDATE_PAGE_SIZE_MAX)
      : CREATOR_UPDATE_PAGE_SIZE;
  return {
    results,
    totalCount,
    currentPage,
    pageSize,
    hasMore: value.has_more === true,
  };
}

export function creatorUpdateReviewListRequestPath(query: CreatorUpdateReviewListQuery): string {
  const params = new URLSearchParams();
  params.set('page', String(Math.max(1, query.page)));
  params.set(
    'page_size',
    String(Math.min(CREATOR_UPDATE_PAGE_SIZE_MAX, Math.max(1, query.pageSize))),
  );
  params.set('status', query.filter);
  return `${CREATOR_UPDATE_REVIEW_QUEUE_PATH}?${params.toString()}`;
}

export function creatorUpdateReviewDetailPath(id: number): string {
  return `${CREATOR_UPDATE_REVIEW_QUEUE_PATH}${id}/`;
}

export function creatorUpdateReviewApprovePath(id: number): string {
  return `${creatorUpdateReviewDetailPath(id)}approve/`;
}

export function creatorUpdateReviewRequestChangesPath(id: number): string {
  return `${creatorUpdateReviewDetailPath(id)}request-changes/`;
}

export function creatorUpdateReviewRejectPath(id: number): string {
  return `${creatorUpdateReviewDetailPath(id)}reject/`;
}

export function creatorUpdateReviewWithdrawPath(id: number): string {
  return `${creatorUpdateReviewDetailPath(id)}withdraw/`;
}

export function creatorUpdateReviewEndPromotionPath(id: number): string {
  return `${creatorUpdateReviewDetailPath(id)}end-promotion/`;
}

export function creatorUpdateReviewQueueHref(query: {
  filter?: CreatorUpdateReviewFilter;
  page?: number;
} = {}): string {
  const filter = query.filter ?? 'pending_review';
  const page = query.page && query.page > 1 ? query.page : 1;
  const params = new URLSearchParams();
  if (filter !== 'pending_review') params.set('status', filter);
  if (page > 1) params.set('page', String(page));
  const suffix = params.toString();
  return suffix ? `/studio/updates/review?${suffix}` : '/studio/updates/review';
}

export function parseCreatorUpdateReviewSearchParams(params: {
  get(name: string): string | null;
}): { filter: CreatorUpdateReviewFilter; page: number } {
  const filter = parseCreatorUpdateReviewFilter(params.get('status'));
  const rawPage = params.get('page');
  const page = rawPage && /^\d+$/.test(rawPage) ? Math.max(1, Number(rawPage)) : 1;
  return { filter, page };
}

export function creatorUpdateReviewItemHref(
  id: number,
  query: { filter?: CreatorUpdateReviewFilter; page?: number } = {},
): string {
  const queue = creatorUpdateReviewQueueHref(query);
  const suffix = queue.includes('?') ? queue.slice(queue.indexOf('?')) : '';
  return `/studio/updates/review/${id}${suffix}`;
}

/** Keep queue rows aligned with the selected filter, including `status=all`. */
export function creatorUpdateReviewVisibleRows(
  rows: readonly CreatorUpdateReviewRecord[],
  filter: CreatorUpdateReviewFilter,
): CreatorUpdateReviewRecord[] {
  if (filter === 'all') return [...rows];
  return rows.filter((row) => row.status === filter);
}

export function creatorUpdateReviewPublicVersion(
  record: Pick<CreatorUpdateReviewRecord, 'publishedAt' | 'approved'>,
): CreatorUpdateApprovedSnapshot | null {
  if (!record.publishedAt || !record.approved) return null;
  return record.approved;
}

export function creatorUpdateReviewChangedFields(
  record: Pick<
    CreatorUpdateReviewRecord,
    | 'publishedAt'
    | 'status'
    | 'approved'
    | 'title'
    | 'body'
    | 'imageUrl'
    | 'video'
    | 'externalUrl'
    | 'expiresAt'
    | 'promotionEndsAt'
  >,
): CreatorUpdateReviewChangedFields | null {
  const approved = creatorUpdateReviewPublicVersion(record);
  if (!approved || !creatorUpdatePendingLiveEdit(record)) return null;
  return {
    title: record.title.trim() !== approved.title.trim(),
    body: record.body.trim() !== approved.body.trim(),
    image: (record.imageUrl ?? '') !== (approved.imageUrl ?? ''),
    video: !creatorUpdateVideosEqual(record.video ?? null, approved.video ?? null),
    url: (record.externalUrl ?? '') !== (approved.externalUrl ?? ''),
    expires: (record.expiresAt ?? '') !== (approved.expiresAt ?? ''),
    promotion: (record.promotionEndsAt ?? '') !== (approved.promotionEndsAt ?? ''),
  };
}

export function validateCreatorUpdateReviewFeedback(
  value: string,
): CreatorUpdateReviewFeedbackIssue | null {
  const trimmed = value.trim();
  if (!trimmed) return 'required';
  if (trimmed.length > CREATOR_UPDATE_REVIEW_FEEDBACK_MAX) return 'tooLong';
  return null;
}

export function creatorUpdateReviewListTitle(record: CreatorUpdateReviewRecord): string {
  return record.title.trim();
}

/** Queue thumbnail: image or video poster only. */
export function creatorUpdateReviewListImage(record: CreatorUpdateReviewRecord): string | null {
  return record.imageUrl ?? record.video?.thumbnailUrl ?? record.video?.posterUrl ?? null;
}

export function creatorUpdateReviewListHasVideo(record: CreatorUpdateReviewRecord): boolean {
  return record.video != null && !record.imageUrl;
}
