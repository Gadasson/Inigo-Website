import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { creatorUpdateVideoConfigFrom, parseStudioAccess } from '@/lib/api/studioBootstrap';
import {
  creatorUpdateListHasVideo,
  creatorUpdateListImage,
  parseCreatorUpdateRecord,
  type CreatorUpdateRecord,
} from '@/lib/studio/creatorUpdate';
import { creatorUpdateReviewChangedFields } from '@/lib/studio/creatorUpdateReview';
import {
  AUTO_CREATOR_UPDATE_VIDEO_COVER,
  CREATOR_UPDATE_PENDING_ATTACH_TTL_MS,
  CREATOR_UPDATE_VIDEO_STATUS_DELAYS_MS,
  buildCreatorUpdateVideoAttachPayload,
  buildCreatorUpdateVideoUploadIntentRequest,
  clampCreatorUpdateVideoCoverFrame,
  classifyCreatorUpdateVideoSessionCancel,
  creatorUpdateVideoFailureMessageKey,
  creatorUpdateVideoTransferFailureReason,
  creatorUpdateVideoNeedsTrim,
  creatorUpdateVideoPath,
  creatorUpdateVideoRetryPath,
  creatorUpdateVideoStatusDelay,
  creatorUpdateVideoUploadContentType,
  creatorUpdateVideoUploadCancelPath,
  creatorUpdateVideoUploadIntentPath,
  creatorUpdateVideosEqual,
  defaultCreatorUpdateVideoSelection,
  formatCreatorUpdateVideoLimitDuration,
  formatCreatorUpdateVideoLimitSize,
  formatCreatorUpdateVideoTime,
  initialCreatorUpdateVideoCoverFrame,
  mergeCreatorUpdateMediaRefresh,
  moveCreatorUpdateVideoSelection,
  normalizeCreatorUpdateVideoSelection,
  parseCreatorUpdatePendingVideoAttach,
  parseCreatorUpdateVideo,
  parseCreatorUpdateVideoConfig,
  parseCreatorUpdateVideoStatusSnapshot,
  parseCreatorUpdateVideoUploadIntent,
  reconcileCreatorUpdateVideoCover,
  setCreatorUpdateVideoSelectionEnd,
  setCreatorUpdateVideoSelectionStart,
  shouldCheckCreatorUpdateVideoStatus,
  validateCreatorUpdateVideoFile,
  validateCreatorUpdateVideoSource,
} from '@/lib/studio/creatorUpdateVideo';

const MiB = 1024 * 1024;
const LIMITS = { maxSourceDurationSeconds: 300, maxDurationSeconds: 90, maxUploadBytes: 200 * MiB };
const BOUNDS_90 = { durationMs: 240_000, maxDurationMs: 90_000 };

function remoteConfig(gateEnabled: unknown, limits?: unknown) {
  return {
    feature_gates: gateEnabled === undefined ? {} : { creator_update_video_enabled: { enabled: gateEnabled } },
    ...(limits === undefined ? {} : { creator_update_video: limits }),
  };
}

