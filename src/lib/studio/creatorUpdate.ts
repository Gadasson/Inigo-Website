import { parseIsoDateParts, reportingDateInTimeZone } from '@/lib/studio/creatorImpact';
import {
  RECIPE_COVER_MAX_BYTES,
  RECIPE_COVER_MAX_EDGE_PX,
  RECIPE_COVER_MAX_PIXELS,
  RECIPE_COVER_MIME_TYPES,
  validateRecipeCoverMeta,
} from '@/lib/studio/recipeEditor';
import { parseCreatorUpdateVideo, type CreatorUpdateVideo } from '@/lib/studio/creatorUpdateVideo';

export const CREATOR_UPDATE_TIME_ZONE = 'Asia/Jerusalem';
export const CREATOR_UPDATE_TITLE_MAX = 100;
export const CREATOR_UPDATE_BODY_MAX = 1000;
export const CREATOR_UPDATE_URL_MAX = 500;
export const CREATOR_UPDATE_PAGE_SIZE = 20;
export const CREATOR_UPDATE_PAGE_SIZE_MAX = 50;
export const CREATOR_UPDATE_IMAGE_MAX_BYTES = RECIPE_COVER_MAX_BYTES;
export const CREATOR_UPDATE_IMAGE_MIME_TYPES = RECIPE_COVER_MIME_TYPES;
/** Default invitation promotion length. The server applies this from first publication. */
export const CREATOR_UPDATE_DEFAULT_PROMOTION_DAYS = 30;

export const CREATOR_UPDATE_KINDS = ['community_message', 'invitation'] as const;
export type CreatorUpdateKind = (typeof CREATOR_UPDATE_KINDS)[number];

export const CREATOR_UPDATE_STATUSES = [
  'draft',
  'pending_review',
  'changes_requested',
  'rejected',
  'published',
  'withdrawn',
] as const;
export type CreatorUpdateStatus = (typeof CREATOR_UPDATE_STATUSES)[number];

export const CREATOR_UPDATE_LIST_FILTERS = ['all', 'published', 'pending_review', 'draft'] as const;
export type CreatorUpdateListFilter = (typeof CREATOR_UPDATE_LIST_FILTERS)[number];

export const CREATOR_UPDATE_ACTIONS = [
  'edit',
  'submit',
  'delete',
  'withdraw',
  'end_promotion',
  'upload_image',
  'upload_video',
  'remove_video',
  'retry_video',
] as const;
export type CreatorUpdateAction = (typeof CREATOR_UPDATE_ACTIONS)[number];

export type CreatorUpdatePermittedActions = Record<CreatorUpdateAction, boolean>;

export type CreatorUpdateApprovedSnapshot = {
  title: string;
  body: string;
  imageUrl: string | null;
  video: CreatorUpdateVideo | null;
  externalUrl: string | null;
  expiresAt: string | null;
  promotionEndsAt: string | null;
};

export type CreatorUpdateRecord = {
  id: number;
  kind: CreatorUpdateKind;
  status: CreatorUpdateStatus;
  publisherId: number | null;
  createdById: number | null;
  publisherDisplayName: string | null;
  publisherAvatarUrl: string | null;
  createdByDisplayName: string | null;
  createdByAvatarUrl: string | null;
  worldSignalId: number | null;
  title: string;
  body: string;
  imageUrl: string | null;
  /** Working-copy video. Null for image-only or legacy records. */
  video: CreatorUpdateVideo | null;
  externalUrl: string | null;
  expiresAt: string | null;
  promotionEndsAt: string | null;
  approved: CreatorUpdateApprovedSnapshot | null;
  publishedAt: string | null;
  promotionStartsAt: string | null;
  promotionEndedAt: string | null;
  withdrawnAt: string | null;
  reviewFeedback: string | null;
  createdAt: string | null;
  updatedAt: string;
  publiclyAvailable: boolean;
  promotionEligible: boolean;
  permittedActions: CreatorUpdatePermittedActions;
};

export type CreatorUpdateListPage = {
  results: CreatorUpdateRecord[];
  totalCount: number;
  currentPage: number;
  pageSize: number;
  hasMore: boolean;
};

export type CreatorUpdateListQuery = {
  filter: CreatorUpdateListFilter;
  page: number;
  pageSize: number;
};

export type CreatorUpdatePublisherChoice = 'self' | 'inigo' | 'on_behalf';
export type CreatorUpdatePublisherSelection = CreatorUpdatePublisherChoice | null;
export const CREATOR_UPDATE_PUBLISHER_SEARCH_PATH = '/api/studio/creator-updates/publishers/';
export const CREATOR_UPDATE_PUBLISHER_SEARCH_LIMIT = 20;
export const CREATOR_UPDATE_PUBLISHER_SEARCH_LIMIT_MAX = 50;

