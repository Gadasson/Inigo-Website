import { studioFetch, StudioApiError } from '@/lib/api/studioApiClient';

const BASE = '/api/studio/daily-quotes';

export type DailyQuotesPerms = {
  can_edit: boolean;
  can_publish: boolean;
};

export type DailyQuotePublicationState = 'draft' | 'published' | string;

export type DailyQuoteTranslation = {
  language: string;
  quote: string;
  author: string | null;
};

export type DailyQuoteUserLabel = {
  id: number;
  username: string;
};

export type DailyQuoteRevision = {
  revision_id: number;
  revision_number: number;
  status: string;
  draft_revision: number;
  quote: string;
  author: string;
  category: string;
  language: string;
  source: string | null;
  pool_eligible: boolean;
  translations: DailyQuoteTranslation[];
  updated_at: string | null;
  updated_by: DailyQuoteUserLabel | null;
  published_at: string | null;
  published_by: DailyQuoteUserLabel | null;
};

export type DailyQuoteSummary = {
  id: number;
  quote: string;
  author: string;
  category: string;
  language: string;
  source: string | null;
  is_active: boolean;
  pool_eligible: boolean;
  publication_state: DailyQuotePublicationState;
  legacy_date: string | null;
  total_bless_count: number;
  comment_count: number;
  last_displayed_date: string | null;
  display_count: number;
  has_open_draft?: boolean;
  has_unpublished_changes: boolean;
  published_at: string | null;
  updated_at: string | null;
  translations?: DailyQuoteTranslation[];
  translation_languages?: string[];
};

export type DailyQuotePagination = {
  page: number;
  page_size: number;
  has_next: boolean;
  total_count: number;
};

export type DailyQuoteListResponse = {
  access: DailyQuotesPerms;
  results: DailyQuoteSummary[];
  pagination: DailyQuotePagination;
};

export type DailyQuoteDuplicateMatch = {
  id: number;
  quote: string;
  author: string;
  language: string;
};

export type DailyQuoteDuplicateWarnings = {
  exact: DailyQuoteDuplicateMatch[];
  similar: DailyQuoteDuplicateMatch[];
};

export type DailyQuotePlacement = {
  id: number;
  quote_id: number;
  placement_date: string;
  status: string;
  quote: string | null;
  author: string | null;
  created_at: string | null;
  cancelled_at: string | null;
  pool_eligible?: boolean;
};

export type DailyQuoteDetail = DailyQuoteSummary & {
  published: DailyQuoteRevision | null;
  draft: DailyQuoteRevision | null;
  duplicate_warnings: DailyQuoteDuplicateWarnings;
  upcoming_placements: DailyQuotePlacement[];
  can_edit: boolean;
};

export type DailyQuoteTodayAssignment = {
  quote_id: number;
  source: string;
  persisted: boolean;
  revision_id: number | null;
  quote: DailyQuoteSummary;
};

export type DailyQuoteTomorrowPreview = {
  date: string;
  quote_id: number;
  source: string;
  preview: boolean;
};

export type DailyQuoteTodayResponse = {
  date: string;
  assignment: DailyQuoteTodayAssignment | null;
  tomorrow_preview: DailyQuoteTomorrowPreview | null;
  empty_pool: boolean;
};

export type DailyQuotePlacementListResponse = {
  results: DailyQuotePlacement[];
  pagination: DailyQuotePagination;
};

export type DailyQuoteHistoryRow = {
  date: string;
  quote_id: number;
  revision_id: number | null;
  source: string;
  quote: string;
  author: string;
  assigned_at: string | null;
  replacement?: DailyQuoteHistoryReplacement | null;
  previous_quote_id?: number | null;
  previous_quote?: string | null;
  previous_author?: string | null;
};

export type DailyQuoteHistoryReplacement = {
  previous_quote_id?: number | null;
  previous_quote?: string | null;
  previous_author?: string | null;
  replaced_at?: string | null;
  actor?: string | null;
};

export type DailyQuoteHistoryResponse = {
  results: DailyQuoteHistoryRow[];
  pagination: DailyQuotePagination;
  assignments_started_on?: string | null;
};

export type DailyQuoteMetaCategory = {
  value: string;
  label: string;
};

export type DailyQuoteMetaLanguage = {
  code: string;
  name: string;
};

export type DailyQuoteMetaResponse = {
  categories: DailyQuoteMetaCategory[];
  languages: DailyQuoteMetaLanguage[];
  access: DailyQuotesPerms;
};