describe('creator update video config', () => {
  it('enables video only when the feature gate is explicitly true', () => {
    assert.equal(parseCreatorUpdateVideoConfig(remoteConfig(true)).enabled, true);
    assert.equal(parseCreatorUpdateVideoConfig(remoteConfig(false)).enabled, false);
    assert.equal(parseCreatorUpdateVideoConfig(remoteConfig('true')).enabled, false);
    assert.equal(parseCreatorUpdateVideoConfig(remoteConfig(undefined)).enabled, false);
    assert.equal(parseCreatorUpdateVideoConfig({ creator_update_video_enabled: true }).enabled, false);
    assert.equal(parseCreatorUpdateVideoConfig(null).enabled, false);
  });

  it('uses server limits and safe defaults', () => {
    assert.deepEqual(
      parseCreatorUpdateVideoConfig(
        remoteConfig(true, { max_source_duration_seconds: 300, max_duration_seconds: 90, max_upload_bytes: 209715200 }),
      ),
      { enabled: true, ...LIMITS },
    );
    assert.deepEqual(parseCreatorUpdateVideoConfig(remoteConfig(true)), { enabled: true, ...LIMITS });
    assert.deepEqual(
      parseCreatorUpdateVideoConfig(remoteConfig(true, '{"max_duration_seconds": 60}')),
      { enabled: true, ...LIMITS, maxDurationSeconds: 60 },
    );
    assert.deepEqual(
      parseCreatorUpdateVideoConfig(
        remoteConfig(true, { max_source_duration_seconds: 'x', max_duration_seconds: 9999, max_upload_bytes: 5 * 1024 ** 3 }),
      ),
      { enabled: true, ...LIMITS },
    );
    const capped = parseCreatorUpdateVideoConfig(
      remoteConfig(true, { max_source_duration_seconds: 60, max_duration_seconds: 120 }),
    );
    assert.equal(capped.maxDurationSeconds, 60);
  });

  it('reads the gate from the bootstrap without extra requests and only with Creator Updates access', () => {
    const studio_access = {
      enabled: true,
      capabilities: { guided_sessions: true },
      creator_updates: { enabled: true, can_create: true, can_review: false, can_publish: false, can_upload_video: true },
    };
    const enabled = parseStudioAccess({ studio_access, remote_config: remoteConfig(true) });
    assert.equal(creatorUpdateVideoConfigFrom(enabled).enabled, true);
    for (const denied of [false, undefined, 'true', 1]) {
      const deniedAccess = parseStudioAccess({ studio_access: { ...studio_access, creator_updates: { ...studio_access.creator_updates, can_upload_video: denied } }, remote_config: remoteConfig(true) });
      assert.equal(deniedAccess.creatorUpdates.canUploadVideo, false);
      assert.equal(creatorUpdateVideoConfigFrom(deniedAccess).enabled, false);
    }
    assert.equal(enabled.creatorUpdates.canUploadVideo, true);
    const gateOff = parseStudioAccess({ studio_access, remote_config: remoteConfig(false) });
    assert.equal(creatorUpdateVideoConfigFrom(gateOff).enabled, false);
    const legacy = parseStudioAccess({ studio_access });
    assert.equal(creatorUpdateVideoConfigFrom(legacy).enabled, false);
    const noUpdates = parseStudioAccess({
      studio_access: { ...studio_access, creator_updates: { enabled: false } },
      remote_config: remoteConfig(true),
    });
    assert.equal(creatorUpdateVideoConfigFrom(noUpdates).enabled, false);
  });
});

describe('creator update video local validation', () => {
  it('accepts MP4 and MOV, including phone pickers with generic MIME types', () => {
    const ok = (name: string, type: string) =>
      validateCreatorUpdateVideoFile({ name, type, size: 10 * MiB }, LIMITS);
    assert.equal(ok('clip.mp4', 'video/mp4'), null);
    assert.equal(ok('IMG_0001.MOV', 'video/quicktime'), null);
    assert.equal(ok('clip.mov', ''), null);
    assert.equal(ok('clip.mp4', 'application/octet-stream'), null);
    assert.equal(ok('clip.m4v', 'video/x-m4v'), null);
    assert.equal(ok('clip.webm', 'video/webm'), 'type');
    assert.equal(ok('photo.jpg', 'image/jpeg'), 'type');
    assert.equal(ok('clip.mp4', 'image/png'), 'type');
  });

  it('rejects empty and oversized files', () => {
    assert.equal(validateCreatorUpdateVideoFile({ name: 'a.mp4', type: 'video/mp4', size: 0 }, LIMITS), 'empty');
    assert.equal(
      validateCreatorUpdateVideoFile({ name: 'a.mp4', type: 'video/mp4', size: 200 * MiB }, LIMITS),
      null,
    );
    assert.equal(
      validateCreatorUpdateVideoFile({ name: 'a.mp4', type: 'video/mp4', size: 200 * MiB + 1 }, LIMITS),
      'tooLarge',
    );
  });

  it('uploads with the content types the server accepts', () => {
    assert.equal(creatorUpdateVideoUploadContentType({ name: 'a.mov', type: '' }), 'video/quicktime');
    assert.equal(creatorUpdateVideoUploadContentType({ name: 'a.m4v', type: 'video/x-m4v' }), 'video/mp4');
    assert.equal(creatorUpdateVideoUploadContentType({ name: 'a.mp4', type: '' }), 'video/mp4');
    assert.deepEqual(
      buildCreatorUpdateVideoUploadIntentRequest({ name: 'IMG.MOV', type: 'video/quicktime', size: 1234 }),
      { content_type: 'video/quicktime', size_bytes: 1234 },
    );
  });

  it('checks the 5-minute source boundary and allows unknown durations', () => {
    assert.equal(validateCreatorUpdateVideoSource({ durationMs: 30_000 }, LIMITS), null);
    assert.equal(validateCreatorUpdateVideoSource({ durationMs: 300_000 }, LIMITS), null);
    assert.equal(validateCreatorUpdateVideoSource({ durationMs: 300_400 }, LIMITS), null);
    assert.equal(validateCreatorUpdateVideoSource({ durationMs: 301_000 }, LIMITS), 'sourceTooLong');
    assert.equal(validateCreatorUpdateVideoSource({ durationMs: 400 }, LIMITS), 'sourceTooShort');
    assert.equal(validateCreatorUpdateVideoSource({ durationMs: null }, LIMITS), null);
  });

  it('requires trimming only above the published limit', () => {
    assert.equal(creatorUpdateVideoNeedsTrim(30_000, 90_000), false);
    assert.equal(creatorUpdateVideoNeedsTrim(90_000, 90_000), false);
    assert.equal(creatorUpdateVideoNeedsTrim(90_050, 90_000), false);
    assert.equal(creatorUpdateVideoNeedsTrim(91_000, 90_000), true);
    assert.equal(creatorUpdateVideoNeedsTrim(null, 90_000), false);
  });
});

