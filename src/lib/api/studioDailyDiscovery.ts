import { studioFetch, StudioApiError } from '@/lib/api/studioApiClient';

const BASE = '/api/studio/daily-discovery';

export type DailyDiscoveryLanguage = 'he' | 'en';

export type DailyDiscoveryPerms = {
  can_edit: boolean;
  can_publish: boolean;
};

export type DailyDiscoveryTargetKind = 'timer' | 'guided' | 'gratitude' | '';

export type DailyDiscoveryTimerPracticeType = 'meditation' | 'walking' | 'breathing';

export type DailyDiscoveryTarget = {
  kind: DailyDiscoveryTargetKind;
  practice_type?: string;
  duration_seconds?: number | null;
  guided_session_id?: string;
};

export type DailyDiscoveryProblem = {
  scope?: string;
  position?: number;
  field?: string;
  code?: string;
};

export type DailyDiscoveryOption = {
  option_id: string;
  position: number;
  label: string;
  description: string;
  target_hint: string;
  target: DailyDiscoveryTarget;
  fallback: DailyDiscoveryTarget | null;
  target_problems: string[];
  fallback_problems: string[];
};

export type DailyDiscoveryVersion = {
  version_id: number;
  version_number: number;
  status: 'draft' | 'published' | string;
  is_live: boolean;
  language: DailyDiscoveryLanguage | string;
  discovery_id: string;
  discovery_pk: number;
  discovery_label: string;
  title: string;
  message: string;
  question: string;
  draft_revision: number;
  source?: string;
  based_on_version_id?: number | null;
  updated_at?: string | null;
  published_at?: string | null;
  options?: DailyDiscoveryOption[];
  problems?: DailyDiscoveryProblem[];
  ready_to_publish?: boolean;
};

export type DailyDiscoverySummary = {
  discovery_id: string;
  discovery_pk: number;
  label: string;
};

export type DailyDiscoveryCalendarDay = {
  month: number;
  day: number;
  date_key: string;
  has_calendar_entry: boolean;
  discovery: DailyDiscoverySummary | null;
  published_version: DailyDiscoveryVersion | null;
  draft_version: DailyDiscoveryVersion | null;
  missing_targets: boolean;
  ready_to_publish: boolean;
  problems: DailyDiscoveryProblem[];
};

export type DailyDiscoveryCalendarResponse = {
  month: number;
  language: string;
  access: DailyDiscoveryPerms;
  days: DailyDiscoveryCalendarDay[];
};

export type DailyDiscoveryDayDetail = {
  month: number;
  day: number;
  language: string;
  calendar_entry: {
    discovery: DailyDiscoverySummary;
    published_version: DailyDiscoveryVersion | null;
    draft_version: DailyDiscoveryVersion | null;
  } | null;
  special_placements_same_month_day: DailyDiscoverySpecialPlacement[];
  access: DailyDiscoveryPerms;
};

export type DailyDiscoveryVersionEnvelope = {
  version: DailyDiscoveryVersion;
  access: DailyDiscoveryPerms;
};

export type DailyDiscoveryPreviewEnvelope = {
  preview: DailyDiscoveryVersion;
  problems: DailyDiscoveryProblem[];
  access: DailyDiscoveryPerms;
};

export type DailyDiscoveryGuidedOption = {
  session_id: string;
  guided_template_id: number;
  title: string;
  language: string;
  access_tier: string;
  duration_seconds: number | null;
  is_playable: boolean;
  problems: string[];
};

export type DailyDiscoverySpecialStatus = 'draft' | 'active' | 'cancelled' | string;

export type DailyDiscoverySpecialPlacement = {
  id: number;
  placement_date: string;
  status: DailyDiscoverySpecialStatus;
  label: string;
  discovery: DailyDiscoverySummary;
  language: string;
  published_version: DailyDiscoveryVersion | null;
  draft_version: DailyDiscoveryVersion | null;
  activated_at: string | null;
  cancelled_at: string | null;
  updated_at: string | null;
};

export type DailyDiscoverySpecialListResponse = {
  language: string;
  results: DailyDiscoverySpecialPlacement[];
  access: DailyDiscoveryPerms;
};

export type DailyDiscoverySpecialDetail = {
  placement: DailyDiscoverySpecialPlacement;
  access: DailyDiscoveryPerms;
};

export type DailyDiscoverySpecialPreview = {
  placement_date: string;
  language: string;
  special: DailyDiscoverySpecialPlacement;
  annual: {
    source: string;
    discovery_id: string;
    discovery_pk?: number;
    version: DailyDiscoveryVersion | null;
  } | null;
  effective: {
    source: string | null;
    wins_as_special: boolean;
    available: boolean;
    unavailable_reason: string | null;
    discovery_id: string | null;
    version: DailyDiscoveryVersion | null;
  };
  access: DailyDiscoveryPerms;
};

