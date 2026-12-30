import { studioFetch, StudioApiError } from '@/lib/api/studioApiClient';
import {
  deriveGuidedSessionOwnership,
  parseGuidedSessionOwnership,
  parseStudioSessionGuide,
  type GuidedSessionOwnership,
  type StudioSessionGuideIdentity,
} from '@/lib/api/studioGuidedSessionOnBehalf';
import type { CreatorEditorialSummary } from '@/lib/studio/contentReviewLifecycle';
import type { TimeSuitabilityValue } from '@/lib/studio/timeSuitability';

const BASE = '/api/studio/guided-sessions';

export type GuidedMediaUploadIntent = {
  uploadId: string;
  revisionGeneration: string | null;
  storagePath: string;
  uploadUrl: string;
  contentType: string;
  sizeBytes: number;
  expiresAt: string;
};

export async function createGuidedMediaUploadIntent(
  id: number,
  payload: { media_role: 'audio' | 'video' | 'thumbnail'; extension: string; content_type: string; size_bytes: number; revision_generation?: string },
  token: string | null,
): Promise<GuidedMediaUploadIntent> {
  return withToken(token, async (authToken) => {
    const value = await studioFetch<Record<string, unknown>>(`${BASE}/${id}/media-upload-intents/`, {
      method: 'POST', body: payload, token: authToken,
    });
    if (typeof value.upload_id !== 'string' || typeof value.upload_url !== 'string' ||
        typeof value.storage_path !== 'string' || typeof value.content_type !== 'string' ||
        typeof value.size_bytes !== 'number' || typeof value.expires_at !== 'string') {
      throw new StudioApiError('Invalid guided media upload intent', 500, value);
    }
    return {
      uploadId: value.upload_id,
      revisionGeneration: typeof value.revision_generation === 'string' ? value.revision_generation : null,
      storagePath: value.storage_path, uploadUrl: value.upload_url,
      contentType: value.content_type, sizeBytes: value.size_bytes, expiresAt: value.expires_at,
    };
  });
}

export async function attachGuidedMediaUploadIntent(id: number, uploadId: string, token: string | null): Promise<StudioGuidedSession> {
  return withToken(token, async (authToken) => {
    const response = await studioFetch<unknown>(`${BASE}/${id}/media-upload-intents/${uploadId}/attach/`, { method: 'POST', body: {}, token: authToken });
    const parsed = parseStudioGuidedSession(response);
    if (!parsed) throw new StudioApiError('Invalid session payload.', 500, response);
    return parsed;
  });
}

export async function cancelGuidedMediaUploadIntent(id: number, uploadId: string, token: string | null): Promise<void> {
  await withToken(token, (authToken) => studioFetch<unknown>(`${BASE}/${id}/media-upload-intents/${uploadId}/cancel/`, { method: 'POST', body: {}, token: authToken }));
}

export type CreateGuidedSessionDraftPayload = {
  session_id: string;
  title: string;
  description: string;
  duration: string;
  difficulty: string;
  category: string;
  primary_category: string;
  instructor: string;
  environment: string;
  background_music: string;
  background_music_creator?: string;
  language: string;
  sound_gender: string;
  access_tier: string;
  tags: string[];
  sub_category_codes?: string[];
  /** Additive authoring contract. Omit on older servers. */
  library_topic_codes?: string[];
  /** Optional for older servers; preferred create default is ['anytime']. */
  time_suitability?: TimeSuitabilityValue[];
};

/** Creator-facing video optimization state from the Studio session API. */
export type VideoOptimizationDisplayStatus =
  | 'optimizing'
  | 'ready'
  | 'failed'
  | null;

/** Raw pipeline status (detail/list may also expose this). */
export type VideoOptimizationStatus =
  | 'pending'
  | 'processing'
  | 'ready'
  | 'failed'
  | null;

export type MediaReplacementStatus =
  | 'awaiting_upload'
  | 'pending'
  | 'processing'
  | 'ready_for_review'
  | 'failed'
  | 'rejected'
  | 'promoted';