describe('creator update video trim selection', () => {
  it('defaults to the whole video when it fits and the first allowed segment otherwise', () => {
    assert.deepEqual(defaultCreatorUpdateVideoSelection({ durationMs: 30_000, maxDurationMs: 90_000 }), {
      startMs: 0,
      endMs: 30_000,
    });
    assert.deepEqual(defaultCreatorUpdateVideoSelection({ durationMs: 90_000, maxDurationMs: 90_000 }), {
      startMs: 0,
      endMs: 90_000,
    });
    assert.deepEqual(defaultCreatorUpdateVideoSelection(BOUNDS_90), { startMs: 0, endMs: 90_000 });
  });

  it('never selects more than the maximum or less than the minimum segment', () => {
    const base = { startMs: 0, endMs: 90_000 };
    assert.deepEqual(setCreatorUpdateVideoSelectionEnd(base, 200_000, BOUNDS_90), { startMs: 0, endMs: 90_000 });
    assert.deepEqual(setCreatorUpdateVideoSelectionEnd(base, 100, BOUNDS_90), { startMs: 0, endMs: 1000 });
    const later = { startMs: 100_000, endMs: 150_000 };
    assert.deepEqual(setCreatorUpdateVideoSelectionStart(later, 0, BOUNDS_90), { startMs: 60_000, endMs: 150_000 });
    assert.deepEqual(setCreatorUpdateVideoSelectionStart(later, 149_900, BOUNDS_90), {
      startMs: 149_000,
      endMs: 150_000,
    });
  });

  it('moves a fixed-length window inside the source', () => {
    const selection = { startMs: 0, endMs: 90_000 };
    assert.deepEqual(moveCreatorUpdateVideoSelection(selection, 100_000, BOUNDS_90), {
      startMs: 100_000,
      endMs: 190_000,
    });
    assert.deepEqual(moveCreatorUpdateVideoSelection(selection, 500_000, BOUNDS_90), {
      startMs: 150_000,
      endMs: 240_000,
    });
    assert.deepEqual(moveCreatorUpdateVideoSelection(selection, -5, BOUNDS_90), { startMs: 0, endMs: 90_000 });
  });

  it('normalizes restored selections against the source', () => {
    assert.deepEqual(normalizeCreatorUpdateVideoSelection({ startMs: 10_000, endMs: 500_000 }, BOUNDS_90), {
      startMs: 10_000,
      endMs: 100_000,
    });
  });
});

describe('creator update video cover frame', () => {
  it('starts one second into the segment, or mid-way for very short segments', () => {
    assert.equal(initialCreatorUpdateVideoCoverFrame({ startMs: 20_000, endMs: 60_000 }), 21_000);
    assert.equal(initialCreatorUpdateVideoCoverFrame({ startMs: 0, endMs: 1200 }), 600);
  });

  it('keeps the cover inside the segment with the server rule start <= cover < end', () => {
    const selection = { startMs: 10_000, endMs: 20_000 };
    assert.equal(clampCreatorUpdateVideoCoverFrame(5_000, selection), 10_000);
    assert.equal(clampCreatorUpdateVideoCoverFrame(25_000, selection), 19_999);
    assert.deepEqual(reconcileCreatorUpdateVideoCover({ mode: 'frame', frameMs: 15_000 }, selection), {
      cover: { mode: 'frame', frameMs: 15_000 },
      reset: false,
    });
    assert.deepEqual(reconcileCreatorUpdateVideoCover({ mode: 'frame', frameMs: 20_000 }, selection), {
      cover: AUTO_CREATOR_UPDATE_VIDEO_COVER,
      reset: true,
    });
    assert.deepEqual(reconcileCreatorUpdateVideoCover(AUTO_CREATOR_UPDATE_VIDEO_COVER, selection), {
      cover: AUTO_CREATOR_UPDATE_VIDEO_COVER,
      reset: false,
    });
  });
});

