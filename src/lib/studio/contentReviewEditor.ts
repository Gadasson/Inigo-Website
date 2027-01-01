import type {
  ContentReviewCreator,
  ContentReviewPerms,
  ContentReviewQueueParams,
  ContentReviewStatus,
} from '@/lib/api/studioContentReview';

import {
  hasContentReviewStudioAccess,
  type ContentReviewStudioAccess,
  type ParsedStudioAccess,
} from '@/lib/api/studioBootstrap';
import { CONTENT_REVIEW_HREF } from '@/lib/studio/studioAreas';
import {
  DEFAULT_MANAGEMENT_FILTER,
  EDITORIAL_QUEUE_AWAITING,
  EDITORIAL_QUEUE_FILTERS,
  LIFECYCLE_QUEUE_FILTERS,
  isManagementFilter,
  type ManagementFilter,
} from '@/lib/studio/contentReviewLifecycle';

export const CONTENT_REVIEW_PAGE_SIZE = 20;
export const CONTENT_REVIEW_SEARCH_DEBOUNCE_MS = 300;

export const CONTENT_REVIEW_STATUS_OPTIONS: ContentReviewStatus[] = [
  'pending_review',
  'offline',
  'live',
  'draft',
  'archived',
  'coming_soon',
  'unavailable',
];

export const CONTENT_REVIEW_EDITORIAL_FILTER_OPTIONS = [
  ...EDITORIAL_QUEUE_FILTERS,
] as const;

export const CONTENT_REVIEW_LIFECYCLE_FILTER_OPTIONS = [
  ...LIFECYCLE_QUEUE_FILTERS,
] as const;

export type ContentReviewQueueFilterState = {
  management: ManagementFilter;
  editorial_status: string;
  review_status: string;
  language: string;
  creator: string;
  q: string;
  page: number;
  task_type: '' | 'media_replacement' | 'restoration';
};

export const DEFAULT_CONTENT_REVIEW_FILTERS: ContentReviewQueueFilterState = {
  management: DEFAULT_MANAGEMENT_FILTER,
  editorial_status: EDITORIAL_QUEUE_AWAITING,
  review_status: '',
  language: '',
  creator: '',
  q: '',
  page: 1,
  task_type: '',
};

export function canAccessContentReviewArea(
  access: Pick<ParsedStudioAccess, 'enabled' | 'contentReview'> | null | undefined,
): boolean {
  return hasContentReviewStudioAccess(access);
}

export function canReviewContent(access: ContentReviewStudioAccess | ContentReviewPerms | null | undefined): boolean {
  return access?.can_review === true;
}

export function canPublishContentReview(
  access: ContentReviewStudioAccess | ContentReviewPerms | null | undefined,
): boolean {
  return access?.can_publish === true;
}

export function canConfirmSafetyReview(
  access: ContentReviewStudioAccess | ContentReviewPerms | null | undefined,
): boolean {
  return access?.can_confirm_safety === true;
}

export function canApproveSafetyProfiles(
  access: ContentReviewStudioAccess | ContentReviewPerms | null | undefined,
): boolean {
  return access?.can_approve_safety_profiles === true;
}

export function canEditSafetyDrafts(
  access: ContentReviewStudioAccess | ContentReviewPerms | null | undefined,
): boolean {
  return access?.can_edit_safety_drafts === true;
}

export function creatorDisplayName(creator: ContentReviewCreator | null | undefined): string {
  if (!creator) return '';
  const display = creator.display_name?.trim();
  if (display) return display;
  const username = creator.username?.trim();
  if (username) return username;
  const email = creator.email?.trim();
  if (email) return email;
  return '';
}

export function contentReviewPracticeLeadName(input: {
  instructor_summary?: { display_name?: string | null; instructor?: string | null } | null;
  creator_metadata?: { instructor?: string | null } | null;
  creator?: ContentReviewCreator | null;
}): string {
  const fromSummary =
    input.instructor_summary?.display_name?.trim() ||
    input.instructor_summary?.instructor?.trim() ||
    '';
  if (fromSummary) return fromSummary;
  const fromMetadata = input.creator_metadata?.instructor?.trim() || '';
  if (fromMetadata) return fromMetadata;
  return creatorDisplayName(input.creator);
}