export type DailyQuoteDraftBody = {
  quote?: string;
  author?: string;
  category?: string;
  language?: string;
  source?: string;
  pool_eligible?: boolean;
  translations?: Array<{ language: string; quote: string; author?: string | null }>;
  expected_revision?: number;
  expected_published_revision_id?: number;
  expect_no_draft?: boolean;
};

export type DailyQuoteListQuery = {
  page?: number;
  page_size?: number;
  q?: string;
  category?: string;
  language?: string;
  publication_state?: string;
  is_active?: boolean;
  pool_eligible?: boolean;
  never_displayed?: boolean;
};

export type DailyQuotesApiFailure = {
  code: string | null;
  detail: string;
  field: string | null;
  current_revision: number | null;
  current_quote_id: number | null;
  placement_date: string | null;
};

async function withToken<T>(token: string | null, call: (authToken: string) => Promise<T>): Promise<T> {
  if (!token) throw new StudioApiError('Not authenticated', 401, null);
  return call(token);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function parseDailyQuotesApiFailure(error: unknown): DailyQuotesApiFailure {
  if (error instanceof StudioApiError && isRecord(error.body)) {
    const body = error.body;
    const code = typeof body.code === 'string' ? body.code : null;
    const field = typeof body.field === 'string' ? body.field : null;
    const detail =
      (typeof body.error === 'string' && body.error.trim()) ||
      (typeof body.detail === 'string' && body.detail.trim()) ||
      code ||
      error.message;
    return {
      code,
      detail,
      field,
      current_revision: asNumber(body.current_revision),
      current_quote_id: asNumber(body.current_quote_id),
      placement_date: typeof body.placement_date === 'string' ? body.placement_date : null,
    };
  }
  if (error instanceof Error && error.message.trim()) {
    return {
      code: null,
      detail: error.message,
      field: null,
      current_revision: null,
      current_quote_id: null,
      placement_date: null,
    };
  }
  return {
    code: null,
    detail: 'Something went wrong. Please try again.',
    field: null,
    current_revision: null,
    current_quote_id: null,
    placement_date: null,
  };
}

export function buildDailyQuoteListQuery(query: DailyQuoteListQuery): string {
  const params = new URLSearchParams();
  if (query.page != null) params.set('page', String(query.page));
  if (query.page_size != null) params.set('page_size', String(Math.min(Math.max(query.page_size, 1), 50)));
  if (query.q?.trim()) params.set('q', query.q.trim());
  if (query.category) params.set('category', query.category);
  if (query.language) params.set('language', query.language);
  if (query.publication_state) params.set('publication_state', query.publication_state);
  if (typeof query.is_active === 'boolean') params.set('is_active', query.is_active ? 'true' : 'false');
  if (typeof query.pool_eligible === 'boolean') {
    params.set('pool_eligible', query.pool_eligible ? 'true' : 'false');
  }
  if (query.never_displayed === true) params.set('never_displayed', 'true');
  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}

export function fetchDailyQuotesAccess(token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<{ daily_quotes: DailyQuotesPerms }>(`${BASE}/access/`, { token: auth }),
  );
}

export function fetchDailyQuotesMeta(token: string | null) {
  return withToken(token, (auth) => studioFetch<DailyQuoteMetaResponse>(`${BASE}/meta/`, { token: auth }));
}

export function fetchDailyQuotes(query: DailyQuoteListQuery, token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<DailyQuoteListResponse>(`${BASE}/quotes/${buildDailyQuoteListQuery(query)}`, {
      token: auth,
    }),
  );
}

export function createDailyQuote(body: DailyQuoteDraftBody, token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<DailyQuoteDetail>(`${BASE}/quotes/`, {
      method: 'POST',
      token: auth,
      body,
    }),
  );
}

export function fetchDailyQuote(quoteId: number, token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<DailyQuoteDetail>(`${BASE}/quotes/${quoteId}/`, { token: auth }),
  );
}

/** Compatibility only. Do not use this to open a published quote. */
export function openDailyQuoteDraft(quoteId: number, token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<DailyQuoteDetail>(`${BASE}/quotes/${quoteId}/draft/`, {
      method: 'POST',
      token: auth,
      body: {},
    }),
  );
}

export function saveDailyQuoteDraft(quoteId: number, body: DailyQuoteDraftBody, token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<DailyQuoteDetail>(`${BASE}/quotes/${quoteId}/draft/`, {
      method: 'PATCH',
      token: auth,
      body,
    }),
  );
}