describe('creator update video formatting', () => {
  it('formats times and limit copy for both locales', () => {
    assert.equal(formatCreatorUpdateVideoTime(0), '0:00');
    assert.equal(formatCreatorUpdateVideoTime(90_000), '1:30');
    assert.equal(formatCreatorUpdateVideoTime(65_432, { tenths: true }), '1:05.4');
    assert.equal(formatCreatorUpdateVideoLimitDuration(90, 'he'), 'דקה וחצי');
    assert.equal(formatCreatorUpdateVideoLimitDuration(300, 'he'), '5 דקות');
    assert.equal(formatCreatorUpdateVideoLimitDuration(60, 'he'), 'דקה');
    assert.equal(formatCreatorUpdateVideoLimitDuration(90, 'en'), 'a minute and a half');
    assert.equal(formatCreatorUpdateVideoLimitDuration(45, 'en'), '45 seconds');
    assert.equal(formatCreatorUpdateVideoLimitSize(209715200), '200MB');
  });
});

describe('creator update video server contract', () => {
  it('parses a server upload intent and rejects incomplete ones', () => {
    const valid = {
      upload_id: 'a'.repeat(32),
      upload_url: 'https://storage.googleapis.com/upload/storage/v1/b/b/o?uploadType=resumable&upload_id=s',
      upload_method: 'PUT',
      content_type: 'video/quicktime',
      size_bytes: 50_000_000,
      max_upload_bytes: 209715200,
      expires_at: '2026-12-27T12:00:00+00:00',
      max_source_duration_seconds: 300,
      max_duration_seconds: 90,
    };
    assert.deepEqual(parseCreatorUpdateVideoUploadIntent(valid), {
      uploadId: 'a'.repeat(32),
      uploadUrl: valid.upload_url,
      contentType: 'video/quicktime',
      sizeBytes: 50_000_000,
      maxUploadBytes: 209715200,
      expiresAt: '2026-12-27T12:00:00+00:00',
    });
    assert.equal(parseCreatorUpdateVideoUploadIntent({ upload_id: 'x' }), null);
    assert.equal(parseCreatorUpdateVideoUploadIntent({ ...valid, upload_url: 'http://insecure' }), null);
    assert.equal(parseCreatorUpdateVideoUploadIntent({ ...valid, upload_method: 'POST' }), null);
    assert.equal(parseCreatorUpdateVideoUploadIntent({ ...valid, size_bytes: 0 }), null);
    assert.equal(parseCreatorUpdateVideoUploadIntent({ ...valid, content_type: 'video/webm' }), null);
    // Legacy Firebase-path intents are not accepted.
    assert.equal(
      parseCreatorUpdateVideoUploadIntent({ upload_id: 'x', storage_path: 'creator-update-uploads/u/x.mov' }),
      null,
    );
  });

  it('builds attach payloads in absolute source milliseconds', () => {
    const trimmed = buildCreatorUpdateVideoAttachPayload({
      uploadId: 'u1',
      selection: { startMs: 60_000, endMs: 150_000 },
      sourceDurationMs: 240_000,
      cover: { mode: 'frame', frameMs: 80_000 },
      expectedUpdatedAt: 't1',
    });
    assert.deepEqual(trimmed, {
      upload_id: 'u1',
      trim_start_ms: 60_000,
      trim_end_ms: 150_000,
      cover_frame_ms: 80_000,
      expected_updated_at: 't1',
    });
    const whole = buildCreatorUpdateVideoAttachPayload({
      uploadId: 'u2',
      selection: { startMs: 0, endMs: 30_000 },
      sourceDurationMs: 30_000,
      cover: AUTO_CREATOR_UPDATE_VIDEO_COVER,
      expectedUpdatedAt: 't2',
    });
    assert.deepEqual(whole, {
      upload_id: 'u2',
      trim_start_ms: null,
      trim_end_ms: null,
      cover_frame_ms: null,
      expected_updated_at: 't2',
    });
    const unknownDuration = buildCreatorUpdateVideoAttachPayload({
      uploadId: 'u3',
      selection: null,
      sourceDurationMs: null,
      cover: { mode: 'frame', frameMs: 1000 },
      expectedUpdatedAt: 't3',
    });
    assert.equal(unknownDuration.trim_end_ms, null);
    assert.equal(unknownDuration.cover_frame_ms, null);
    const coverAtEnd = buildCreatorUpdateVideoAttachPayload({
      uploadId: 'u4',
      selection: { startMs: 0, endMs: 90_000 },
      sourceDurationMs: 200_000,
      cover: { mode: 'frame', frameMs: 90_000 },
      expectedUpdatedAt: 't4',
    });
    assert.equal(coverAtEnd.cover_frame_ms, 89_999);
  });

  it('uses the backend paths', () => {
    assert.equal(creatorUpdateVideoUploadIntentPath(7), '/api/studio/creator-updates/7/video/upload-intent/');
    assert.equal(
      creatorUpdateVideoUploadCancelPath(7, 'a'.repeat(32)),
      `/api/studio/creator-updates/7/video/upload-intent/${'a'.repeat(32)}/cancel/`,
    );
    assert.equal(creatorUpdateVideoPath(7), '/api/studio/creator-updates/7/video/');
    assert.equal(creatorUpdateVideoRetryPath(7), '/api/studio/creator-updates/7/video/retry/');
  });

  it('parses working and approved video shapes', () => {
    const processing = parseCreatorUpdateVideo({
      status: 'pending',
      error: null,
      retryable: false,
      source_duration_ms: 240_000,
      trim_start_ms: 60_000,
      trim_end_ms: 150_000,
      cover_frame_ms: null,
      preview: null,
    });
    assert.equal(processing?.status, 'processing');
    assert.equal(processing?.playbackUrl, null);
    assert.equal(processing?.trimStartMs, 60_000);

    const ready = parseCreatorUpdateVideo({
      status: 'ready',
      width: 1080,
      height: 1920,
      duration_ms: 90_000,
      preview: {
        url: 'https://storage.example/v.mp4?sig',
        poster_url: 'https://storage.example/p.jpg?sig',
        thumbnail_url: 'https://storage.example/t.jpg?sig',
        expires_at: '2026-12-27T12:15:00+00:00',
      },
    });
    assert.equal(ready?.status, 'ready');
    assert.equal(ready?.playbackUrl, 'https://storage.example/v.mp4?sig');
    assert.equal(ready?.thumbnailUrl, 'https://storage.example/t.jpg?sig');
    assert.equal(ready?.height, 1920);

    const failed = parseCreatorUpdateVideo({ status: 'failed', error: 'encode_failed', retryable: true });
    assert.equal(failed?.status, 'failed');
    assert.equal(failed?.errorCode, 'encode_failed');
    assert.equal(failed?.retryable, true);

    const approved = parseCreatorUpdateVideo({
      url: 'https://cdn.example/v.mp4',
      poster_url: 'https://cdn.example/p.jpg',
      thumbnail_url: 'https://cdn.example/t.jpg',
      width: 1920,
      height: 1080,
      duration_ms: 30_000,
    });
    assert.equal(approved?.status, 'ready');
    assert.equal(approved?.playbackUrl, 'https://cdn.example/v.mp4');
    assert.equal(parseCreatorUpdateVideo(null), null);
  });

  it('parses the lightweight status response', () => {
    assert.deepEqual(
      parseCreatorUpdateVideoStatusSnapshot({
        id: 7,
        updated_at: '2026-12-27T10:00:00+00:00',
        media_type: 'video',
        video: { status: 'processing' },
        encoding_profile: 'creator_update_video_v1',
      })?.video?.status,
      'processing',
    );
  });

  it('maps server failure reasons to messages', () => {
    assert.equal(creatorUpdateVideoFailureMessageKey('creator_update_video_pilot_forbidden'), 'videoServerForbidden');
    assert.equal(creatorUpdateVideoFailureMessageKey('creator_update_video_publication_restricted'), 'videoServerPublicationRestricted');
    assert.equal(creatorUpdateVideoFailureMessageKey('creator_update_video_disabled'), 'videoServerDisabled');
    assert.equal(creatorUpdateVideoFailureMessageKey('source_too_long'), 'videoServerSourceTooLong');
    assert.equal(creatorUpdateVideoFailureMessageKey('upload_expired'), 'videoServerUploadGone');
    assert.equal(creatorUpdateVideoFailureMessageKey('invalid_cover_frame'), 'videoServerSelection');
    assert.equal(creatorUpdateVideoFailureMessageKey('storage_unauthorized'), 'videoStorageDenied');
    assert.equal(creatorUpdateVideoFailureMessageKey('something_new'), null);
    assert.equal(creatorUpdateVideoFailureMessageKey(null), null);
  });

  it('maps the signed-upload backend errors and drops the Firebase identity error', () => {
    assert.equal(creatorUpdateVideoFailureMessageKey('upload_size_mismatch'), 'videoServerUploadMismatch');
    assert.equal(creatorUpdateVideoFailureMessageKey('upload_origin_not_allowed'), 'videoServerOriginNotAllowed');
    assert.equal(creatorUpdateVideoFailureMessageKey('upload_unavailable'), 'videoServerUploadUnavailable');
    assert.equal(creatorUpdateVideoFailureMessageKey('video_source_expired'), 'videoServerSourceExpired');
    assert.equal(creatorUpdateVideoFailureMessageKey('video_retry_unavailable'), 'videoServerRetryUnavailable');
    assert.equal(creatorUpdateVideoFailureMessageKey('upload_identity_unavailable'), null);
  });

  it('classifies failed session uploads', () => {
    assert.equal(creatorUpdateVideoTransferFailureReason(null), 'storage_network');
    assert.equal(creatorUpdateVideoTransferFailureReason(0), 'storage_network');
    assert.equal(creatorUpdateVideoTransferFailureReason(403), 'storage_unauthorized');
    assert.equal(creatorUpdateVideoTransferFailureReason(404), 'storage_session_expired');
    assert.equal(creatorUpdateVideoTransferFailureReason(410), 'storage_session_expired');
    assert.equal(creatorUpdateVideoTransferFailureReason(400), 'storage_rejected');
    assert.equal(creatorUpdateVideoTransferFailureReason(503), 'storage_failed');
    assert.equal(creatorUpdateVideoFailureMessageKey('storage_network'), 'videoStorageNetwork');
    assert.equal(creatorUpdateVideoFailureMessageKey('storage_session_expired'), 'videoServerUploadGone');
    assert.equal(creatorUpdateVideoFailureMessageKey('storage_failed'), null);
  });

  it('classifies GCS session cancellation responses, including 499', () => {
    assert.equal(classifyCreatorUpdateVideoSessionCancel(499), 'cancelled');
    assert.equal(classifyCreatorUpdateVideoSessionCancel(404), 'gone');
    assert.equal(classifyCreatorUpdateVideoSessionCancel(410), 'gone');
    assert.equal(classifyCreatorUpdateVideoSessionCancel(200), 'completed');
    assert.equal(classifyCreatorUpdateVideoSessionCancel(201), 'completed');
    assert.equal(classifyCreatorUpdateVideoSessionCancel(null), 'unknown');
  });

  it('has Hebrew and English copy for every failure message', () => {
    const reasons = [
      'unsupported_video', 'upload_too_large', 'source_too_long', 'trim_required', 'upload_not_found',
      'upload_size_mismatch', 'too_many_pending_uploads', 'creator_update_video_disabled',
      'video_probe_unavailable', 'upload_unavailable', 'upload_origin_not_allowed', 'video_source_expired',
      'video_retry_unavailable', 'not_editable', 'concurrency_conflict', 'storage_unauthorized',
      'storage_session_expired', 'storage_rejected', 'storage_network',
    ];
    for (const locale of ['he', 'en']) {
      const updates = JSON.parse(
        readFileSync(join(process.cwd(), `messages/studio.${locale}.json`), 'utf8'),
      ).updates as Record<string, string>;
      for (const reason of reasons) {
        const key = creatorUpdateVideoFailureMessageKey(reason);
        assert.ok(key, reason);
        assert.ok(typeof updates[key] === 'string' && updates[key].length > 0, `${locale}.${key}`);
      }
      assert.equal(updates.videoServerIdentity, undefined);
    }
  });
});