/** Latest proposed replacement on a live session. Not a session status. */
export type StudioMediaReplacement = {
  id: number;
  generation: string;
  media_type: 'audio' | 'thumbnail' | 'video';
  status: MediaReplacementStatus;
  error: string;
  created_at: string | null;
  ready_at: string | null;
  reviewed_at: string | null;
  rejection_reason: string;
  proposed_duration_seconds: number | null;
  /** Present only while the server is waiting for the browser upload. */
  upload_storage_path?: string;
};

export type StudioGuidedSession = {
  id: number;
  session_id: string;
  title: string;
  status: string;
  description?: string;
  is_available?: boolean;
  published_at?: string | null;
  difficulty?: string;
  category?: string;
  primary_category?: string;
  language?: string;
  sound_gender?: string;
  duration?: string;
  duration_minutes?: number;
  instructor?: string;
  environment?: string;
  background_music?: string;
  background_music_creator?: string | null;
  access_tier?: string;
  tags?: string[];
  sub_categories?: string[];
  /** Public library topics. Absent on older servers — do not treat as []. */
  library_topic_codes?: string[];
  /** Hidden internal classifications. Read-only in Studio. */
  internal_classification_codes?: string[];
  /** Suitable invitation windows; omit/null treated as anytime by clients. */
  time_suitability?: TimeSuitabilityValue[] | null;
  thumbnail_url?: string | null;
  /** Public display derivative. Studio previews should prefer this over thumbnail_url. */
  thumbnail_display_url?: string | null;
  thumbnail_optimization_status?: 'pending' | 'processing' | 'ready' | 'failed' | null;
  audio_url?: string | null;
  video_url?: string | null;
  /** Whole seconds into audio where practice begins; null = start of media. */
  practice_start_audio_seconds?: number | null;
  /** Whole seconds into video where practice begins; null = start of media. */
  practice_start_video_seconds?: number | null;
  has_audio?: boolean;
  has_video?: boolean;
  /** Raw worker status; prefer display_status in UI. */
  video_optimization_status?: VideoOptimizationStatus;
  /** pending/processing → optimizing; null = legacy / not in pipeline. */
  video_optimization_display_status?: VideoOptimizationDisplayStatus;
  /** Present on detail responses when optimization failed. */
  video_optimization_error?: string;
  file_metadata?: Record<string, Record<string, unknown>>;
  created_at?: string;
  updated_at?: string;
  /** Latest replacement on detail. Absent from public/mobile payloads. */
  media_replacement?: StudioMediaReplacement | null;
  editorial_status?: string | null;
  editorial?: CreatorEditorialSummary | null;
  /** Present when the server attributes Studio ownership. Absent on older servers. */
  owner_user_id?: number | null;
  created_by_user_id?: number | null;
  guide_id?: number | null;
  guide?: StudioSessionGuideIdentity | null;
  created_on_behalf?: boolean | null;
  ownership_resolution?: 'creator_owned' | 'platform_owned' | null;
  ownership?: GuidedSessionOwnership | null;
  /** Server eligibility for instructor reassignment. Absent on older servers. */
  can_reassign_instructor?: boolean | null;
  /** Present when reassignment is blocked. Absent on older servers. */
  reassignment_block_reason?: string | null;
};

export type AttachGuidedSessionMediaPayload = {
  media_role: 'audio' | 'thumbnail' | 'video';
  storage_url: string;
  storage_path: string;
  file_metadata?: Record<string, unknown>;
};

/** PATCH payload — only editable draft fields; omit immutable/media/status fields. */
export type UpdateGuidedSessionDraftPayload = Partial<{
  title: string;
  description: string;
  duration: string;
  difficulty: string;
  category: string;
  primary_category: string;
  instructor: string;
  environment: string;
  background_music: string;
  background_music_creator: string;
  language: string;
  sound_gender: string;
  access_tier: string;
  tags: string[];
  sub_category_codes?: string[];
  library_topic_codes?: string[];
  time_suitability: TimeSuitabilityValue[];
  practice_start_audio_seconds: number | null;
  practice_start_video_seconds: number | null;
  expected_updated_at: string;
}>;