export function contentReviewUploaderName(input: {
  uploaded_by?: { display_name?: string | null } | null;
}): string {
  return input.uploaded_by?.display_name?.trim() || '';
}

export function formatContentReviewDuration(
  minutes: number | null | undefined,
  seconds: number | null | undefined,
): string | null {
  if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0) {
    const whole = Math.round(seconds);
    const mm = Math.floor(whole / 60);
    const ss = whole % 60;
    return `${mm}:${String(ss).padStart(2, '0')}`;
  }
  if (typeof minutes === 'number' && Number.isFinite(minutes) && minutes >= 0) {
    return `${Math.round(minutes)}:00`;
  }
  return null;
}

function isEditorialFilter(value: string | undefined): boolean {
  return Boolean(
    value && (CONTENT_REVIEW_EDITORIAL_FILTER_OPTIONS as readonly string[]).includes(value),
  );
}

function isLifecycleFilter(value: string | undefined): boolean {
  return Boolean(
    value && (CONTENT_REVIEW_LIFECYCLE_FILTER_OPTIONS as readonly string[]).includes(value),
  );
}

function sharedQueueFields(
  searchParams: URLSearchParams | { get(name: string): string | null },
): Pick<ContentReviewQueueFilterState, 'language' | 'creator' | 'q' | 'page' | 'task_type'> {
  const language = searchParams.get('language')?.trim() ?? '';
  const creator = searchParams.get('creator')?.trim() ?? '';
  const q = searchParams.get('q')?.trim() ?? searchParams.get('search')?.trim() ?? '';
  const pageRaw = Number(searchParams.get('page') ?? '1');
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? Math.floor(pageRaw) : 1;
  return {
    language: language === 'en' || language === 'he' ? language : '',
    creator,
    q,
    page,
    task_type: searchParams.get('task_type') === 'media_replacement' || searchParams.get('task_type') === 'restoration' ? searchParams.get('task_type') as 'media_replacement' | 'restoration' : '',
  };
}

function managementFromLegacyFilters(
  editorialStatus: string | undefined,
  reviewStatus: string | undefined,
): ManagementFilter {
  if (reviewStatus === 'archived') return 'archived';
  if (reviewStatus === 'offline' || reviewStatus === 'unavailable') return 'offline';
  if (editorialStatus === 'approved' && reviewStatus !== 'live') {
    return 'approved_awaiting_publication';
  }
  if (reviewStatus === 'live' || editorialStatus === 'live') return 'published';
  return DEFAULT_MANAGEMENT_FILTER;
}

export function parseContentReviewQueueSearchParams(
  searchParams: URLSearchParams | { get(name: string): string | null },
): ContentReviewQueueFilterState {
  const shared = sharedQueueFields(searchParams);
  const management = searchParams.get('management')?.trim();
  const editorialStatus = searchParams.get('editorial_status')?.trim();
  const reviewStatus = searchParams.get('review_status')?.trim();

  if (isManagementFilter(management)) {
    return {
      management,
      editorial_status: '',
      review_status: '',
      ...shared,
      task_type: shared.task_type,
    };
  }

  if (isLifecycleFilter(reviewStatus) && !isEditorialFilter(editorialStatus)) {
    return {
      management: managementFromLegacyFilters(editorialStatus, reviewStatus),
      editorial_status: '',
      review_status: reviewStatus ?? '',
      ...shared,
      task_type: shared.task_type,
    };
  }

  let nextEditorial = DEFAULT_CONTENT_REVIEW_FILTERS.editorial_status;
  if (isEditorialFilter(editorialStatus)) {
    nextEditorial = editorialStatus ?? DEFAULT_CONTENT_REVIEW_FILTERS.editorial_status;
  } else if (reviewStatus === 'pending_review') {
    nextEditorial = EDITORIAL_QUEUE_AWAITING;
  } else if (reviewStatus === 'live' || reviewStatus === 'draft') {
    nextEditorial = reviewStatus;
  }

  return {
    management: managementFromLegacyFilters(nextEditorial, reviewStatus),
    editorial_status: nextEditorial,
    review_status: '',
    ...shared,
    task_type: shared.task_type,
  };
}