const RECORD = {
  id: 9,
  kind: 'community_message',
  status: 'draft',
  publisher_id: 3,
  created_by_id: 3,
  world_signal_id: null,
  title: 'Practice clip',
  body: 'Watch this.',
  image_url: null,
  media_type: 'video',
  video: {
    status: 'ready',
    trim_start_ms: 0,
    trim_end_ms: 30_000,
    preview: {
      url: 'https://storage.example/v.mp4?sig',
      poster_url: 'https://storage.example/p.jpg?sig',
      thumbnail_url: 'https://storage.example/t.jpg?sig',
    },
  },
  external_url: null,
  expires_at: null,
  promotion_ends_at: null,
  approved: null,
  published_at: null,
  promotion_starts_at: null,
  promotion_ended_at: null,
  withdrawn_at: null,
  review_feedback: null,
  created_at: '2026-12-25T10:00:00+00:00',
  updated_at: '2026-12-25T10:00:00+00:00',
  publicly_available: false,
  promotion_eligible: false,
  permitted_actions: {
    edit: true,
    submit: true,
    delete: true,
    withdraw: false,
    end_promotion: false,
    upload_image: true,
    upload_video: true,
    remove_video: true,
    retry_video: false,
  },
};

function parsed(patch: Record<string, unknown> = {}): CreatorUpdateRecord {
  const record = parseCreatorUpdateRecord({ ...RECORD, ...patch });
  assert.ok(record);
  return record;
}