export function discardDailyQuoteDraft(
  quoteId: number,
  body: { expected_revision: number },
  token: string | null,
) {
  return withToken(token, (auth) =>
    studioFetch<DailyQuoteDetail>(`${BASE}/quotes/${quoteId}/draft/discard/`, {
      method: 'POST',
      token: auth,
      body,
    }),
  );
}

export function publishDailyQuote(
  quoteId: number,
  body: { expected_revision?: number },
  token: string | null,
) {
  return withToken(token, (auth) =>
    studioFetch<DailyQuoteDetail>(`${BASE}/quotes/${quoteId}/publish/`, {
      method: 'POST',
      token: auth,
      body,
    }),
  );
}

export function activateDailyQuote(quoteId: number, token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<DailyQuoteDetail>(`${BASE}/quotes/${quoteId}/activate/`, {
      method: 'POST',
      token: auth,
      body: {},
    }),
  );
}

export function deactivateDailyQuote(quoteId: number, token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<DailyQuoteDetail>(`${BASE}/quotes/${quoteId}/deactivate/`, {
      method: 'POST',
      token: auth,
      body: {},
    }),
  );
}

export function fetchDailyQuotesToday(token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<DailyQuoteTodayResponse>(`${BASE}/today/`, { token: auth }),
  );
}

export function replaceDailyQuoteToday(
  body: { quote_id: number; confirm: true; expected_quote_id?: number | null },
  token: string | null,
) {
  return withToken(token, (auth) =>
    studioFetch<DailyQuoteTodayResponse>(`${BASE}/today/replace/`, {
      method: 'POST',
      token: auth,
      body,
    }),
  );
}

export function fetchDailyQuotePlacements(
  query: { page?: number; page_size?: number; status?: string; upcoming?: boolean },
  token: string | null,
) {
  const params = new URLSearchParams();
  if (query.page != null) params.set('page', String(query.page));
  if (query.page_size != null) params.set('page_size', String(query.page_size));
  if (query.status) params.set('status', query.status);
  if (typeof query.upcoming === 'boolean') params.set('upcoming', query.upcoming ? 'true' : 'false');
  const encoded = params.toString();
  return withToken(token, (auth) =>
    studioFetch<DailyQuotePlacementListResponse>(
      `${BASE}/placements/${encoded ? `?${encoded}` : ''}`,
      { token: auth },
    ),
  );
}

export function createDailyQuotePlacement(
  body: { quote_id: number; placement_date: string },
  token: string | null,
) {
  return withToken(token, (auth) =>
    studioFetch<DailyQuotePlacement>(`${BASE}/placements/`, {
      method: 'POST',
      token: auth,
      body,
    }),
  );
}

export function updateDailyQuotePlacement(
  placementId: number,
  body: { quote_id?: number; placement_date?: string },
  token: string | null,
) {
  return withToken(token, (auth) =>
    studioFetch<DailyQuotePlacement>(`${BASE}/placements/${placementId}/`, {
      method: 'PATCH',
      token: auth,
      body,
    }),
  );
}

export function cancelDailyQuotePlacement(placementId: number, token: string | null) {
  return withToken(token, (auth) =>
    studioFetch<DailyQuotePlacement>(`${BASE}/placements/${placementId}/cancel/`, {
      method: 'POST',
      token: auth,
      body: {},
    }),
  );
}

export function fetchDailyQuoteHistory(
  query: { page?: number; page_size?: number },
  token: string | null,
) {
  const params = new URLSearchParams();
  if (query.page != null) params.set('page', String(query.page));
  if (query.page_size != null) params.set('page_size', String(query.page_size));
  const encoded = params.toString();
  return withToken(token, (auth) =>
    studioFetch<DailyQuoteHistoryResponse>(`${BASE}/history/${encoded ? `?${encoded}` : ''}`, {
      token: auth,
    }),
  );
}

export function fetchDailyQuoteAuthors(q: string, token: string | null) {
  const params = new URLSearchParams();
  if (q.trim()) params.set('q', q.trim());
  const encoded = params.toString();
  return withToken(token, (auth) =>
    studioFetch<{ results: string[] }>(`${BASE}/authors/${encoded ? `?${encoded}` : ''}`, {
      token: auth,
    }),
  );
}

export function checkDailyQuoteDuplicates(
  body: { quote: string; exclude_quote_id?: number },
  token: string | null,
) {
  return withToken(token, (auth) =>
    studioFetch<DailyQuoteDuplicateWarnings>(`${BASE}/duplicates/`, {
      method: 'POST',
      token: auth,
      body,
    }),
  );
}
