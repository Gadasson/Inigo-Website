/**
 * Creator Update video authoring: configuration, local validation, trim and
 * cover selection, and the server video contract.
 *
 * All trim and cover timestamps are absolute milliseconds in the original
 * source file.
 */

export const CREATOR_UPDATE_VIDEO_ENABLED_KEY = 'creator_update_video_enabled';
export const CREATOR_UPDATE_VIDEO_CONFIG_KEY = 'creator_update_video';

export type CreatorUpdateVideoConfig = {
  enabled: boolean;
  maxSourceDurationSeconds: number;
  maxDurationSeconds: number;
  maxUploadBytes: number;
};

export const CREATOR_UPDATE_VIDEO_DEFAULT_LIMITS = {
  maxSourceDurationSeconds: 300,
  maxDurationSeconds: 90,
  maxUploadBytes: 200 * 1024 * 1024,
} as const;

/** Same bounds and hard ceilings as the server normalizer. */
const SOURCE_DURATION_BOUNDS = { min: 5, max: 600 } as const;
const PUBLISHED_DURATION_BOUNDS = { min: 5, max: 180 } as const;
const UPLOAD_BYTES_BOUNDS = { min: 1024 * 1024, max: 200 * 1024 * 1024 } as const;

export const DISABLED_CREATOR_UPDATE_VIDEO_CONFIG: CreatorUpdateVideoConfig = {
  enabled: false,
  ...CREATOR_UPDATE_VIDEO_DEFAULT_LIMITS,
};

/** Shortest selectable segment. */
export const CREATOR_UPDATE_VIDEO_MIN_SEGMENT_MS = 1000;
/** Container metadata is often a few frames longer than the nominal length. */
export const CREATOR_UPDATE_VIDEO_DURATION_TOLERANCE_MS = 100;
/** Source-limit tolerance for imprecise browser metadata. The server re-checks. */
export const CREATOR_UPDATE_VIDEO_SOURCE_TOLERANCE_MS = 500;

export const CREATOR_UPDATE_VIDEO_EXTENSIONS = ['mp4', 'mov', 'm4v'] as const;
export const CREATOR_UPDATE_VIDEO_MIME_TYPES = ['video/mp4', 'video/quicktime', 'video/x-m4v'] as const;
/** Upload intents accept only these content types. */
export type CreatorUpdateVideoUploadContentType = 'video/mp4' | 'video/quicktime';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function coerceMapping(raw: unknown): Record<string, unknown> | null {
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw);
      return isRecord(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return isRecord(raw) ? raw : null;
}

function boundedInt(value: unknown, fallback: number, bounds: { min: number; max: number }): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) return fallback;
  if (value < bounds.min || value > bounds.max) return fallback;
  return value;
}

/**
 * Reads the `creator_update_video_enabled` feature gate
 * (`remote_config.feature_gates`) and `remote_config.creator_update_video`
 * from the bootstrap already loaded for Studio. Only `enabled: true` enables
 * video. Invalid limits fall back to safe defaults, and the published limit
 * never exceeds the source limit.
 */
export function parseCreatorUpdateVideoConfig(remoteConfig: unknown): CreatorUpdateVideoConfig {
  if (!isRecord(remoteConfig)) return { ...DISABLED_CREATOR_UPDATE_VIDEO_CONFIG };
  const gates = isRecord(remoteConfig.feature_gates) ? remoteConfig.feature_gates : {};
  const gate = gates[CREATOR_UPDATE_VIDEO_ENABLED_KEY];
  const enabled = isRecord(gate) && gate.enabled === true;
  const limits = coerceMapping(remoteConfig[CREATOR_UPDATE_VIDEO_CONFIG_KEY]) ?? {};
  const maxSourceDurationSeconds = boundedInt(
    limits.max_source_duration_seconds,
    CREATOR_UPDATE_VIDEO_DEFAULT_LIMITS.maxSourceDurationSeconds,
    SOURCE_DURATION_BOUNDS,
  );
  const maxDurationSeconds = Math.min(
    boundedInt(
      limits.max_duration_seconds,
      CREATOR_UPDATE_VIDEO_DEFAULT_LIMITS.maxDurationSeconds,
      PUBLISHED_DURATION_BOUNDS,
    ),
    maxSourceDurationSeconds,
  );
  const maxUploadBytes = boundedInt(
    limits.max_upload_bytes,
    CREATOR_UPDATE_VIDEO_DEFAULT_LIMITS.maxUploadBytes,
    UPLOAD_BYTES_BOUNDS,
  );
  return { enabled, maxSourceDurationSeconds, maxDurationSeconds, maxUploadBytes };
}