describe('creator update records with video', () => {
  it('parses working video, video actions and list thumbnails', () => {
    const record = parsed();
    assert.equal(record.video?.status, 'ready');
    assert.equal(record.permittedActions.upload_video, true);
    assert.equal(record.permittedActions.remove_video, true);
    assert.equal(record.permittedActions.retry_video, false);
    assert.equal(creatorUpdateListImage(record), 'https://storage.example/t.jpg?sig');
    assert.equal(creatorUpdateListHasVideo(record), true);
  });

  it('treats a missing video as image-only for legacy backends', () => {
    const legacy = parseCreatorUpdateRecord({ ...RECORD, video: undefined, media_type: undefined, image_url: 'https://cdn.example/i.jpg' });
    assert.ok(legacy);
    assert.equal(legacy.video, null);
    assert.equal(legacy.permittedActions.upload_video, true);
    const noActions = parseCreatorUpdateRecord({
      ...RECORD,
      video: undefined,
      permitted_actions: { edit: true, upload_image: true },
    });
    assert.equal(noActions?.permittedActions.upload_video, false);
  });

  it('does not treat the approved poster as an image', () => {
    const record = parsed({
      status: 'published',
      published_at: '2026-12-20T10:00:00+00:00',
      publicly_available: true,
      approved: {
        title: 'Practice clip',
        body: 'Watch this.',
        image_url: 'https://cdn.example/p.jpg',
        media_type: 'video',
        video: {
          url: 'https://cdn.example/v.mp4',
          poster_url: 'https://cdn.example/p.jpg',
          thumbnail_url: 'https://cdn.example/t.jpg',
        },
        external_url: null,
        expires_at: null,
        promotion_ends_at: null,
      },
    });
    assert.equal(record.approved?.imageUrl, null);
    assert.equal(record.approved?.video?.playbackUrl, 'https://cdn.example/v.mp4');
    assert.equal(creatorUpdateListImage(record), 'https://cdn.example/t.jpg');
    assert.equal(creatorUpdateListHasVideo(record), true);
  });

  it('highlights changed media between the approved and proposed versions', () => {
    const approvedVideo = {
      url: 'https://cdn.example/v.mp4',
      poster_url: 'https://cdn.example/p.jpg',
      thumbnail_url: 'https://cdn.example/t.jpg',
    };
    const base = {
      title: 'Practice clip',
      body: 'Watch this.',
      imageUrl: null,
      externalUrl: null,
      expiresAt: null,
      promotionEndsAt: null,
    };
    const live = { status: 'pending_review' as const, publishedAt: '2026-12-20T10:00:00+00:00' };
    const same = parseCreatorUpdateVideo({ status: 'ready', preview: approvedVideo });
    const approved = { ...base, video: parseCreatorUpdateVideo(approvedVideo) };
    const changed = (video: ReturnType<typeof parseCreatorUpdateVideo>) =>
      creatorUpdateReviewChangedFields({ ...base, ...live, video, approved });
    assert.equal(changed(same)?.video, false);
    assert.equal(changed(same)?.image, false);
    assert.equal(changed(parseCreatorUpdateVideo({ status: 'processing' }))?.video, true);
    assert.equal(changed(null)?.video, true);
    assert.equal(creatorUpdateVideosEqual(null, undefined), true);
  });
});