export type CreatorUpdatePublisherOption = {
  userId: number;
  displayName: string;
  avatarUrl: string | null;
};

export type CreatorUpdatePublisherSearchQuery = {
  q: string;
  limit: number;
  offset: number;
};

export type CreatorUpdatePublisherSearchPage = {
  publishers: CreatorUpdatePublisherOption[];
  limit: number;
  offset: number;
  count: number;
};
export type CreatorUpdateRelevanceMode = 'open' | 'until_date';

export type CreatorUpdateFormValues = {
  kind: CreatorUpdateKind;
  title: string;
  body: string;
  externalUrl: string;
  expiresDate: string;
  relevanceMode: CreatorUpdateRelevanceMode;
  /** Stored server promotion deadline, preserved unless relevance settings change. */
  legacyPromotionEndsAt: string | null;
  publisher: CreatorUpdatePublisherSelection;
  publisherUserId: number | null;
  publisherDisplayName: string;
  publisherAvatarUrl: string | null;
};

export type CreatorUpdateFormIssue =
  | 'titleRequired'
  | 'titleTooLong'
  | 'bodyRequired'
  | 'bodyTooLong'
  | 'urlInvalid'
  | 'expiresDateMissing'
  | 'expiresDateInvalid'
  | 'expiresDatePast'
  | 'kindRequired'
  | 'publisherRequired';

export type CreatorUpdateWritePayload = {
  kind: CreatorUpdateKind;
  title: string;
  body: string;
  external_url: string;
  expires_at: string | null;
  /** Omitted on published edits so the server keeps the stored deadline. */
  promotion_ends_at?: string | null;
  publisher?: 'inigo' | 'on_behalf';
  publisher_user_id?: number;
  expected_updated_at?: string;
};

export type CreatorUpdatePromotionDisplay =
  | { kind: 'none' }
  | { kind: 'not_started' }
  | { kind: 'ended' }
  | { kind: 'remaining'; days: number };