export function creatorUpdateVideoConfigsEqual(
  left: CreatorUpdateVideoConfig | null | undefined,
  right: CreatorUpdateVideoConfig | null | undefined,
): boolean {
  const a = left ?? DISABLED_CREATOR_UPDATE_VIDEO_CONFIG;
  const b = right ?? DISABLED_CREATOR_UPDATE_VIDEO_CONFIG;
  return (
    a.enabled === b.enabled &&
    a.maxSourceDurationSeconds === b.maxSourceDurationSeconds &&
    a.maxDurationSeconds === b.maxDurationSeconds &&
    a.maxUploadBytes === b.maxUploadBytes
  );
}

/* ------------------------------------------------------------------ */
/* Local file validation                                               */
/* ------------------------------------------------------------------ */

export type CreatorUpdateVideoFileIssue = 'type' | 'empty' | 'tooLarge';

export function creatorUpdateVideoAccept(): string {
  return 'video/mp4,video/quicktime,video/x-m4v,.mp4,.mov,.m4v';
}

function fileExtension(name: string): string {
  const index = name.lastIndexOf('.');
  if (index < 0 || index === name.length - 1) return '';
  return name.slice(index + 1).toLowerCase();
}

/**
 * MP4 and MOV recordings only. Android pickers may report an empty or generic
 * MIME type, so a known extension is enough. Browser playback support is not
 * required here.
 */
export function validateCreatorUpdateVideoFile(
  file: { name: string; type: string; size: number },
  config: Pick<CreatorUpdateVideoConfig, 'maxUploadBytes'>,
): CreatorUpdateVideoFileIssue | null {
  const extension = fileExtension(file.name);
  const mime = file.type.trim().toLowerCase();
  const knownExtension = (CREATOR_UPDATE_VIDEO_EXTENSIONS as readonly string[]).includes(extension);
  const knownMime = (CREATOR_UPDATE_VIDEO_MIME_TYPES as readonly string[]).includes(mime);
  const genericMime = mime === '' || mime === 'application/octet-stream' || mime.startsWith('video/');
  const typeOk = knownExtension ? genericMime : extension === '' && knownMime;
  if (!typeOk) return 'type';
  if (!Number.isFinite(file.size) || file.size <= 0) return 'empty';
  if (file.size > config.maxUploadBytes) return 'tooLarge';
  return null;
}

/** M4V is an MP4 container, so it uploads as video/mp4. */
export function creatorUpdateVideoUploadContentType(file: {
  name: string;
  type: string;
}): CreatorUpdateVideoUploadContentType {
  const mime = file.type.trim().toLowerCase();
  if (mime === 'video/quicktime') return 'video/quicktime';
  if (mime === 'video/mp4' || mime === 'video/x-m4v') return 'video/mp4';
  return fileExtension(file.name) === 'mov' ? 'video/quicktime' : 'video/mp4';
}

export type CreatorUpdateVideoSourceMeta = {
  /** Null when the browser could not read container metadata. */
  durationMs: number | null;
  width: number | null;
  height: number | null;
  /** False when metadata loaded but the browser cannot decode frames. */
  playable: boolean;
};

export type CreatorUpdateVideoSourceIssue = 'sourceTooLong' | 'sourceTooShort';

