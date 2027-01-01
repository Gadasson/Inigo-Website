import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { attachGuidedMediaUploadIntent, createGuidedMediaUploadIntent } from '@/lib/api/studioGuidedSessions';
import { uploadGuidedSessionMedia, retryAttachGuidedSessionMedia } from '@/lib/studio/guidedSessionMediaUpload';
import { uploadLiveMediaReplacement } from '@/lib/studio/liveMediaReplacementUpload';
import { parseStudioAccess } from '@/lib/api/studioBootstrap';
import { normalizeGuidedMediaContentType } from '@/lib/studio/guidedSessionMedia';

const session = {
  id: 42,
  session_id: 'session-42',
  status: 'available',
  is_available: false,
  published_at: '2026-12-10T00:00:00Z',
  ownership: { kind: 'instructor', locked: true },
  created_on_behalf: true,
  instructor: 'נטלי כהן',
} as never;
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status,
  headers: { 'Content-Type': 'application/json' },
});

describe('guided media direct upload contract', () => {
  it('normalizes MIME from the server extension mapping and rejects conflicts or unsupported types', () => {
    assert.deepEqual(normalizeGuidedMediaContentType('audio', 'mp3', ''), { contentType: 'audio/mpeg', error: null });
    assert.deepEqual(normalizeGuidedMediaContentType('audio', 'm4a', 'application/octet-stream'), { contentType: 'audio/mp4', error: null });
    assert.deepEqual(normalizeGuidedMediaContentType('video', 'mp4', 'video/x-m4v'), { contentType: 'video/x-m4v', error: null });
    assert.deepEqual(normalizeGuidedMediaContentType('thumbnail', 'jpeg', 'image/jpeg'), { contentType: 'image/jpeg', error: null });
    assert.deepEqual(normalizeGuidedMediaContentType('video', 'mp4', 'image/png'), { contentType: null, error: 'mime_mismatch' });
    assert.deepEqual(normalizeGuidedMediaContentType('audio', 'flac', ''), { contentType: null, error: 'unsupported_extension' });
  });

  it('sends an authenticated intent request with the documented fields', async () => {
    const originalFetch = globalThis.fetch;
    let observed: { url: string; init?: RequestInit } | null = null;
    globalThis.fetch = (async (input, init) => {
      observed = { url: String(input), init };
      return json({ upload_id: 'u-1', revision_generation: null, storage_path: 'guided-sessions/audio/a.mp3', upload_url: 'https://gcs.invalid/bearer', upload_method: 'PUT', content_type: 'audio/mpeg', size_bytes: 4, expires_at: '2030-01-01T00:00:00Z' }, 201);
    }) as typeof fetch;
    try {
      const intent = await createGuidedMediaUploadIntent(42, { media_role: 'audio', extension: 'mp3', content_type: 'audio/mpeg', size_bytes: 4 }, 'api-token');
      assert.equal(intent.uploadId, 'u-1');
      assert.match(observed!.url, /\/api\/studio\/guided-sessions\/42\/media-upload-intents\/$/);
      assert.equal((observed!.init?.headers as Record<string, string>).Authorization, 'Bearer api-token');
      assert.deepEqual(JSON.parse(String(observed!.init?.body)), { media_role: 'audio', extension: 'mp3', content_type: 'audio/mpeg', size_bytes: 4 });
    } finally { globalThis.fetch = originalFetch; }
  });

  it('retries attach by upload_id without invoking a second upload', async () => {
    const originalFetch = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = (async (input) => {
      calls.push(String(input));
      return json({ id: 42, session_id: 'session-42' });
    }) as typeof fetch;
    try {
      await retryAttachGuidedSessionMedia({
        pendingAttach: { sessionId: 42, mediaRole: 'thumbnail', storageUrl: '', storagePath: 'guided-sessions/thumbnails/a.png', fileMetadata: {}, uploadId: 'u-2' },
        getIdToken: async () => 'api-token',
      });
      assert.equal(calls.length, 1);
      assert.match(calls[0]!, /media-upload-intents\/u-2\/attach\/$/);
    } finally { globalThis.fetch = originalFetch; }
  });

  it('uploads with the enabled gate and attaches the server upload_id', async () => {
    const originalFetch = globalThis.fetch;
    const originalXhr = globalThis.XMLHttpRequest;
    const calls: string[] = [];
    let intentContentType: unknown;
    class SuccessfulXhr {
      static last: SuccessfulXhr;
      withCredentials = true;
      upload = { onprogress: null as null | ((event: { lengthComputable: boolean; total: number; loaded: number }) => void) };
      onload: null | (() => void) = null;
      onerror: null | (() => void) = null;
      onabort: null | (() => void) = null;
      headers: Record<string, string> = {};
      open(_method: string, url: string) { calls.push(`GCS:${url}`); }
      setRequestHeader(name: string, value: string) { this.headers[name] = value; }
      send() { this.onload?.(); }
      abort() { this.onabort?.(); }
      constructor() { SuccessfulXhr.last = this; }
      status = 200;
    }
    globalThis.XMLHttpRequest = SuccessfulXhr as unknown as typeof XMLHttpRequest;
    globalThis.fetch = (async (input, init) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('/media-upload-intents/')) {
        intentContentType = (JSON.parse(String(init?.body)) as Record<string, unknown>).content_type;
        return json({ upload_id: 'u-success', revision_generation: null, storage_path: 'guided-sessions/thumbnails/cover.png', upload_url: 'https://gcs.invalid/session', upload_method: 'PUT', content_type: 'image/png', size_bytes: 3, expires_at: '2030-01-01T00:00:00Z' }, 201);
      }
      return json({ id: 42, session_id: 'session-42' });
    }) as typeof fetch;
    try {
      const result = await uploadGuidedSessionMedia({ session, role: 'thumbnail', file: new File(['img'], 'cover.png', { type: '' }), getIdToken: async () => 'api-token', directUploadEnabled: true });
      assert.equal(result.session.id, 42);
      assert.equal(calls.length, 3);
      assert.match(calls[1]!, /^GCS:https:\/\/gcs\.invalid\/session$/);
      assert.match(calls[2]!, /media-upload-intents\/u-success\/attach\/$/);
      assert.deepEqual(SuccessfulXhr.last.headers, { 'Content-Type': 'image/png' });
      assert.equal(intentContentType, SuccessfulXhr.last.headers['Content-Type']);
      assert.equal(SuccessfulXhr.last.withCredentials, false);
    } finally {
      globalThis.fetch = originalFetch;
      globalThis.XMLHttpRequest = originalXhr;
    }
  });

  it('passes revision_generation for replacement intents and surfaces expiry', async () => {
    const originalFetch = globalThis.fetch;
    const requestBodies: Record<string, unknown>[] = [];
    globalThis.fetch = (async (_input, init) => {
      requestBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return json({ upload_id: 'u-revision', revision_generation: 'revision-7', storage_path: 'guided-sessions/video/revision-7.mp4', upload_url: 'https://gcs.invalid/revision', content_type: 'video/mp4', size_bytes: 8, expires_at: '2030-01-01T00:00:00Z' }, 201);
    }) as typeof fetch;
    try {
      const intent = await createGuidedMediaUploadIntent(42, { media_role: 'video', extension: 'mp4', content_type: 'video/mp4', size_bytes: 8, revision_generation: 'revision-7' }, 'api-token');
      assert.equal(intent.revisionGeneration, 'revision-7');
      assert.equal(requestBodies[0]?.revision_generation, 'revision-7');
      globalThis.fetch = (async () => json({ code: 'upload_expired' }, 410)) as typeof fetch;
      await assert.rejects(attachGuidedMediaUploadIntent(42, intent.uploadId, 'api-token'), (error: unknown) => {
        assert.equal((error as { status?: number }).status, 410);
        return true;
      });
    } finally { globalThis.fetch = originalFetch; }
  });

  it('reserves and uploads a published replacement with the matching revision generation', async () => {
    const originalFetch = globalThis.fetch;
    const originalXhr = globalThis.XMLHttpRequest;
    const apiBodies: Array<Record<string, unknown> | null> = [];
    class ReplacementXhr {
      static last: ReplacementXhr;
      withCredentials = true;
      status = 200;
      upload = { onprogress: null as null | ((event: { lengthComputable: boolean; total: number; loaded: number }) => void) };
      onload: null | (() => void) = null;
      onerror: null | (() => void) = null;
      onabort: null | (() => void) = null;
      headers: Record<string, string> = {};
      open(_method: string, url: string) { assert.match(url, /^https:\/\/gcs\.invalid\//); }
      setRequestHeader(name: string, value: string) { this.headers[name] = value; }
      send() { this.onload?.(); }
      abort() { this.onabort?.(); }
      constructor() { ReplacementXhr.last = this; }
    }
    globalThis.XMLHttpRequest = ReplacementXhr as unknown as typeof XMLHttpRequest;
    globalThis.fetch = (async (input, init) => {
      const url = String(input);
      apiBodies.push(init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : null);
      if (url.endsWith('/media-replacement/')) return json({ media_replacement: { id: 3, generation: 'revision-8', media_type: 'video', status: 'awaiting_upload', upload_storage_path: 'guided-sessions/video/revision-8.source.mp4' } });
      if (url.endsWith('/media-upload-intents/')) return json({ upload_id: 'u-replacement', revision_generation: 'revision-8', storage_path: 'guided-sessions/video/revision-8.source.mp4', upload_url: 'https://gcs.invalid/revision', content_type: 'video/mp4', size_bytes: 3, expires_at: '2030-01-01T00:00:00Z' }, 201);
      return json({ id: 42, session_id: 'session-42', media_replacement: { id: 3, generation: 'revision-8', media_type: 'video', status: 'pending', upload_storage_path: 'guided-sessions/video/revision-8.source.mp4' } });
    }) as typeof fetch;
    try {
      const outcome = await uploadLiveMediaReplacement({ session, file: new File(['vid'], 'clip.mp4', { type: 'video/mp4' }), mediaType: 'video', getIdToken: async () => 'api-token', directUploadEnabled: true });
      assert.equal(outcome.kind, 'uploaded');
      assert.equal(apiBodies.length, 3, 'replacement start, intent creation, then attach are the only API mutations');
      assert.deepEqual(apiBodies[0], { extension: 'mp4', media_type: 'video' });
      assert.equal(apiBodies[1]?.revision_generation, 'revision-8');
      assert.deepEqual(ReplacementXhr.last.headers, { 'Content-Type': 'video/mp4' });
      assert.equal(ReplacementXhr.last.withCredentials, false);
    } finally {
      globalThis.fetch = originalFetch;
      globalThis.XMLHttpRequest = originalXhr;
    }
  });

  it('supports an offline audio replacement through the explicit intent flow', async () => {
    const originalFetch = globalThis.fetch;
    const originalXhr = globalThis.XMLHttpRequest;
    const calls: string[] = [];
    class AudioReplacementXhr {
      withCredentials = true;
      status = 200;
      upload = { onprogress: null as null | ((event: { lengthComputable: boolean; total: number; loaded: number }) => void) };
      onload: null | (() => void) = null;
      onerror: null | (() => void) = null;
      onabort: null | (() => void) = null;
      open(method: string, url: string) { calls.push(`GCS:${method}:${url}`); }
      setRequestHeader() {}
      send() { this.onload?.(); }
      abort() { this.onabort?.(); }
    }
    globalThis.XMLHttpRequest = AudioReplacementXhr as unknown as typeof XMLHttpRequest;
    globalThis.fetch = (async (input, init) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('/media-replacement/')) return json({ media_replacement: { id: 5, generation: 'offline-audio-rev', media_type: 'audio', status: 'awaiting_upload', upload_storage_path: 'guided-sessions/revisions/offline-audio-rev/audio.mp3' } }, 201);
      if (url.endsWith('/media-upload-intents/')) {
        assert.deepEqual(JSON.parse(String(init?.body)), { media_role: 'audio', extension: 'mp3', content_type: 'audio/mpeg', size_bytes: 3, revision_generation: 'offline-audio-rev' });
        return json({ upload_id: 'offline-audio-intent', revision_generation: 'offline-audio-rev', storage_path: 'guided-sessions/revisions/offline-audio-rev/audio.mp3', upload_url: 'https://gcs.invalid/audio', content_type: 'audio/mpeg', size_bytes: 3, expires_at: '2030-01-01T00:00:00Z' }, 201);
      }
      return json({ id: 42, session_id: 'session-42', status: 'available', is_available: false, published_at: '2026-12-10T00:00:00Z', media_replacement: { id: 5, generation: 'offline-audio-rev', media_type: 'audio', status: 'ready_for_review' } });
    }) as typeof fetch;
    try {
      const outcome = await uploadLiveMediaReplacement({ session, file: new File(['aud'], 'practice.mp3', { type: 'audio/mpeg' }), mediaType: 'audio', getIdToken: async () => 'api-token', directUploadEnabled: true });
      assert.equal(outcome.kind, 'uploaded');
      assert.match(calls[0]!, /media-replacement\/$/);
      assert.match(calls[1]!, /media-upload-intents\/$/);
      assert.match(calls[2]!, /^GCS:PUT:https:\/\/gcs\.invalid\/audio$/);
      assert.match(calls[3]!, /media-upload-intents\/offline-audio-intent\/attach\/$/);
    } finally {
      globalThis.fetch = originalFetch;
      globalThis.XMLHttpRequest = originalXhr;
    }
  });

  it('reserves a published cover revision and attaches a thumbnail intent', async () => {
    const originalFetch = globalThis.fetch;
    const originalXhr = globalThis.XMLHttpRequest;
    const calls: Array<{ url: string; body: Record<string, unknown> | null }> = [];
    class CoverXhr {
      static last: CoverXhr;
      withCredentials = true;
      status = 200;
      upload = { onprogress: null as null | ((event: { lengthComputable: boolean; total: number; loaded: number }) => void) };
      onload: null | (() => void) = null;
      onerror: null | (() => void) = null;
      onabort: null | (() => void) = null;
      headers: Record<string, string> = {};
      open() {}
      setRequestHeader(name: string, value: string) { this.headers[name] = value; }
      send() { this.onload?.(); }
      abort() { this.onabort?.(); }
      constructor() { CoverXhr.last = this; }
    }
    globalThis.XMLHttpRequest = CoverXhr as unknown as typeof XMLHttpRequest;
    globalThis.fetch = (async (input, init) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : null;
      calls.push({ url, body });
      if (url.endsWith('/media-replacement/')) return json({ media_replacement: { id: 4, generation: 'cover-rev', media_type: 'thumbnail', status: 'awaiting_upload', upload_storage_path: 'guided-sessions/revisions/cover-rev/thumbnail.png' } }, 201);
      if (url.endsWith('/media-upload-intents/')) return json({ upload_id: 'cover-intent', revision_generation: 'cover-rev', storage_path: 'guided-sessions/revisions/cover-rev/thumbnail.png', upload_url: 'https://gcs.invalid/cover', content_type: 'image/png', size_bytes: 3, expires_at: '2030-01-01T00:00:00Z' }, 201);
      return json({ id: 42, session_id: 'session-42', media_replacement: { id: 4, generation: 'cover-rev', media_type: 'thumbnail', status: 'ready_for_review' } });
    }) as typeof fetch;
    try {
      const outcome = await uploadLiveMediaReplacement({ session, file: new File(['img'], 'cover.png', { type: 'image/png' }), mediaType: 'thumbnail', getIdToken: async () => 'api-token', directUploadEnabled: true });
      assert.equal(outcome.kind, 'uploaded');
      assert.deepEqual(calls[0]?.body, { extension: 'png', media_type: 'thumbnail' });
      assert.deepEqual(calls[1]?.body, { media_role: 'thumbnail', extension: 'png', content_type: 'image/png', size_bytes: 3, revision_generation: 'cover-rev' });
      assert.match(calls[2]!.url, /media-upload-intents\/cover-intent\/attach\/$/);
      assert.equal((outcome.session.media_replacement as { status: string }).status, 'ready_for_review');
      assert.deepEqual(CoverXhr.last.headers, { 'Content-Type': 'image/png' });
      assert.equal(CoverXhr.last.withCredentials, false);
    } finally {
      globalThis.fetch = originalFetch;
      globalThis.XMLHttpRequest = originalXhr;
    }
  });

  it('uses the direct intent when enabled and never falls back after intent rejection', async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return json({ code: 'guided_media_uploads_disabled' }, 403);
    }) as typeof fetch;
    try {
      const enabled = parseStudioAccess({ studio_access: { enabled: true, capabilities: { guided_sessions: true } }, remote_config: { feature_gates: { guided_media_direct_upload_enabled: { enabled: true } } } });
      assert.equal(enabled.guidedMediaDirectUploadEnabled, true);
      await assert.rejects(uploadGuidedSessionMedia({ session, role: 'thumbnail', file: new File(['img'], 'cover.png', { type: 'image/png' }), getIdToken: async () => 'api-token', directUploadEnabled: enabled.guidedMediaDirectUploadEnabled }));
      assert.equal(calls, 1, 'intent failure must not trigger Firebase SDK or another upload path');
    } finally { globalThis.fetch = originalFetch; }
  });

  it('keeps the legacy flow selected when the gate is missing or disabled', () => {
    assert.equal(parseStudioAccess({ studio_access: { enabled: true, capabilities: { guided_sessions: true } } }).guidedMediaDirectUploadEnabled, false);
    assert.equal(parseStudioAccess({ studio_access: { enabled: true, capabilities: { guided_sessions: true } }, remote_config: { feature_gates: { guided_media_direct_upload_enabled: { enabled: false } } } }).guidedMediaDirectUploadEnabled, false);
  });
});