const EMPTY_ACTIONS: CreatorUpdatePermittedActions = {
  edit: false,
  submit: false,
  delete: false,
  withdraw: false,
  end_promotion: false,
  upload_image: false,
  upload_video: false,
  remove_video: false,
  retry_video: false,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asTrimmedString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function asPositiveInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

export function isCreatorUpdateKind(value: unknown): value is CreatorUpdateKind {
  return value === 'community_message' || value === 'invitation';
}

export function isCreatorUpdateStatus(value: unknown): value is CreatorUpdateStatus {
  return (
    value === 'draft' ||
    value === 'pending_review' ||
    value === 'changes_requested' ||
    value === 'rejected' ||
    value === 'published' ||
    value === 'withdrawn'
  );
}

export function isCreatorUpdateListFilter(value: unknown): value is CreatorUpdateListFilter {
  return value === 'all' || value === 'published' || value === 'pending_review' || value === 'draft';
}

export function parseCreatorUpdateListFilter(
  value: string | null | undefined,
): CreatorUpdateListFilter {
  return isCreatorUpdateListFilter(value) ? value : 'all';
}

export function creatorUpdateListStatusParam(
  filter: CreatorUpdateListFilter,
): CreatorUpdateStatus | null {
  return filter === 'all' ? null : filter;
}

function parseActions(value: unknown): CreatorUpdatePermittedActions {
  if (!isRecord(value)) return { ...EMPTY_ACTIONS };
  return {
    edit: value.edit === true,
    submit: value.submit === true,
    delete: value.delete === true,
    withdraw: value.withdraw === true,
    end_promotion: value.end_promotion === true,
    upload_image: value.upload_image === true,
    upload_video: value.upload_video === true,
    remove_video: value.remove_video === true,
    retry_video: value.retry_video === true,
  };
}

function parseApproved(value: unknown): CreatorUpdateApprovedSnapshot | null {
  if (!isRecord(value)) return null;
  const video = parseCreatorUpdateVideo(value.video);
  return {
    title: typeof value.title === 'string' ? value.title : '',
    body: typeof value.body === 'string' ? value.body : '',
    // For approved videos `image_url` repeats the poster for older clients.
    imageUrl: video ? null : asTrimmedString(value.image_url),
    video,
    externalUrl: asTrimmedString(value.external_url),
    expiresAt: asTrimmedString(value.expires_at),
    promotionEndsAt: asTrimmedString(value.promotion_ends_at),
  };
}

export function parseCreatorUpdateRecord(value: unknown): CreatorUpdateRecord | null {
  if (!isRecord(value)) return null;
  const id = asPositiveInt(value.id);
  const updatedAt = asTrimmedString(value.updated_at);
  if (id == null || !isCreatorUpdateKind(value.kind) || !isCreatorUpdateStatus(value.status) || !updatedAt) {
    return null;
  }
  return {
    id,
    kind: value.kind,
    status: value.status,
    publisherId: asPositiveInt(value.publisher_id),
    createdById: asPositiveInt(value.created_by_id),
    publisherDisplayName: usefulCreatorUpdatePublicName(value.publisher_display_name),
    publisherAvatarUrl: creatorUpdatePublicAvatarUrl(value.publisher_avatar_url),
    createdByDisplayName: usefulCreatorUpdatePublicName(value.created_by_display_name),
    createdByAvatarUrl: creatorUpdatePublicAvatarUrl(value.created_by_avatar_url),
    worldSignalId: asPositiveInt(value.world_signal_id),
    title: typeof value.title === 'string' ? value.title : '',
    body: typeof value.body === 'string' ? value.body : '',
    imageUrl: asTrimmedString(value.image_url),
    video: parseCreatorUpdateVideo(value.video),
    externalUrl: asTrimmedString(value.external_url),
    expiresAt: asTrimmedString(value.expires_at),
    promotionEndsAt: asTrimmedString(value.promotion_ends_at),
    approved: parseApproved(value.approved),
    publishedAt: asTrimmedString(value.published_at),
    promotionStartsAt: asTrimmedString(value.promotion_starts_at),
    promotionEndedAt: asTrimmedString(value.promotion_ended_at),
    withdrawnAt: asTrimmedString(value.withdrawn_at),
    reviewFeedback: asTrimmedString(value.review_feedback),
    createdAt: asTrimmedString(value.created_at),
    updatedAt,
    publiclyAvailable: value.publicly_available === true,
    promotionEligible: value.promotion_eligible === true,
    permittedActions: parseActions(value.permitted_actions),
  };
}

export function parseCreatorUpdateListPage(value: unknown): CreatorUpdateListPage | null {
  if (!isRecord(value) || !Array.isArray(value.results)) return null;
  const results: CreatorUpdateRecord[] = [];
  for (const row of value.results) {
    const parsed = parseCreatorUpdateRecord(row);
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

export function creatorUpdateListQueryKey(query: CreatorUpdateListQuery): string {
  return `${query.filter}:${query.page}:${query.pageSize}`;
}

export function creatorUpdateListRequestPath(query: CreatorUpdateListQuery): string {
  const params = new URLSearchParams();
  params.set('page', String(Math.max(1, query.page)));
  params.set(
    'page_size',
    String(Math.min(CREATOR_UPDATE_PAGE_SIZE_MAX, Math.max(1, query.pageSize))),
  );
  const status = creatorUpdateListStatusParam(query.filter);
  if (status) params.set('status', status);
  return `/api/studio/creator-updates/?${params.toString()}`;
}

export function creatorUpdateDetailPath(id: number): string {
  return `/api/studio/creator-updates/${id}/`;
}

export function creatorUpdateImagePath(id: number): string {
  return `/api/studio/creator-updates/${id}/image/`;
}

export function creatorUpdateSubmitPath(id: number): string {
  return `/api/studio/creator-updates/${id}/submit/`;
}

export function creatorUpdateWithdrawPath(id: number): string {
  return `/api/studio/creator-updates/${id}/withdraw/`;
}

export function creatorUpdateEndPromotionPath(id: number): string {
  return `/api/studio/creator-updates/${id}/end-promotion/`;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function addCalendarDays(isoDate: string, days: number): string | null {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return null;
  const utc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return `${utc.getUTCFullYear()}-${pad(utc.getUTCMonth() + 1)}-${pad(utc.getUTCDate())}`;
}

function zonedDateTimeParts(
  ms: number,
  timeZone: string,
): { date: string; time: string; offset: string } | null {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  });
  const parts = formatter.formatToParts(new Date(ms));
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  const year = read('year');
  const month = read('month');
  const day = read('day');
  const hour = read('hour');
  const minute = read('minute');
  const second = read('second');
  const zone = read('timeZoneName');
  if (!year || !month || !day || !hour || !minute || !second) return null;
  const offsetMatch = /GMT([+-])(\d{1,2})(?::?(\d{2}))?/.exec(zone);
  const offset = offsetMatch
    ? `${offsetMatch[1]}${offsetMatch[2].padStart(2, '0')}:${(offsetMatch[3] ?? '00').padStart(2, '0')}`
    : '+00:00';
  return {
    date: `${year}-${month}-${day}`,
    time: `${hour}:${minute}:${second}`,
    offset,
  };
}

/** UTC instant of local midnight for a calendar date in `timeZone`. */
export function zonedMidnightUtcMs(
  isoDate: string,
  timeZone: string = CREATOR_UPDATE_TIME_ZONE,
): number | null {
  if (!parseIsoDateParts(isoDate)) return null;
  const start = Date.parse(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(start)) return null;
  let lo = start - 14 * 3_600_000;
  let hi = start + 14 * 3_600_000;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const parts = zonedDateTimeParts(mid, timeZone);
    if (!parts) return null;
    const stamp = `${parts.date}T${parts.time}`;
    if (stamp < `${isoDate}T00:00:00`) lo = mid + 1;
    else hi = mid;
  }
  const parts = zonedDateTimeParts(lo, timeZone);
  if (!parts || parts.date !== isoDate || parts.time !== '00:00:00') return null;
  return lo;
}

export function formatZonedIso(ms: number, timeZone: string = CREATOR_UPDATE_TIME_ZONE): string | null {
  const parts = zonedDateTimeParts(ms, timeZone);
  if (!parts) return null;
  return `${parts.date}T${parts.time}${parts.offset}`;
}

/**
 * Inclusive calendar date → exclusive next-midnight ISO timestamp in Asia/Jerusalem.
 * 2026-03-27 stays inclusive through that local day; DST is resolved by Intl.
 */
export function exclusiveEndIsoForInclusiveDate(
  isoDate: string,
  timeZone: string = CREATOR_UPDATE_TIME_ZONE,
): string | null {
  const nextDate = addCalendarDays(isoDate, 1);
  if (!nextDate) return null;
  const ms = zonedMidnightUtcMs(nextDate, timeZone);
  if (ms == null) return null;
  return formatZonedIso(ms, timeZone);
}

export function inclusiveDateFromExclusiveEnd(
  isoTimestamp: string | null | undefined,
  timeZone: string = CREATOR_UPDATE_TIME_ZONE,
): string | null {
  if (!isoTimestamp) return null;
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) return null;
  return reportingDateInTimeZone(ms - 1, timeZone);
}