export function validateCreatorUpdateVideoSource(
  meta: Pick<CreatorUpdateVideoSourceMeta, 'durationMs'>,
  config: Pick<CreatorUpdateVideoConfig, 'maxSourceDurationSeconds'>,
): CreatorUpdateVideoSourceIssue | null {
  if (meta.durationMs == null) return null;
  if (meta.durationMs > config.maxSourceDurationSeconds * 1000 + CREATOR_UPDATE_VIDEO_SOURCE_TOLERANCE_MS) {
    return 'sourceTooLong';
  }
  if (meta.durationMs < CREATOR_UPDATE_VIDEO_MIN_SEGMENT_MS) return 'sourceTooShort';
  return null;
}

/** Trimming is required only when the source is longer than the published limit. */
export function creatorUpdateVideoNeedsTrim(durationMs: number | null, maxDurationMs: number): boolean {
  if (durationMs == null) return false;
  return durationMs > maxDurationMs + CREATOR_UPDATE_VIDEO_DURATION_TOLERANCE_MS;
}

/* ------------------------------------------------------------------ */
/* Trim selection                                                      */
/* ------------------------------------------------------------------ */

export type CreatorUpdateVideoSelection = { startMs: number; endMs: number };

export type CreatorUpdateVideoBounds = {
  durationMs: number;
  maxDurationMs: number;
  minSegmentMs?: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function minSegment(bounds: CreatorUpdateVideoBounds): number {
  return Math.min(bounds.minSegmentMs ?? CREATOR_UPDATE_VIDEO_MIN_SEGMENT_MS, bounds.durationMs);
}

/** Whole video when it fits, otherwise the first allowed segment. */
export function defaultCreatorUpdateVideoSelection(
  bounds: CreatorUpdateVideoBounds,
): CreatorUpdateVideoSelection {
  const duration = Math.max(0, Math.round(bounds.durationMs));
  return { startMs: 0, endMs: Math.min(duration, bounds.maxDurationMs) };
}

export function creatorUpdateVideoSelectionLength(selection: CreatorUpdateVideoSelection): number {
  return Math.max(0, selection.endMs - selection.startMs);
}

/** Start moves alone. The end stays put and the length stays within limits. */
export function setCreatorUpdateVideoSelectionStart(
  selection: CreatorUpdateVideoSelection,
  nextStartMs: number,
  bounds: CreatorUpdateVideoBounds,
): CreatorUpdateVideoSelection {
  const lower = Math.max(0, selection.endMs - bounds.maxDurationMs);
  const upper = selection.endMs - minSegment(bounds);
  return { startMs: Math.round(clamp(nextStartMs, lower, Math.max(lower, upper))), endMs: selection.endMs };
}

/** End moves alone. The start stays put and the length stays within limits. */
export function setCreatorUpdateVideoSelectionEnd(
  selection: CreatorUpdateVideoSelection,
  nextEndMs: number,
  bounds: CreatorUpdateVideoBounds,
): CreatorUpdateVideoSelection {
  const lower = selection.startMs + minSegment(bounds);
  const upper = Math.min(bounds.durationMs, selection.startMs + bounds.maxDurationMs);
  return { startMs: selection.startMs, endMs: Math.round(clamp(nextEndMs, Math.min(lower, upper), upper)) };
}

/** Repositions a fixed-length selection inside the source. */
export function moveCreatorUpdateVideoSelection(
  selection: CreatorUpdateVideoSelection,
  nextStartMs: number,
  bounds: CreatorUpdateVideoBounds,
): CreatorUpdateVideoSelection {
  const length = creatorUpdateVideoSelectionLength(selection);
  const startMs = Math.round(clamp(nextStartMs, 0, Math.max(0, bounds.durationMs - length)));
  return { startMs, endMs: startMs + length };
}

export function normalizeCreatorUpdateVideoSelection(
  selection: CreatorUpdateVideoSelection,
  bounds: CreatorUpdateVideoBounds,
): CreatorUpdateVideoSelection {
  const duration = Math.max(0, Math.round(bounds.durationMs));
  const startMs = Math.round(clamp(selection.startMs, 0, duration));
  const endMs = Math.round(
    clamp(selection.endMs, Math.min(duration, startMs + minSegment(bounds)), Math.min(duration, startMs + bounds.maxDurationMs)),
  );
  return { startMs, endMs };
}

/* ------------------------------------------------------------------ */
/* Cover frame                                                         */
/* ------------------------------------------------------------------ */

export type CreatorUpdateVideoCover = { mode: 'auto' } | { mode: 'frame'; frameMs: number };

export const AUTO_CREATOR_UPDATE_VIDEO_COVER: CreatorUpdateVideoCover = { mode: 'auto' };

/** First manual frame: one second in, or the middle of a very short segment. */
export function initialCreatorUpdateVideoCoverFrame(selection: CreatorUpdateVideoSelection): number {
  const length = creatorUpdateVideoSelectionLength(selection);
  return selection.startMs + Math.round(Math.min(1000, length / 2));
}

/** The server requires start <= cover < end. */
export function clampCreatorUpdateVideoCoverFrame(
  frameMs: number,
  selection: CreatorUpdateVideoSelection,
): number {
  return Math.round(clamp(frameMs, selection.startMs, Math.max(selection.startMs, selection.endMs - 1)));
}

/**
 * Keeps a manual cover inside the chosen segment. When the trim moves past the
 * chosen frame, the cover safely returns to automatic selection.
 */
export function reconcileCreatorUpdateVideoCover(
  cover: CreatorUpdateVideoCover,
  selection: CreatorUpdateVideoSelection,
): { cover: CreatorUpdateVideoCover; reset: boolean } {
  if (cover.mode === 'auto') return { cover, reset: false };
  if (cover.frameMs >= selection.startMs && cover.frameMs < selection.endMs) {
    return { cover, reset: false };
  }
  return { cover: AUTO_CREATOR_UPDATE_VIDEO_COVER, reset: true };
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

/** `m:ss`, or `m:ss.t` with tenths for precise trim handles. */
export function formatCreatorUpdateVideoTime(ms: number, options?: { tenths?: boolean }): string {
  const safe = Math.max(0, Number.isFinite(ms) ? ms : 0);
  if (options?.tenths) {
    const totalTenths = Math.floor(safe / 100);
    const minutes = Math.floor(totalTenths / 600);
    const seconds = Math.floor((totalTenths % 600) / 10);
    const tenths = totalTenths % 10;
    return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths}`;
  }
  const totalSeconds = Math.round(safe / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** Human duration limit for helper copy, e.g. "דקה וחצי" / "a minute and a half". */
export function formatCreatorUpdateVideoLimitDuration(seconds: number, locale: string): string {
  const he = locale.startsWith('he');
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (seconds < 60) return he ? `${seconds} שניות` : `${seconds} seconds`;
  if (seconds === 90) return he ? 'דקה וחצי' : 'a minute and a half';
  if (rest === 0) {
    if (he) return minutes === 1 ? 'דקה' : minutes === 2 ? 'שתי דקות' : `${minutes} דקות`;
    return minutes === 1 ? 'one minute' : `${minutes} minutes`;
  }
  const clock = `${minutes}:${String(rest).padStart(2, '0')}`;
  return he ? `${clock} דקות` : `${clock} minutes`;
}

/** Binary megabytes, rounded, matching the product copy ("200MB"). */
export function formatCreatorUpdateVideoLimitSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024 && Number.isInteger(mb / 1024)) return `${mb / 1024}GB`;
  return `${Math.round(mb)}MB`;
}

export function formatCreatorUpdateVideoFileSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 10 ? `${Math.round(mb)}MB` : `${mb.toFixed(1)}MB`;
}

/* ------------------------------------------------------------------ */
/* Server video contract                                               */
/* ------------------------------------------------------------------ */

/** Server `pending` is shown as processing. */
export type CreatorUpdateVideoStatus = 'processing' | 'ready' | 'failed';

/**
 * Working video (`video`) or approved video (`approved.video`). The working
 * shape nests short-lived signed URLs under `preview`; the approved shape has
 * public `url`, `poster_url` and `thumbnail_url` and no status.
 */
export type CreatorUpdateVideo = {
  status: CreatorUpdateVideoStatus;
  playbackUrl: string | null;
  previewExpiresAt?: string | null;
  posterUrl: string | null;
  thumbnailUrl: string | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  trimStartMs: number | null;
  trimEndMs: number | null;
  coverFrameMs: number | null;
  errorCode: string | null;
  retryable: boolean;
};

function asTrimmedString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function asHttpUrl(value: unknown): string | null {
  const trimmed = asTrimmedString(value);
  if (!trimmed) return null;
  return trimmed.startsWith('https://') || trimmed.startsWith('http://') ? trimmed : null;
}

function asNonNegativeInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
}

function parseVideoStatus(value: unknown, playbackUrl: string | null): CreatorUpdateVideoStatus {
  if (value === 'ready') return 'ready';
  if (value === 'failed') return 'failed';
  if (typeof value === 'string' && value.trim()) return 'processing';
  return playbackUrl ? 'ready' : 'processing';
}

export function parseCreatorUpdateVideo(value: unknown): CreatorUpdateVideo | null {
  if (!isRecord(value)) return null;
  const preview = isRecord(value.preview) ? value.preview : {};
  const playbackUrl = asHttpUrl(value.url) ?? asHttpUrl(preview.url);
  const status = parseVideoStatus(value.status, playbackUrl);
  return {
    status,
    playbackUrl,
    previewExpiresAt: asTrimmedString(preview.expires_at),
    posterUrl: asHttpUrl(value.poster_url) ?? asHttpUrl(preview.poster_url),
    thumbnailUrl: asHttpUrl(value.thumbnail_url) ?? asHttpUrl(preview.thumbnail_url),
    durationMs: asNonNegativeInt(value.duration_ms),
    width: asNonNegativeInt(value.width),
    height: asNonNegativeInt(value.height),
    trimStartMs: asNonNegativeInt(value.trim_start_ms),
    trimEndMs: asNonNegativeInt(value.trim_end_ms),
    coverFrameMs: asNonNegativeInt(value.cover_frame_ms),
    errorCode: asTrimmedString(value.error),
    retryable: status === 'failed' && value.retryable === true,
  };
}

/**
 * Compares what a reviewer sees. URLs are stable when the working video is the
 * approved one; a new encode always has new output paths.
 */
export function creatorUpdateVideosEqual(
  left: CreatorUpdateVideo | null | undefined,
  right: CreatorUpdateVideo | null | undefined,
): boolean {
  if (!left || !right) return !left && !right;
  return (
    left.status === right.status &&
    left.playbackUrl === right.playbackUrl &&
    left.posterUrl === right.posterUrl
  );
}

export type CreatorUpdateVideoUploadIntentRequest = {
  content_type: CreatorUpdateVideoUploadContentType;
  size_bytes: number;
};

export type CreatorUpdateVideoUploadIntent = {
  uploadId: string;
  /**
   * Server-issued GCS resumable session URL bound to one private object, this
   * content type and exactly `sizeBytes`. A bearer credential: never log,
   * persist or report it.
   */
  uploadUrl: string;
  contentType: CreatorUpdateVideoUploadContentType;
  sizeBytes: number;
  maxUploadBytes: number | null;
  expiresAt: string | null;
};

export function buildCreatorUpdateVideoUploadIntentRequest(file: {
  name: string;
  type: string;
  size: number;
}): CreatorUpdateVideoUploadIntentRequest {
  return { content_type: creatorUpdateVideoUploadContentType(file), size_bytes: file.size };
}

export function parseCreatorUpdateVideoUploadIntent(value: unknown): CreatorUpdateVideoUploadIntent | null {
  if (!isRecord(value)) return null;
  const uploadId = asTrimmedString(value.upload_id);
  const uploadUrl = asTrimmedString(value.upload_url);
  const sizeBytes = asNonNegativeInt(value.size_bytes);
  if (!uploadId || !uploadUrl || !uploadUrl.startsWith('https://')) return null;
  if (value.upload_method !== 'PUT' || !sizeBytes) return null;
  if (value.content_type !== 'video/quicktime' && value.content_type !== 'video/mp4') return null;
  return {
    uploadId,
    uploadUrl,
    contentType: value.content_type,
    sizeBytes,
    maxUploadBytes: asNonNegativeInt(value.max_upload_bytes),
    expiresAt: asTrimmedString(value.expires_at),
  };
}

export type CreatorUpdateVideoAttachPayload = {
  upload_id: string;
  trim_start_ms: number | null;
  trim_end_ms: number | null;
  cover_frame_ms: number | null;
  expected_updated_at: string;
};

/**
 * Absolute source milliseconds. A selection covering the whole source is sent
 * as null trim so the server uses its own probed duration.
 */
export function buildCreatorUpdateVideoAttachPayload(input: {
  uploadId: string;
  selection: CreatorUpdateVideoSelection | null;
  sourceDurationMs: number | null;
  cover: CreatorUpdateVideoCover;
  expectedUpdatedAt: string;
}): CreatorUpdateVideoAttachPayload {
  const selection = input.selection;
  const cover =
    selection && input.cover.mode === 'frame'
      ? clampCreatorUpdateVideoCoverFrame(input.cover.frameMs, selection)
      : null;
  const wholeSource =
    selection != null &&
    input.sourceDurationMs != null &&
    selection.startMs <= 0 &&
    selection.endMs >= input.sourceDurationMs;
  return {
    upload_id: input.uploadId,
    trim_start_ms: selection && !wholeSource ? Math.round(selection.startMs) : null,
    trim_end_ms: selection && !wholeSource ? Math.round(selection.endMs) : null,
    cover_frame_ms: cover,
    expected_updated_at: input.expectedUpdatedAt,
  };
}

export type CreatorUpdateVideoFailureMessageKey =
  | 'videoServerUnsupported'
  | 'videoServerTooLarge'
  | 'videoServerSourceTooLong'
  | 'videoServerSelection'
  | 'videoServerUploadGone'
  | 'videoServerUploadMismatch'
  | 'videoServerTooManyUploads'
  | 'videoServerDisabled'
  | 'videoServerForbidden'
  | 'videoServerPublicationRestricted'
  | 'videoServerBusy'
  | 'videoServerUploadUnavailable'
  | 'videoServerOriginNotAllowed'
  | 'videoServerSourceExpired'
  | 'videoServerRetryUnavailable'
  | 'videoServerNotEditable'
  | 'videoServerConflict'
  | 'videoStorageDenied'
  | 'videoStorageNetwork';

const FAILURE_MESSAGE_KEYS: Record<string, CreatorUpdateVideoFailureMessageKey> = {
  unsupported_video: 'videoServerUnsupported',
  unsupported_video_codec: 'videoServerUnsupported',
  invalid_video: 'videoServerUnsupported',
  video_stream_missing: 'videoServerUnsupported',
  video_resolution_unsupported: 'videoServerUnsupported',
  upload_too_large: 'videoServerTooLarge',
  source_too_long: 'videoServerSourceTooLong',
  trim_required: 'videoServerSelection',
  selection_too_long: 'videoServerSelection',
  selection_too_short: 'videoServerSelection',
  invalid_trim: 'videoServerSelection',
  invalid_cover_frame: 'videoServerSelection',
  upload_not_found: 'videoServerUploadGone',
  upload_expired: 'videoServerUploadGone',
  upload_missing: 'videoServerUploadGone',
  upload_size_mismatch: 'videoServerUploadMismatch',
  too_many_pending_uploads: 'videoServerTooManyUploads',
  creator_update_video_disabled: 'videoServerDisabled',
  creator_update_video_pilot_forbidden: 'videoServerForbidden',
  creator_update_video_publication_restricted: 'videoServerPublicationRestricted',
  video_probe_unavailable: 'videoServerBusy',
  video_probe_timeout: 'videoServerBusy',
  upload_unavailable: 'videoServerUploadUnavailable',
  upload_origin_not_allowed: 'videoServerOriginNotAllowed',
  video_source_expired: 'videoServerSourceExpired',
  video_retry_unavailable: 'videoServerRetryUnavailable',
  not_editable: 'videoServerNotEditable',
  concurrency_conflict: 'videoServerConflict',
  storage_unauthorized: 'videoStorageDenied',
  storage_session_expired: 'videoServerUploadGone',
  storage_rejected: 'videoServerUploadMismatch',
  storage_network: 'videoStorageNetwork',
};

/** Upload-intent, transfer, attach and retry failure reasons. */
export function creatorUpdateVideoFailureMessageKey(
  reason: string | null | undefined,
): CreatorUpdateVideoFailureMessageKey | null {
  return reason ? FAILURE_MESSAGE_KEYS[reason] ?? null : null;
}

/**
 * Client-side reason for a failed PUT to the resumable session. `null` status
 * is a network or CORS failure (the browser hides the response). Server
 * errors and unexpected statuses fall back to the generic upload failure.
 */
export function creatorUpdateVideoTransferFailureReason(status: number | null): string {
  if (status == null || status === 0) return 'storage_network';
  if (status === 401 || status === 403) return 'storage_unauthorized';
  if (status === 404 || status === 410) return 'storage_session_expired';
  if (status >= 400 && status < 500) return 'storage_rejected';
  return 'storage_failed';
}

export type CreatorUpdateVideoSessionCancelResult = 'cancelled' | 'gone' | 'completed' | 'unknown';

/**
 * Result of `DELETE` on a GCS resumable session. GCS answers 499 when the
 * session is cancelled; 404/410 when it no longer exists; 200/201 when the
 * upload had already finished (the server cancel then deletes the object).
 */
export function classifyCreatorUpdateVideoSessionCancel(
  status: number | null,
): CreatorUpdateVideoSessionCancelResult {
  if (status === 499 || status === 204) return 'cancelled';
  if (status === 404 || status === 410) return 'gone';
  if (status === 200 || status === 201) return 'completed';
  return 'unknown';
}

/** `GET /video/`: the lightweight processing status. */
export type CreatorUpdateVideoStatusSnapshot = {
  updatedAt: string | null;
  video: CreatorUpdateVideo | null;
};

export function parseCreatorUpdateVideoStatusSnapshot(value: unknown): CreatorUpdateVideoStatusSnapshot | null {
  if (!isRecord(value)) return null;
  return { updatedAt: asTrimmedString(value.updated_at), video: parseCreatorUpdateVideo(value.video) };
}

export function creatorUpdateVideoUploadIntentPath(id: number): string {
  return `/api/studio/creator-updates/${id}/video/upload-intent/`;
}

export function creatorUpdateVideoUploadCancelPath(id: number, uploadId: string): string {
  return `/api/studio/creator-updates/${id}/video/upload-intent/${encodeURIComponent(uploadId)}/cancel/`;
}

export function creatorUpdateVideoPath(id: number): string {
  return `/api/studio/creator-updates/${id}/video/`;
}

export function creatorUpdateVideoRetryPath(id: number): string {
  return `/api/studio/creator-updates/${id}/video/retry/`;
}

/* ------------------------------------------------------------------ */
/* Processing status checks                                            */
/* ------------------------------------------------------------------ */

/** Bounded backoff. After the last delay, checks stop until the user asks. */
export const CREATOR_UPDATE_VIDEO_STATUS_DELAYS_MS = [
  4_000, 6_000, 10_000, 15_000, 20_000, 30_000, 45_000, 60_000,
] as const;

export function creatorUpdateVideoStatusDelay(attempt: number): number | null {
  if (!Number.isInteger(attempt) || attempt < 0) return null;
  return CREATOR_UPDATE_VIDEO_STATUS_DELAYS_MS[attempt] ?? null;
}

export function shouldCheckCreatorUpdateVideoStatus(input: {
  videoStatus: CreatorUpdateVideoStatus | null | undefined;
  visible: boolean;
  mounted: boolean;
}): boolean {
  return input.mounted && input.visible && input.videoStatus === 'processing';
}

type MediaRefreshRecord = {
  kind: string;
  status: string;
  title: string;
  body: string;
  externalUrl: string | null;
  expiresAt: string | null;
  promotionEndsAt: string | null;
  updatedAt: string;
  imageUrl: string | null;
  video: CreatorUpdateVideo | null;
};

/**
 * Applies a status refresh without touching form state. When only media
 * changed on the server, the fresh record (including `updatedAt`) is adopted.
 * When anything else changed, only the media fields are copied and the old
 * `updatedAt` is kept, so the next save surfaces a concurrency conflict
 * instead of silently overwriting someone else's edit.
 */
export function mergeCreatorUpdateMediaRefresh<T extends MediaRefreshRecord>(current: T, next: T): T {
  const contentUnchanged =
    current.kind === next.kind &&
    current.status === next.status &&
    current.title === next.title &&
    current.body === next.body &&
    current.externalUrl === next.externalUrl &&
    current.expiresAt === next.expiresAt &&
    current.promotionEndsAt === next.promotionEndsAt;
  if (contentUnchanged) return next;
  return { ...current, imageUrl: next.imageUrl, video: next.video };
}

/* ------------------------------------------------------------------ */
/* Attach recovery                                                     */
/* ------------------------------------------------------------------ */

export type CreatorUpdatePendingVideoAttach = {
  updateId: number;
  uploadId: string;
  selection: CreatorUpdateVideoSelection | null;
  cover: CreatorUpdateVideoCover;
  fileName: string;
  savedAt: number;
};

/** Upload intents are short-lived; stale recovery entries are discarded. */
export const CREATOR_UPDATE_PENDING_ATTACH_TTL_MS = 6 * 60 * 60 * 1000;

export function creatorUpdatePendingVideoAttachKey(updateId: number): string {
  return `studio-creator-update-video-attach:v1:${updateId}`;
}

function parseSelection(value: unknown): CreatorUpdateVideoSelection | null {
  if (!isRecord(value)) return null;
  const startMs = asNonNegativeInt(value.startMs);
  const endMs = asNonNegativeInt(value.endMs);
  if (startMs == null || endMs == null || endMs <= startMs) return null;
  return { startMs, endMs };
}

function parseCover(value: unknown): CreatorUpdateVideoCover {
  if (isRecord(value) && value.mode === 'frame') {
    const frameMs = asNonNegativeInt(value.frameMs);
    if (frameMs != null) return { mode: 'frame', frameMs };
  }
  return AUTO_CREATOR_UPDATE_VIDEO_COVER;
}

export function parseCreatorUpdatePendingVideoAttach(
  raw: string | null,
  updateId: number,
  now: number = Date.now(),
): CreatorUpdatePendingVideoAttach | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || value.updateId !== updateId) return null;
    const uploadId = asTrimmedString(value.uploadId);
    const savedAt = typeof value.savedAt === 'number' ? value.savedAt : null;
    if (!uploadId || savedAt == null || now - savedAt > CREATOR_UPDATE_PENDING_ATTACH_TTL_MS) return null;
    return {
      updateId,
      uploadId,
      selection: parseSelection(value.selection),
      cover: parseCover(value.cover),
      fileName: typeof value.fileName === 'string' ? value.fileName.slice(0, 255) : '',
      savedAt,
    };
  } catch {
    return null;
  }
}