describe('creator update video processing checks', () => {
  it('backs off and stops after the last delay', () => {
    assert.equal(creatorUpdateVideoStatusDelay(0), 4000);
    assert.equal(creatorUpdateVideoStatusDelay(CREATOR_UPDATE_VIDEO_STATUS_DELAYS_MS.length - 1), 60_000);
    assert.equal(creatorUpdateVideoStatusDelay(CREATOR_UPDATE_VIDEO_STATUS_DELAYS_MS.length), null);
    assert.equal(creatorUpdateVideoStatusDelay(-1), null);
  });

  it('checks only while processing, visible and mounted', () => {
    assert.equal(shouldCheckCreatorUpdateVideoStatus({ videoStatus: 'processing', visible: true, mounted: true }), true);
    assert.equal(shouldCheckCreatorUpdateVideoStatus({ videoStatus: 'ready', visible: true, mounted: true }), false);
    assert.equal(shouldCheckCreatorUpdateVideoStatus({ videoStatus: 'failed', visible: true, mounted: true }), false);
    assert.equal(shouldCheckCreatorUpdateVideoStatus({ videoStatus: 'processing', visible: false, mounted: true }), false);
    assert.equal(shouldCheckCreatorUpdateVideoStatus({ videoStatus: 'processing', visible: true, mounted: false }), false);
  });

  it('applies status refreshes without overwriting someone else’s edits', () => {
    const current = parsed({ video: { status: 'processing' } });
    const ready = parsed({ updated_at: '2026-12-25T10:00:00+00:00' });
    assert.ok(mergeCreatorUpdateMediaRefresh(current, ready) === ready);
    const editedElsewhere = parsed({ title: 'Edited elsewhere', updated_at: '2026-12-26T10:00:00+00:00' });
    const merged = mergeCreatorUpdateMediaRefresh(current, editedElsewhere);
    assert.equal(merged.title, current.title);
    assert.equal(merged.updatedAt, current.updatedAt);
    assert.equal(merged.video?.status, 'ready');
  });
});