function usefulCreatorDisplayName(
  value: string | null | undefined,
  email?: string | null,
): string {
  const trimmed = value?.trim() ?? '';
  if (!trimmed || trimmed.includes('@')) return '';
  if (email && trimmed.toLowerCase() === email.trim().toLowerCase()) return '';
  return trimmed;
}

/** Public preview name. Never falls back to an email address. */
export function creatorUpdatePreviewDisplayName(input: {
  official: boolean;
  officialLabel: string;
  bootstrapName?: string | null;
  authDisplayName?: string | null;
  authEmail?: string | null;
  fallback: string;
}): string {
  if (input.official) return input.officialLabel;
  return (
    usefulCreatorDisplayName(input.bootstrapName, input.authEmail) ||
    usefulCreatorDisplayName(input.authDisplayName, input.authEmail) ||
    input.fallback
  );
}

export function creatorUpdatePreviewPhotoUrl(input: {
  official: boolean;
  bootstrapPhotoUrl?: string | null;
  authPhotoUrl?: string | null;
}): string | null {
  if (input.official) return null;
  const bootstrap = input.bootstrapPhotoUrl?.trim() ?? '';
  if (bootstrap.startsWith('https://')) return bootstrap;
  const auth = input.authPhotoUrl?.trim() ?? '';
  if (auth.startsWith('https://') || auth.startsWith('http://')) return auth;
  return null;
}

export function usefulCreatorUpdatePublicName(value: unknown): string | null {
  const trimmed = asTrimmedString(value);
  if (!trimmed || trimmed.includes('@')) return null;
  return trimmed;
}

export function creatorUpdatePublicAvatarUrl(value: unknown): string | null {
  const trimmed = asTrimmedString(value);
  if (!trimmed) return null;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return trimmed;
  return null;
}

export function creatorUpdateCreatedOnBehalf(
  record: Pick<CreatorUpdateRecord, 'publisherId' | 'createdById'> | null | undefined,
): boolean {
  return Boolean(
    record?.publisherId && record.createdById && record.publisherId !== record.createdById,
  );
}