type StudioGuidedSessionListResponse =
  | StudioGuidedSession[]
  | { sessions: StudioGuidedSession[] }
  | { results: StudioGuidedSession[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export function parseCreatorEditorial(value: unknown): CreatorEditorialSummary | null {
  if (!isRecord(value)) return null;
  const historyRaw = Array.isArray(value.history) ? value.history : [];
  return {
    editorial_status: asString(value.editorial_status),
    review_round:
      typeof value.review_round === 'number' && Number.isInteger(value.review_round)
        ? value.review_round
        : null,
    feedback: asString(value.feedback),
    feedback_at: asString(value.feedback_at),
    can_edit: value.can_edit === true,
    can_resubmit: value.can_resubmit === true,
    history: historyRaw
      .filter((event): event is Record<string, unknown> => isRecord(event) && typeof event.kind === 'string')
      .map((event) => ({
        kind: String(event.kind),
        review_round:
          typeof event.review_round === 'number' && Number.isInteger(event.review_round)
            ? event.review_round
            : null,
        message: asString(event.message) ?? '',
        created_at: asString(event.created_at),
      })),
  };
}

const CREATOR_OMITTED_EDITORIAL_IDENTITY_FIELDS = [
  'last_reviewer_user_id',
  'last_reviewer_display_name',
  'reviewer_user_id',
  'reviewer_display_name',
  'author_user_id',
  'author_display_name',
  'actor_user_id',
  'actor_display_name',
] as const;

export function parseStudioGuidedSession(value: unknown): StudioGuidedSession | null {
  if (!isRecord(value) || typeof value.id !== 'number') return null;
  const session = { ...(value as StudioGuidedSession) } as StudioGuidedSession &
    Record<string, unknown>;
  for (const field of CREATOR_OMITTED_EDITORIAL_IDENTITY_FIELDS) {
    delete session[field];
  }
  const editorial = parseCreatorEditorial(value.editorial);
  const ownerUserId =
    value.owner_user_id === null
      ? null
      : typeof value.owner_user_id === 'number' && Number.isInteger(value.owner_user_id)
        ? value.owner_user_id
        : undefined;
  const createdByUserId =
    value.created_by_user_id === null
      ? null
      : typeof value.created_by_user_id === 'number' && Number.isInteger(value.created_by_user_id)
        ? value.created_by_user_id
        : undefined;
  const guideId =
    value.guide_id === null
      ? null
      : typeof value.guide_id === 'number' && Number.isInteger(value.guide_id)
        ? value.guide_id
        : undefined;
  const ownershipResolution: StudioGuidedSession['ownership_resolution'] =
    value.ownership_resolution === 'creator_owned' || value.ownership_resolution === 'platform_owned'
      ? value.ownership_resolution
      : null;
  const createdOnBehalf =
    value.created_on_behalf === true ? true : value.created_on_behalf === false ? false : null;
  const parsed = {
    ...session,
    editorial_status: asString(value.editorial_status) ?? editorial?.editorial_status ?? null,
    editorial,
    owner_user_id: ownerUserId,
    created_by_user_id: createdByUserId,
    guide_id: guideId,
    guide: parseStudioSessionGuide(value.guide),
    created_on_behalf: createdOnBehalf,
    ownership_resolution: ownershipResolution,
    instructor: asString(value.instructor) ?? session.instructor,
    updated_at: asString(value.updated_at) ?? session.updated_at,
    published_at:
      value.published_at === null
        ? null
        : (asString(value.published_at) ?? session.published_at),
    is_available:
      value.is_available === true ? true : value.is_available === false ? false : session.is_available,
    can_reassign_instructor:
      value.can_reassign_instructor === true
        ? true
        : value.can_reassign_instructor === false
          ? false
          : null,
    reassignment_block_reason:
      typeof value.reassignment_block_reason === 'string' && value.reassignment_block_reason.trim()
        ? value.reassignment_block_reason.trim()
        : value.reassignment_block_reason === null
          ? null
          : undefined,
  };
  return {
    ...parsed,
    ownership: parseGuidedSessionOwnership(value.ownership) ?? deriveGuidedSessionOwnership(parsed),
  };
}

/** Backend list endpoint returns `{ sessions: [...] }` (not DRF default `results`). */
export function parseStudioGuidedSessionList(data: unknown): StudioGuidedSession[] {
  const raw = Array.isArray(data)
    ? data
    : isRecord(data) && Array.isArray(data.sessions)
      ? data.sessions
      : isRecord(data) && Array.isArray(data.results)
        ? data.results
        : [];
  return raw
    .map(parseStudioGuidedSession)
    .filter((session): session is StudioGuidedSession => session != null);
}

async function withToken<T>(
  token: string | null,
  call: (authToken: string) => Promise<T>,
): Promise<T> {
  if (!token) {
    throw new StudioApiError('Not authenticated', 401, null);
  }
  return call(token);
}

export async function createGuidedSessionDraft(
  payload: CreateGuidedSessionDraftPayload,
  token: string | null,
): Promise<StudioGuidedSession> {
  return withToken(token, async (authToken) => {
    const response = await studioFetch<unknown>(`${BASE}/`, {
      method: 'POST',
      body: payload,
      token: authToken,
    });
    const parsed = parseStudioGuidedSession(response);
    if (!parsed) throw new StudioApiError('Invalid session payload.', 500, response);
    return parsed;
  });
}

export async function getGuidedSession(
  id: number,
  token: string | null,
): Promise<StudioGuidedSession> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<unknown>(`${BASE}/${id}/`, {
      method: 'GET',
      token: authToken,
    });
    const parsed = parseStudioGuidedSession(payload);
    if (!parsed) throw new StudioApiError('Invalid session payload.', 500, payload);
    return parsed;
  });
}