export function contentReviewQueueSearchParams(
  filters: ContentReviewQueueFilterState,
): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.management !== DEFAULT_MANAGEMENT_FILTER) {
    params.set('management', filters.management);
  }
  if (filters.language) params.set('language', filters.language);
  if (filters.creator) params.set('creator', filters.creator);
  if (filters.q) params.set('q', filters.q);
  if (filters.page > 1) params.set('page', String(filters.page));
  if (filters.task_type) params.set('task_type', filters.task_type);
  return params;
}

export function contentReviewQueueHref(filters: ContentReviewQueueFilterState): string {
  const params = contentReviewQueueSearchParams(filters);
  const query = params.toString();
  return query ? `${CONTENT_REVIEW_HREF}?${query}` : CONTENT_REVIEW_HREF;
}

export function toContentReviewQueueApiParams(
  filters: ContentReviewQueueFilterState,
  options?: { legacy?: boolean },
): ContentReviewQueueParams {
  const params: ContentReviewQueueParams = {
    language: filters.language || undefined,
    creator: filters.creator || undefined,
    q: filters.q || undefined,
    task_type: options?.legacy ? undefined : filters.task_type || undefined,
    page: filters.page,
    page_size: CONTENT_REVIEW_PAGE_SIZE,
  };
  if (!options?.legacy) {
    params.management = filters.management;
    return params;
  }
  // Older backends reject unknown `management`. Map onto the previous filters.
  if (filters.management === 'published') {
    params.editorial_status = 'live';
    return params;
  }
  if (filters.management === 'offline') {
    params.review_status = 'offline';
    return params;
  }
  if (filters.management === 'archived') {
    params.review_status = 'archived';
    return params;
  }
  if (filters.management === 'approved_awaiting_publication') {
    params.editorial_status = 'approved';
    return params;
  }
  // requires_attention and all: omit lifecycle filters so 4B backends
  // keep awaiting_review and older backends keep their pending default.
  return params;
}

export function resolveContentReviewReturnTo(
  returnTo: string | null | undefined,
): string {
  if (!returnTo) return CONTENT_REVIEW_HREF;
  try {
    if (returnTo.startsWith(CONTENT_REVIEW_HREF)) return returnTo;
    const url = new URL(returnTo, 'https://studio.local');
    if (url.pathname.startsWith(CONTENT_REVIEW_HREF)) {
      return `${url.pathname}${url.search}`;
    }
  } catch {
    // fall through
  }
  return CONTENT_REVIEW_HREF;
}

export function humanizeToken(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function overallReadinessLabelKey(state: string | null | undefined): string {
  switch (state) {
    case 'blocked':
      return 'readiness.overallBlocked';
    case 'ready':
      return 'readiness.overallReady';
    case 'warning':
      return 'readiness.overallWarning';
    case 'info':
      return 'readiness.overallInfo';
    default:
      return 'readiness.overallUnknown';
  }
}

export function reviewStatusLabelKey(status: string | null | undefined): string {
  switch (status) {
    case 'pending_review':
      return 'status.pendingReview';
    case 'offline':
      return 'status.offline';
    case 'live':
      return 'status.live';
    case 'draft':
      return 'status.draft';
    case 'archived':
      return 'status.archived';
    case 'coming_soon':
      return 'status.comingSoon';
    case 'unavailable':
      return 'status.unavailable';
    default:
      return 'status.unknown';
  }
}

export function safetyStateLabelKey(state: string | null | undefined): string {
  switch (state) {
    case 'unreviewed':
      return 'safety.unreviewed';
    case 'reviewed':
    case 'confirmed':
      return 'safety.reviewed';
    default:
      return state ? 'safety.unknown' : 'safety.unreviewed';
  }
}

export function flowStateLabelKey(state: string | null | undefined): string {
  switch (state) {
    case 'unchecked':
      return 'flow.unchecked';
    case 'suitable':
      return 'flow.suitable';
    case 'not_suitable':
      return 'flow.notSuitable';
    default:
      return state ? 'flow.unknown' : 'flow.unchecked';
  }
}