export function creatorUpdateOperatorIdentity(
  record: Pick<CreatorUpdateRecord, 'createdByDisplayName' | 'createdByAvatarUrl'> | null | undefined,
): { displayName: string; avatarUrl: string | null } | null {
  const displayName = usefulCreatorUpdatePublicName(record?.createdByDisplayName);
  if (!displayName) return null;
  return {
    displayName,
    avatarUrl: creatorUpdatePublicAvatarUrl(record?.createdByAvatarUrl),
  };
}

export function creatorUpdatePublisherSearchQueryKey(
  query: CreatorUpdatePublisherSearchQuery,
): string {
  return `${query.q.trim().toLowerCase()}:${query.limit}:${query.offset}`;
}

export function creatorUpdatePublisherSearchRequestPath(
  query: CreatorUpdatePublisherSearchQuery,
): string {
  const params = new URLSearchParams();
  params.set('q', query.q.trim());
  params.set(
    'limit',
    String(
      Math.min(
        CREATOR_UPDATE_PUBLISHER_SEARCH_LIMIT_MAX,
        Math.max(1, query.limit || CREATOR_UPDATE_PUBLISHER_SEARCH_LIMIT),
      ),
    ),
  );
  params.set('offset', String(Math.max(0, query.offset || 0)));
  const qs = params.toString();
  return qs ? `${CREATOR_UPDATE_PUBLISHER_SEARCH_PATH}?${qs}` : CREATOR_UPDATE_PUBLISHER_SEARCH_PATH;
}

export function parseCreatorUpdatePublisherOption(
  value: unknown,
): CreatorUpdatePublisherOption | null {
  if (!isRecord(value)) return null;
  const userId = asPositiveInt(value.user_id);
  if (userId == null) return null;
  return {
    userId,
    displayName: usefulCreatorUpdatePublicName(value.display_name) ?? '',
    avatarUrl: creatorUpdatePublicAvatarUrl(value.avatar_url),
  };
}

export function parseCreatorUpdatePublisherSearchPage(
  value: unknown,
): CreatorUpdatePublisherSearchPage | null {
  if (!isRecord(value) || !Array.isArray(value.publishers)) return null;
  const publishers: CreatorUpdatePublisherOption[] = [];
  for (const row of value.publishers) {
    const parsed = parseCreatorUpdatePublisherOption(row);
    if (parsed) publishers.push(parsed);
  }
  const limit =
    typeof value.limit === 'number' && Number.isInteger(value.limit) && value.limit > 0
      ? Math.min(value.limit, CREATOR_UPDATE_PUBLISHER_SEARCH_LIMIT_MAX)
      : CREATOR_UPDATE_PUBLISHER_SEARCH_LIMIT;
  const offset =
    typeof value.offset === 'number' && Number.isInteger(value.offset) && value.offset >= 0
      ? value.offset
      : 0;
  const count =
    typeof value.count === 'number' && Number.isFinite(value.count)
      ? Math.max(0, Math.round(value.count))
      : publishers.length;
  return { publishers, limit, offset, count };
}

export function creatorUpdateEditorPreviewIdentity(input: {
  record?: Pick<
    CreatorUpdateRecord,
    'publisherId' | 'createdById' | 'publisherDisplayName' | 'publisherAvatarUrl'
  > | null;
  publisher: CreatorUpdatePublisherSelection;
  selectedName?: string | null;
  selectedAvatarUrl?: string | null;
  officialLabel: string;
  bootstrapName?: string | null;
  bootstrapPhotoUrl?: string | null;
  authDisplayName?: string | null;
  authEmail?: string | null;
  authPhotoUrl?: string | null;
  fallback: string;
}): { name: string; photoUrl: string | null } {
  const storedName = usefulCreatorUpdatePublicName(input.record?.publisherDisplayName);
  if (storedName) {
    return {
      name: storedName,
      photoUrl: creatorUpdatePublicAvatarUrl(input.record?.publisherAvatarUrl),
    };
  }
  if (input.publisher === 'inigo') {
    return { name: input.officialLabel, photoUrl: null };
  }
  if (input.publisher === 'on_behalf') {
    return {
      name: usefulCreatorUpdatePublicName(input.selectedName) || input.fallback,
      photoUrl: creatorUpdatePublicAvatarUrl(input.selectedAvatarUrl),
    };
  }
  if (!input.publisher || creatorUpdateCreatedOnBehalf(input.record)) {
    return { name: input.fallback, photoUrl: null };
  }
  return {
    name: creatorUpdatePreviewDisplayName({
      official: false,
      officialLabel: input.officialLabel,
      bootstrapName: input.bootstrapName,
      authDisplayName: input.authDisplayName,
      authEmail: input.authEmail,
      fallback: input.fallback,
    }),
    photoUrl: creatorUpdatePreviewPhotoUrl({
      official: false,
      bootstrapPhotoUrl: input.bootstrapPhotoUrl,
      authPhotoUrl: input.authPhotoUrl,
    }),
  };
}