export async function updateGuidedSessionDraft(
  id: number,
  payload: UpdateGuidedSessionDraftPayload,
  token: string | null,
): Promise<StudioGuidedSession> {
  return withToken(token, async (authToken) => {
    const response = await studioFetch<unknown>(`${BASE}/${id}/`, {
      method: 'PATCH',
      body: payload,
      token: authToken,
    });
    const parsed = parseStudioGuidedSession(response);
    if (!parsed) throw new StudioApiError('Invalid session payload.', 500, response);
    return parsed;
  });
}

export async function listGuidedSessions(
  token: string | null,
): Promise<StudioGuidedSession[]> {
  return withToken(token, async (authToken) => {
    const data = await studioFetch<StudioGuidedSessionListResponse | unknown>(`${BASE}/`, {
      method: 'GET',
      token: authToken,
    });
    return parseStudioGuidedSessionList(data).sort((a, b) => {
      const aTime = Date.parse(a.updated_at ?? a.created_at ?? '') || 0;
      const bTime = Date.parse(b.updated_at ?? b.created_at ?? '') || 0;
      return bTime - aTime;
    });
  });
}

export async function attachGuidedSessionMedia(
  id: number,
  payload: AttachGuidedSessionMediaPayload,
  token: string | null,
): Promise<StudioGuidedSession> {
  return withToken(token, async (authToken) => {
    const response = await studioFetch<unknown>(`${BASE}/${id}/attach-media/`, {
      method: 'POST',
      body: payload,
      token: authToken,
    });
    const parsed = parseStudioGuidedSession(response);
    if (!parsed) throw new StudioApiError('Invalid session payload.', 500, response);
    return parsed;
  });
}

export async function detachGuidedSessionMedia(
  id: number,
  mediaRole: AttachGuidedSessionMediaPayload['media_role'],
  token: string | null,
): Promise<StudioGuidedSession> {
  return withToken(token, async (authToken) => {
    const response = await studioFetch<unknown>(`${BASE}/${id}/detach-media/`, {
      method: 'POST',
      body: { media_role: mediaRole },
      token: authToken,
    });
    const parsed = parseStudioGuidedSession(response);
    if (!parsed) throw new StudioApiError('Invalid session payload.', 500, response);
    return parsed;
  });
}