describe('creator update pending video attach recovery', () => {
  const saved = {
    updateId: 9,
    uploadId: 'u1',
    selection: { startMs: 0, endMs: 90_000 },
    cover: { mode: 'frame', frameMs: 1000 },
    fileName: 'IMG_1.MOV',
    savedAt: 1_000,
  };

  it('restores a recent pending attach for the same update', () => {
    assert.deepEqual(parseCreatorUpdatePendingVideoAttach(JSON.stringify(saved), 9, 2_000), saved);
  });

  it('ignores other updates, stale entries and malformed data', () => {
    assert.equal(parseCreatorUpdatePendingVideoAttach(JSON.stringify(saved), 10, 2_000), null);
    assert.equal(
      parseCreatorUpdatePendingVideoAttach(JSON.stringify(saved), 9, 1_000 + CREATOR_UPDATE_PENDING_ATTACH_TTL_MS + 1),
      null,
    );
    assert.equal(parseCreatorUpdatePendingVideoAttach('{oops', 9, 2_000), null);
    assert.equal(parseCreatorUpdatePendingVideoAttach(null, 9, 2_000), null);
    const badCover = parseCreatorUpdatePendingVideoAttach(
      JSON.stringify({ ...saved, cover: { mode: 'frame' }, selection: { startMs: 5, endMs: 1 } }),
      9,
      2_000,
    );
    assert.deepEqual(badCover?.cover, AUTO_CREATOR_UPDATE_VIDEO_COVER);
    assert.equal(badCover?.selection, null);
  });
});

describe('signed preview refresh', () => {
  it('parses expiry and schedules only valid signed previews', async () => {
    const { previewRefreshDelay } = await import('@/hooks/useCreatorUpdatePreviewRefresh');
    const video = parseCreatorUpdateVideo({ status: 'ready', preview: { url: 'https://example.com/video', expires_at: '2026-12-27T12:15:00Z' } });
    assert.equal(video?.previewExpiresAt, '2026-12-27T12:15:00Z');
    assert.equal(previewRefreshDelay(video?.previewExpiresAt, Date.parse('2026-12-27T12:00:00Z')), 14 * 60_000);
    assert.equal(previewRefreshDelay(video?.previewExpiresAt, Date.parse('2026-12-27T12:16:00Z')), 0);
    assert.equal(previewRefreshDelay(null), null);
    assert.equal(previewRefreshDelay('invalid'), null);
  });

  it('merges URLs only for the same version and media, preserving local data', async () => {
    const { mergeRefreshedPreview } = await import('@/hooks/useCreatorUpdatePreviewRefresh');
    const video = parseCreatorUpdateVideo({ status: 'ready', trim_start_ms: 2000, cover_frame_ms: 3000, preview: { url: 'https://example.com/old' } })!;
    const original = { id: 7, updatedAt: 'v1', video, title: 'unsaved' };
    const fresh = { ...original, title: 'server', video: { ...video, playbackUrl: 'https://example.com/new', previewExpiresAt: '2030-01-01T00:00:00Z' } };
    const merged = mergeRefreshedPreview(original, original, fresh);
    assert.equal(merged?.title, 'unsaved');
    assert.equal(merged?.video?.playbackUrl, 'https://example.com/new');
    assert.equal(merged?.video?.trimStartMs, 2000);
    assert.equal(merged?.video?.coverFrameMs, 3000);
    assert.equal(mergeRefreshedPreview(original, original, { ...fresh, updatedAt: 'v2' }), null);
    assert.equal(mergeRefreshedPreview({ ...original, video: { ...video } }, original, fresh), null);
    assert.equal(mergeRefreshedPreview({ ...original, id: 8 }, original, fresh), null);
    assert.equal(mergeRefreshedPreview(original, original, { ...fresh, video: { ...video, status: 'failed' } }), null);
  });
});


describe('effective video authorization', () => {
  it('keeps per-update upload and retry actions independent from image and text editing', () => {
    const denied = parseCreatorUpdateRecord({ ...RECORD, permitted_actions: { edit: true, submit: true, upload_image: true, upload_video: false, retry_video: false } });
    assert.equal(denied?.permittedActions.edit, true);
    assert.equal(denied?.permittedActions.submit, true);
    assert.equal(denied?.permittedActions.upload_image, true);
    assert.equal(denied?.permittedActions.upload_video, false);
    assert.equal(denied?.permittedActions.retry_video, false);
  });
});

  it('has localized permission messages', () => {
    for (const locale of ['en', 'he']) {
      const messages = JSON.parse(readFileSync(join(process.cwd(), `messages/studio.${locale}.json`), 'utf8'));
      for (const key of ['videoServerDisabled', 'videoServerForbidden', 'videoServerPublicationRestricted']) {
        assert.ok(messages.updates[key]);
      }
    }
  });