export function creatorUpdateExternalHostname(value: string): string | null {
  if (!isValidHttpsUrl(value)) return null;
  try {
    return new URL(value.trim()).hostname;
  } catch {
    return null;
  }
}

export function isValidHttpsUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > CREATOR_UPDATE_URL_MAX) return false;
  if (/\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function defaultCreatorUpdatePublisher(personalAllowed: boolean): CreatorUpdatePublisherSelection {
  return personalAllowed ? 'self' : null;
}

export function creatorUpdatePublisherSearchShouldLoad(input: {
  locked: boolean;
  disabled?: boolean;
  pickerOpen: boolean;
}): boolean {
  return input.locked !== true && input.disabled !== true && input.pickerOpen === true;
}

export function emptyCreatorUpdateForm(): CreatorUpdateFormValues {
  return {
    kind: 'invitation',
    title: '',
    body: '',
    externalUrl: '',
    expiresDate: '',
    relevanceMode: 'open',
    legacyPromotionEndsAt: null,
    publisher: 'self',
    publisherUserId: null,
    publisherDisplayName: '',
    publisherAvatarUrl: null,
  };
}

export function formFromCreatorUpdate(record: CreatorUpdateRecord): CreatorUpdateFormValues {
  const expiresDate = inclusiveDateFromExclusiveEnd(record.expiresAt) ?? '';
  return {
    kind: record.kind,
    title: record.title,
    body: record.body,
    externalUrl: record.externalUrl ?? '',
    expiresDate,
    relevanceMode: record.kind === 'invitation' && expiresDate ? 'until_date' : 'open',
    legacyPromotionEndsAt: record.kind === 'invitation' ? record.promotionEndsAt : null,
    publisher: 'self',
    publisherUserId: record.publisherId,
    publisherDisplayName: record.publisherDisplayName ?? '',
    publisherAvatarUrl: record.publisherAvatarUrl,
  };
}

export function creatorUpdateFormsEqual(
  left: CreatorUpdateFormValues,
  right: CreatorUpdateFormValues,
): boolean {
  return (
    left.kind === right.kind &&
    left.title === right.title &&
    left.body === right.body &&
    left.externalUrl === right.externalUrl &&
    left.expiresDate === right.expiresDate &&
    left.relevanceMode === right.relevanceMode &&
    left.legacyPromotionEndsAt === right.legacyPromotionEndsAt &&
    left.publisher === right.publisher &&
    left.publisherUserId === right.publisherUserId &&
    left.publisherDisplayName === right.publisherDisplayName &&
    left.publisherAvatarUrl === right.publisherAvatarUrl
  );
}

export function validateCreatorUpdateForm(
  values: CreatorUpdateFormValues,
  options: {
    requireComplete: boolean;
    requirePublisher?: boolean;
    now?: number;
    timeZone?: string;
  } = { requireComplete: false },
): CreatorUpdateFormIssue[] {
  const issues: CreatorUpdateFormIssue[] = [];
  const now = options.now ?? Date.now();
  const timeZone = options.timeZone ?? CREATOR_UPDATE_TIME_ZONE;
  const today = reportingDateInTimeZone(now, timeZone);
  if (!isCreatorUpdateKind(values.kind)) issues.push('kindRequired');
  if (
    options.requirePublisher &&
    (values.publisher == null ||
      (values.publisher === 'on_behalf' &&
        (values.publisherUserId == null || values.publisherUserId < 1)))
  ) {
    issues.push('publisherRequired');
  }
  const title = values.title.trim();
  const body = values.body.trim();
  if (options.requireComplete && !title) issues.push('titleRequired');
  if (title.length > CREATOR_UPDATE_TITLE_MAX) issues.push('titleTooLong');
  if (options.requireComplete && !body) issues.push('bodyRequired');
  if (body.length > CREATOR_UPDATE_BODY_MAX) issues.push('bodyTooLong');
  if (values.externalUrl.trim() && !isValidHttpsUrl(values.externalUrl)) issues.push('urlInvalid');

  const invitationUntilDate = values.kind === 'invitation' && values.relevanceMode === 'until_date';
  const expiresDate = values.kind === 'invitation' && values.relevanceMode === 'open' ? '' : values.expiresDate;
  if (invitationUntilDate && !expiresDate.trim()) issues.push('expiresDateMissing');
  if (expiresDate.trim()) {
    if (!parseIsoDateParts(expiresDate)) issues.push('expiresDateInvalid');
    else if (expiresDate < today) issues.push('expiresDatePast');
  }
  return issues;
}

function invitationExpiresDate(values: CreatorUpdateFormValues): string {
  if (values.kind === 'invitation' && values.relevanceMode === 'open') return '';
  return values.expiresDate.trim();
}

/**
 * Unpublished invitations send a stored explicit deadline when one exists.
 * New invitations send null so the server calculates promotion from first
 * publication. The client never clamps, restarts, or recomputes that window.
 */
export function creatorUpdateWritePromotionEndsAt(
  values: CreatorUpdateFormValues,
  record: Pick<CreatorUpdateRecord, 'kind' | 'promotionEndsAt'> | null,
): string | null {
  if (values.kind !== 'invitation') return null;
  const stored = record?.kind === 'invitation' ? record.promotionEndsAt : values.legacyPromotionEndsAt;
  return stored ?? null;
}

export function buildCreatorUpdateWritePayload(
  values: CreatorUpdateFormValues,
  options?: {
    expectedUpdatedAt?: string | null;
    allowOfficialPublisher?: boolean;
    allowOnBehalfPublisher?: boolean;
    timeZone?: string;
    record?: Pick<CreatorUpdateRecord, 'kind' | 'publishedAt' | 'promotionEndsAt'> | null;
  },
): CreatorUpdateWritePayload {
  const timeZone = options?.timeZone ?? CREATOR_UPDATE_TIME_ZONE;
  const expiresDate = invitationExpiresDate(values);
  const payload: CreatorUpdateWritePayload = {
    kind: values.kind,
    title: values.title.trim(),
    body: values.body.trim(),
    external_url: values.externalUrl.trim(),
    expires_at: expiresDate ? exclusiveEndIsoForInclusiveDate(expiresDate, timeZone) : null,
  };
  // Published invitations keep the stored deadline. Shortening expiration is
  // applied by the server at read time and must not rewrite promotion_ends_at.
  if (!options?.record?.publishedAt) {
    payload.promotion_ends_at = creatorUpdateWritePromotionEndsAt(values, options?.record ?? null);
  }
  if (options?.expectedUpdatedAt) payload.expected_updated_at = options.expectedUpdatedAt;
  // Publisher identity is create-only. PATCH must never send publisher fields.
  if (!options?.expectedUpdatedAt) {
    if (options?.allowOfficialPublisher && values.publisher === 'inigo') {
      payload.publisher = 'inigo';
    } else if (
      options?.allowOnBehalfPublisher &&
      values.publisher === 'on_behalf' &&
      values.publisherUserId != null &&
      values.publisherUserId > 0
    ) {
      payload.publisher = 'on_behalf';
      payload.publisher_user_id = values.publisherUserId;
    }
  }
  return payload;
}

export type CreatorUpdateMediaRemovalPayload =
  | { image: null; expected_updated_at: string }
  | { video: null; expected_updated_at: string };

export function creatorUpdatePatchPayload(
  payload: CreatorUpdateWritePayload | CreatorUpdateMediaRemovalPayload,
): CreatorUpdateWritePayload | CreatorUpdateMediaRemovalPayload {
  if ('image' in payload || 'video' in payload) return payload;
  const next = { ...payload };
  delete next.publisher;
  delete next.publisher_user_id;
  return next;
}

export function creatorUpdateFailureMessageKey(reasonCode: string | null | undefined):
  | 'errorOnBehalfForbidden'
  | 'errorCreatorUpdatesForbidden'
  | 'errorPublisherIneligible'
  | 'publisherLocked'
  | 'errorInigoUnavailable'
  | null {
  if (reasonCode === 'creator_updates_on_behalf_forbidden') {
    return 'errorOnBehalfForbidden';
  }
  if (reasonCode === 'creator_updates_forbidden') {
    return 'errorCreatorUpdatesForbidden';
  }
  if (reasonCode === 'ineligible_publisher' || reasonCode === 'invalid_publisher') {
    return 'errorPublisherIneligible';
  }
  if (reasonCode === 'publisher_immutable') return 'publisherLocked';
  if (reasonCode === 'inigo_publish_unavailable') return 'errorInigoUnavailable';
  return null;
}

export function creatorUpdateKindLocked(record: Pick<CreatorUpdateRecord, 'publishedAt'> | null): boolean {
  return Boolean(record?.publishedAt);
}

export function creatorUpdateHasLivePublication(
  record: Pick<CreatorUpdateRecord, 'publishedAt' | 'publiclyAvailable' | 'status'>,
): boolean {
  return Boolean(record.publishedAt) && record.status !== 'withdrawn';
}

export function creatorUpdatePendingLiveEdit(
  record: Pick<CreatorUpdateRecord, 'publishedAt' | 'status'>,
): boolean {
  return Boolean(record.publishedAt) && record.status !== 'published' && record.status !== 'withdrawn';
}

export function remainingPromotionDays(
  endsAt: string | null | undefined,
  now: number = Date.now(),
  timeZone: string = CREATOR_UPDATE_TIME_ZONE,
): number | null {
  if (!endsAt) return null;
  const endMs = Date.parse(endsAt);
  if (!Number.isFinite(endMs) || endMs <= now) return 0;
  const today = reportingDateInTimeZone(now, timeZone);
  const endDate = inclusiveDateFromExclusiveEnd(endsAt, timeZone);
  if (!endDate) return null;
  const start = parseIsoDateParts(today);
  const end = parseIsoDateParts(endDate);
  if (!start || !end) return null;
  const startUtc = Date.UTC(start.year, start.month - 1, start.day);
  const endUtc = Date.UTC(end.year, end.month - 1, end.day);
  return Math.max(0, Math.round((endUtc - startUtc) / 86_400_000) + 1);
}

export function creatorUpdatePromotionDisplay(
  record: Pick<
    CreatorUpdateRecord,
    | 'kind'
    | 'status'
    | 'publishedAt'
    | 'promotionEndedAt'
    | 'promotionEligible'
    | 'approved'
    | 'promotionEndsAt'
    | 'promotionStartsAt'
  >,
  now: number = Date.now(),
): CreatorUpdatePromotionDisplay {
  if (record.kind !== 'invitation') return { kind: 'none' };
  if (record.status === 'withdrawn') return { kind: 'none' };
  if (!record.publishedAt) {
    return record.status === 'pending_review' ? { kind: 'not_started' } : { kind: 'none' };
  }
  if (record.promotionEndedAt) return { kind: 'ended' };
  if (record.promotionEligible) {
    const days = remainingPromotionDays(
      record.approved?.promotionEndsAt ?? record.promotionEndsAt,
      now,
    );
    if (days == null) return { kind: 'ended' };
    if (days <= 0) return { kind: 'ended' };
    return { kind: 'remaining', days };
  }
  const endsAt = record.approved?.promotionEndsAt ?? record.promotionEndsAt;
  if (endsAt && Date.parse(endsAt) <= now) return { kind: 'ended' };
  if (record.promotionStartsAt && Date.parse(record.promotionStartsAt) > now) {
    return { kind: 'not_started' };
  }
  return { kind: 'ended' };
}

export function creatorUpdateListTitle(record: CreatorUpdateRecord): string {
  if (record.publiclyAvailable && record.approved?.title.trim()) return record.approved.title.trim();
  return record.title.trim();
}

/** List thumbnail: image, or the video poster. Lists never mount video. */
function videoListImage(video: CreatorUpdateVideo | null): string | null {
  return video?.thumbnailUrl ?? video?.posterUrl ?? null;
}

/** List rows show stills only: an image, or a video thumbnail or poster. */
export function creatorUpdateListImage(record: CreatorUpdateRecord): string | null {
  if (record.publiclyAvailable && record.approved) {
    const approved = record.approved.imageUrl ?? videoListImage(record.approved.video);
    if (approved) return approved;
  }
  return record.imageUrl ?? videoListImage(record.video);
}

export function creatorUpdateListHasVideo(record: CreatorUpdateRecord): boolean {
  if (record.publiclyAvailable && record.approved && (record.approved.imageUrl || record.approved.video)) {
    return record.approved.video != null && !record.approved.imageUrl;
  }
  return record.video != null && !record.imageUrl;
}

export function validateCreatorUpdateImageMeta(input: {
  mimeType: string;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
}): ReturnType<typeof validateRecipeCoverMeta> {
  return validateRecipeCoverMeta(input);
}

export function creatorUpdateImageAccept(): string {
  return 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
}

export { RECIPE_COVER_MAX_EDGE_PX as CREATOR_UPDATE_IMAGE_MAX_EDGE_PX };
export { RECIPE_COVER_MAX_PIXELS as CREATOR_UPDATE_IMAGE_MAX_PIXELS };