/** Re-queue a failed video optimization (empty body). Returns updated session detail. */
export async function retryGuidedSessionVideoOptimization(
  id: number,
  token: string | null,
): Promise<StudioGuidedSession> {
  return withToken(token, async (authToken) => {
    const response = await studioFetch<unknown>(`${BASE}/${id}/retry-video-optimization/`, {
      method: 'POST',
      token: authToken,
    });
    const parsed = parseStudioGuidedSession(response);
    if (!parsed) throw new StudioApiError('Invalid session payload.', 500, response);
    return parsed;
  });
}

export type StartMediaReplacementPayload = {
  extension?: string;
  media_type?: 'audio' | 'thumbnail' | 'video';
};

export type AttachMediaReplacementPayload = {
  generation: string;
  storage_path: string;
  storage_url: string;
};

type MediaReplacementResponse = {
  media_replacement: StudioMediaReplacement | null;
};

export async function startGuidedSessionMediaReplacement(
  id: number,
  payload: StartMediaReplacementPayload,
  token: string | null,
): Promise<StudioMediaReplacement> {
  const data = await withToken(token, (authToken) =>
    studioFetch<MediaReplacementResponse>(`${BASE}/${id}/media-replacement/`, {
      method: 'POST',
      body: payload,
      token: authToken,
    }),
  );
  if (!data.media_replacement) {
    throw new Error('Media replacement did not start.');
  }
  return data.media_replacement;
}

export async function getGuidedSessionMediaReplacement(
  id: number,
  token: string | null,
): Promise<StudioMediaReplacement | null> {
  const data = await withToken(token, (authToken) =>
    studioFetch<MediaReplacementResponse>(`${BASE}/${id}/media-replacement/`, {
      method: 'GET',
      token: authToken,
    }),
  );
  return data.media_replacement;
}

export async function attachGuidedSessionMediaReplacement(
  id: number,
  payload: AttachMediaReplacementPayload,
  token: string | null,
): Promise<StudioMediaReplacement> {
  const data = await withToken(token, (authToken) =>
    studioFetch<MediaReplacementResponse>(`${BASE}/${id}/media-replacement/attach/`, {
      method: 'POST',
      body: payload,
      token: authToken,
    }),
  );
  if (!data.media_replacement) {
    throw new Error('Media replacement was not attached.');
  }
  return data.media_replacement;
}

export async function retryGuidedSessionMediaReplacement(
  id: number,
  generation: string,
  token: string | null,
): Promise<StudioMediaReplacement> {
  const data = await withToken(token, (authToken) =>
    studioFetch<MediaReplacementResponse>(`${BASE}/${id}/media-replacement/retry/`, {
      method: 'POST',
      body: { generation },
      token: authToken,
    }),
  );
  if (!data.media_replacement) {
    throw new Error('Media replacement could not be retried.');
  }
  return data.media_replacement;
}

export async function discardGuidedSessionMediaReplacement(
  id: number,
  generation: string,
  token: string | null,
): Promise<StudioMediaReplacement> {
  const data = await withToken(token, (authToken) =>
    studioFetch<MediaReplacementResponse>(`${BASE}/${id}/media-replacement/discard/`, {
      method: 'POST',
      body: { generation },
      token: authToken,
    }),
  );
  if (!data.media_replacement) {
    throw new Error('Media replacement could not be discarded.');
  }
  return data.media_replacement;
}

export async function publishGuidedSession(
  id: number,
  token: string | null,
): Promise<StudioGuidedSession> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<unknown>(`${BASE}/${id}/publish/`, {
      method: 'POST',
      token: authToken,
    });
    const parsed = parseStudioGuidedSession(payload);
    if (!parsed) throw new StudioApiError('Invalid session payload.', 500, payload);
    return parsed;
  });
}

export async function resubmitGuidedSession(
  id: number,
  body: { expected_updated_at: string; message?: string },
  token: string | null,
): Promise<StudioGuidedSession> {
  return withToken(token, async (authToken) => {
    const payload = await studioFetch<unknown>(`${BASE}/${id}/resubmit/`, {
      method: 'POST',
      body,
      token: authToken,
    });
    const parsed = parseStudioGuidedSession(payload);
    if (!parsed) throw new StudioApiError('Invalid session payload.', 500, payload);
    return parsed;
  });
}