export type DailyDiscoveryApiFailure = {
  code: string | null;
  detail: string;
  field: string | null;
  problems: DailyDiscoveryProblem[];
};

async function withToken<T>(token: string | null, call: (authToken: string) => Promise<T>): Promise<T> {
  if (!token) throw new StudioApiError('Not authenticated', 401, null);
  return call(token);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseDailyDiscoveryApiFailure(error: unknown): DailyDiscoveryApiFailure {
  if (error instanceof StudioApiError && isRecord(error.body)) {
    const body = error.body;
    const code = typeof body.code === 'string' ? body.code : null;
    const field = typeof body.field === 'string' ? body.field : null;
    const problems = Array.isArray(body.problems)
      ? (body.problems.filter((row) => isRecord(row)) as DailyDiscoveryProblem[])
      : [];
    const detail =
      (typeof body.error === 'string' && body.error.trim()) ||
      (typeof body.detail === 'string' && body.detail.trim()) ||
      code ||
      error.message;
    return { code, detail, field, problems };
  }
  if (error instanceof Error && error.message.trim()) {
    return { code: null, detail: error.message, field: null, problems: [] };
  }
  return { code: null, detail: 'Something went wrong. Please try again.', field: null, problems: [] };
}

export function fetchDailyDiscoveryAccess(token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<{ daily_discovery: DailyDiscoveryPerms }>(`${BASE}/access/`, { token: auth }),
  );
}

export function fetchDailyDiscoveryCalendar(
  params: { month: number; language: DailyDiscoveryLanguage },
  token: string | null,
) {
  const query = new URLSearchParams({
    month: String(params.month),
    language: params.language,
  });
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoveryCalendarResponse>(`${BASE}/calendar/?${query}`, { token: auth }),
  );
}

export function fetchDailyDiscoveryDay(
  params: { month: number; day: number; language: DailyDiscoveryLanguage },
  token: string | null,
) {
  const query = new URLSearchParams({ language: params.language });
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoveryDayDetail>(
      `${BASE}/days/${params.month}/${params.day}/?${query}`,
      { token: auth },
    ),
  );
}

export function placeDailyDiscoveryDay(
  params: {
    month: number;
    day: number;
    language: DailyDiscoveryLanguage;
    discovery_pk?: number;
    discovery_id?: string;
  },
  token: string | null,
) {
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoveryDayDetail>(`${BASE}/days/${params.month}/${params.day}/`, {
      method: 'PUT',
      token: auth,
      body: {
        language: params.language,
        ...(params.discovery_pk != null ? { discovery_pk: params.discovery_pk } : {}),
        ...(params.discovery_id ? { discovery_id: params.discovery_id } : {}),
      },
    }),
  );
}

export function createDailyDiscovery(
  body: {
    label?: string;
    language: DailyDiscoveryLanguage;
    month?: number;
    day?: number;
  },
  token: string | null,
) {
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoveryVersionEnvelope>(`${BASE}/discoveries/`, {
      method: 'POST',
      token: auth,
      body,
    }),
  );
}

export function createDailyDiscoveryDraft(
  body: {
    language: DailyDiscoveryLanguage;
    discovery_pk?: number;
    discovery_id?: string;
    from_version_id?: number;
  },
  token: string | null,
) {
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoveryVersionEnvelope>(`${BASE}/drafts/`, {
      method: 'POST',
      token: auth,
      body,
    }),
  );
}

export function fetchDailyDiscoveryVersion(versionId: number, token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoveryVersionEnvelope>(`${BASE}/versions/${versionId}/`, { token: auth }),
  );
}

export type SaveDailyDiscoveryDraftBody = {
  title?: string;
  message?: string;
  question?: string;
  expected_revision: number;
  options?: Array<{
    position: number;
    label?: string;
    description?: string;
    target_hint?: string;
    target?: DailyDiscoveryTarget | null;
    fallback?: DailyDiscoveryTarget | null;
  }>;
};

export function saveDailyDiscoveryDraft(
  versionId: number,
  body: SaveDailyDiscoveryDraftBody,
  token: string | null,
) {
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoveryVersionEnvelope>(`${BASE}/versions/${versionId}/`, {
      method: 'PATCH',
      token: auth,
      body,
    }),
  );
}

export function previewDailyDiscoveryVersion(versionId: number, token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoveryPreviewEnvelope>(`${BASE}/versions/${versionId}/preview/`, {
      token: auth,
    }),
  );
}

export function publishDailyDiscoveryVersion(
  versionId: number,
  body: { expected_revision?: number },
  token: string | null,
) {
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoveryVersionEnvelope>(`${BASE}/versions/${versionId}/publish/`, {
      method: 'POST',
      token: auth,
      body,
    }),
  );
}

export function restoreDailyDiscoveryVersion(versionId: number, token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoveryVersionEnvelope>(`${BASE}/versions/${versionId}/restore/`, {
      method: 'POST',
      token: auth,
      body: {},
    }),
  );
}

export function fetchDailyDiscoveryGuidedOptions(
  params: {
    language: DailyDiscoveryLanguage;
    q?: string;
    limit?: number;
    include_unplayable?: boolean;
  },
  token: string | null,
  signal?: AbortSignal,
) {
  const query = new URLSearchParams({ language: params.language });
  if (params.q) query.set('q', params.q);
  if (params.limit != null) query.set('limit', String(params.limit));
  if (params.include_unplayable) query.set('include_unplayable', 'true');
  return withToken(token, (auth) =>
    studioFetch<{ language: string; limit: number; results: DailyDiscoveryGuidedOption[] }>(
      `${BASE}/guided-options/?${query}`,
      { token: auth, signal },
    ),
  );
}

export function fetchDailyDiscoverySpecials(
  params: { language: DailyDiscoveryLanguage; status?: string },
  token: string | null,
) {
  const query = new URLSearchParams({ language: params.language });
  if (params.status) query.set('status', params.status);
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoverySpecialListResponse>(`${BASE}/special/?${query}`, { token: auth }),
  );
}

export function createDailyDiscoverySpecial(
  body: {
    placement_date: string;
    label?: string;
    language: DailyDiscoveryLanguage;
    create_draft?: boolean;
    discovery_pk?: number;
    discovery_id?: string;
  },
  token: string | null,
) {
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoverySpecialDetail>(`${BASE}/special/`, {
      method: 'POST',
      token: auth,
      body,
    }),
  );
}

export function fetchDailyDiscoverySpecial(
  placementId: number,
  params: { language: DailyDiscoveryLanguage },
  token: string | null,
) {
  const query = new URLSearchParams({ language: params.language });
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoverySpecialDetail>(`${BASE}/special/${placementId}/?${query}`, {
      token: auth,
    }),
  );
}

export function updateDailyDiscoverySpecial(
  placementId: number,
  body: {
    language?: DailyDiscoveryLanguage;
    placement_date?: string;
    label?: string;
    discovery_pk?: number;
    discovery_id?: string;
  },
  token: string | null,
) {
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoverySpecialDetail>(`${BASE}/special/${placementId}/`, {
      method: 'PATCH',
      token: auth,
      body,
    }),
  );
}

export function previewDailyDiscoverySpecial(
  placementId: number,
  params: { language: DailyDiscoveryLanguage },
  token: string | null,
) {
  const query = new URLSearchParams({ language: params.language });
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoverySpecialPreview>(`${BASE}/special/${placementId}/preview/?${query}`, {
      token: auth,
    }),
  );
}

export function activateDailyDiscoverySpecial(placementId: number, token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoverySpecialDetail>(`${BASE}/special/${placementId}/activate/`, {
      method: 'POST',
      token: auth,
      body: {},
    }),
  );
}

export function cancelDailyDiscoverySpecial(placementId: number, token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<DailyDiscoverySpecialDetail>(`${BASE}/special/${placementId}/cancel/`, {
      method: 'POST',
      token: auth,
      body: {},
    }),
  );
}

export const DISCOVERY_LIBRARY_FORMATS = ['educational', 'experiential', 'reflective'] as const;
export const DISCOVERY_LIBRARY_PERIODS = ['morning', 'midday', 'evening', 'night'] as const;

export type DiscoveryLibraryFormat = (typeof DISCOVERY_LIBRARY_FORMATS)[number];
export type DiscoveryLibraryPeriod = (typeof DISCOVERY_LIBRARY_PERIODS)[number];
export type DiscoveryLibraryOperation = 'publish' | 'restore' | 'deactivate' | 'withdraw';
export type DiscoveryLibraryPublicationState = 'unpublished' | DiscoveryLibraryOperation;

export type DiscoveryLibraryTarget =
  | { kind: 'timer'; practice_type: DailyDiscoveryTimerPracticeType; duration_seconds: number }
  | { kind: 'guided'; guided_session_id: string }
  | { kind: 'gratitude' };

export type DiscoveryLibraryTranslation = {
  headline: string;
  body: string;
  action: { label: string; target: DiscoveryLibraryTarget } | null;
};

export type DiscoveryLibraryEntry = {
  label: string;
  category: string;
  format: DiscoveryLibraryFormat | '';
  eligible_periods: DiscoveryLibraryPeriod[];
  editorial_reference: string;
  translations: Record<DailyDiscoveryLanguage, DiscoveryLibraryTranslation>;
};

export type DiscoveryLibraryDetail = {
  discovery_id: string;
  external_id: string | null;
  revision: number;
  entry: DiscoveryLibraryEntry;
  version_ids: Record<DailyDiscoveryLanguage, number | null>;
  has_draft: boolean;
  access: DailyDiscoveryPerms;
};

export type DiscoveryLibraryPreview = DiscoveryLibraryDetail & {
  ready_to_publish: boolean;
  problems: DailyDiscoveryProblem[];
};

export type DiscoveryLibraryPublication = {
  publication_id: number;
  kind: DiscoveryLibraryOperation;
  effective_period_key: string | null;
  actor_id: number | null;
  created_at: string;
  version_ids: DiscoveryLibraryDetail['version_ids'];
  metadata: { reason?: string };
};

type DiscoveryLibraryPage<T> = {
  page: number;
  page_size: number;
  next_page: number | null;
  results: T[];
};

export type DiscoveryLibraryListing = DiscoveryLibraryPage<
  Pick<DiscoveryLibraryDetail, 'discovery_id' | 'external_id' | 'revision'> &
  Pick<DiscoveryLibraryEntry, 'label' | 'category' | 'format' | 'eligible_periods'> & {
    publication: DiscoveryLibraryPublicationState;
    translation_ready: Record<DailyDiscoveryLanguage, boolean>;
  }
> & { access: DailyDiscoveryPerms };

export type DiscoveryLibraryFilters = {
  search: string;
  category: string;
  content_format: DiscoveryLibraryFormat | '';
  period: DiscoveryLibraryPeriod | '';
  publication: 'unpublished' | 'published' | 'deactivate' | 'withdraw' | '';
  translation_readiness: 'ready' | 'incomplete' | '';
};

export type DiscoveryLibraryHistory = DiscoveryLibraryPage<DiscoveryLibraryPublication>;

export type DiscoveryLibraryChange =
  | { kind: 'publish' | 'deactivate' }
  | { kind: 'restore'; publication_id: number }
  | { kind: 'withdraw'; reason: string };

const LIBRARY = `${BASE}/library/`;
const libraryEntryPath = (id: string) => `${LIBRARY}${encodeURIComponent(id)}/`;

export function fetchDiscoveryLibrary(
  page: number, filters: DiscoveryLibraryFilters, token: string | null, signal?: AbortSignal,
) {
  const query = new URLSearchParams({ page: String(page) });
  Object.entries(filters).forEach(([key, value]) => {
    if (value.trim()) query.set(key, value.trim());
  });
  return withToken(token, (auth) =>
    studioFetch<DiscoveryLibraryListing>(`${LIBRARY}?${query}`, { token: auth, signal }),
  );
}

export function createDiscoveryLibraryEntry(entry: DiscoveryLibraryEntry, token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<DiscoveryLibraryDetail>(LIBRARY, { token: auth, method: 'POST', body: entry }),
  );
}

export function fetchDiscoveryLibraryEntry(id: string, token: string | null, signal?: AbortSignal) {
  return withToken(token, (auth) =>
    studioFetch<DiscoveryLibraryDetail>(libraryEntryPath(id), { token: auth, signal }),
  );
}

export function saveDiscoveryLibraryEntry(
  id: string, expected_revision: number, entry: DiscoveryLibraryEntry, token: string | null,
) {
  return withToken(token, (auth) =>
    studioFetch<DiscoveryLibraryDetail>(libraryEntryPath(id), {
      token: auth, method: 'PUT', body: { expected_revision, entry },
    }),
  );
}

export function previewDiscoveryLibraryEntry(id: string, token: string | null, signal?: AbortSignal) {
  return withToken(token, (auth) =>
    studioFetch<DiscoveryLibraryPreview>(`${libraryEntryPath(id)}preview/`, { token: auth, signal }),
  );
}

export function fetchDiscoveryLibraryHistory(
  id: string, page: number, token: string | null, signal?: AbortSignal,
) {
  return withToken(token, (auth) =>
    studioFetch<DiscoveryLibraryHistory>(`${libraryEntryPath(id)}history/?page=${page}`, {
      token: auth, signal,
    }),
  );
}

export function changeDiscoveryLibraryPublication(
  id: string, expected_revision: number, { kind, ...body }: DiscoveryLibraryChange, token: string | null,
) {
  return withToken(token, (auth) =>
    studioFetch<{ publication: DiscoveryLibraryPublication; revision: number }>(
      `${libraryEntryPath(id)}${kind}/`,
      { token: auth, method: 'POST', body: { expected_revision, ...body } },
    ),
  );
}
