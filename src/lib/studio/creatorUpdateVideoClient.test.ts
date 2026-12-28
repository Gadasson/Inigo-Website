import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  attachCreatorUpdateVideo,
  cancelCreatorUpdateVideoUploadIntent,
  requestCreatorUpdateVideoUploadIntent,
  retryCreatorUpdateVideo,
  parseCreatorUpdateApiFailure,
} from '@/lib/api/studioCreatorUpdates';
import { approveCreatorUpdateReview } from '@/lib/api/studioCreatorUpdateReview';
import type { CreatorUpdateVideoUploadIntent } from '@/lib/studio/creatorUpdateVideo';
import {
  abandonCreatorUpdateVideoUpload,
  cancelCreatorUpdateVideoResumableSession,
  CreatorUpdateVideoTransferError,
  isAbortError,
  transferCreatorUpdateVideo,
} from '@/lib/studio/creatorUpdateVideoClient';

const SESSION_URL =
  'https://storage.googleapis.com/upload/storage/v1/b/inigo-staging/o?uploadType=resumable&upload_id=SECRET-SESSION';

type ProgressEvent = { lengthComputable: boolean; loaded: number; total: number };

class FakeXhr {
  static instances: FakeXhr[] = [];
  method = '';
  url = '';
  headers: Record<string, string> = {};
  withCredentials = false;
  body: unknown = undefined;
  status = 0;
  aborted = false;
  upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;

  constructor() {
    FakeXhr.instances.push(this);
  }

  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }

  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }

  send(body: unknown) {
    this.body = body;
  }

  abort() {
    this.aborted = true;
    this.onabort?.();
  }

  progress(loaded: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total });
  }

  respond(status: number) {
    this.status = status;
    this.onload?.();
  }

  networkError() {
    this.onerror?.();
  }
}

type FetchCall = { url: string; init: RequestInit };

const globals = globalThis as unknown as {
  XMLHttpRequest?: unknown;
  fetch: typeof fetch;
};
const originalFetch = globals.fetch;
let fetchCalls: FetchCall[] = [];

function stubFetch(handler: (call: FetchCall) => Promise<Response> | Response) {
  globals.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const call = { url: String(input), init };
    fetchCalls.push(call);
    return handler(call);
  }) as typeof fetch;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function videoFile(size = 16, type = 'video/x-m4v', name = 'clip.m4v'): File {
  return new File([new Uint8Array(size)], name, { type });
}

function intentFor(file: File, patch: Partial<CreatorUpdateVideoUploadIntent> = {}): CreatorUpdateVideoUploadIntent {
  return {
    uploadId: 'a'.repeat(32),
    uploadUrl: SESSION_URL,
    contentType: 'video/mp4',
    sizeBytes: file.size,
    maxUploadBytes: 209_715_200,
    expiresAt: '2026-12-27T20:00:00+00:00',
    ...patch,
  };
}

beforeEach(() => {
  FakeXhr.instances = [];
  fetchCalls = [];
  globals.XMLHttpRequest = FakeXhr;
});

afterEach(() => {
  delete globals.XMLHttpRequest;
  globals.fetch = originalFetch;
});

describe('creator update video transfer', () => {
  it('PUTs the original File to the session with only the server content type', async () => {
    const file = videoFile();
    const progress: number[] = [];
    const done = transferCreatorUpdateVideo({
      intent: intentFor(file),
      file,
      signal: new AbortController().signal,
      onProgress: (percent) => progress.push(percent),
    });
    assert.equal(FakeXhr.instances.length, 1);
    const xhr = FakeXhr.instances[0];
    assert.equal(xhr.method, 'PUT');
    assert.equal(xhr.url, SESSION_URL);
    assert.deepEqual(xhr.headers, { 'Content-Type': 'video/mp4' });
    assert.equal(xhr.withCredentials, false);
    assert.ok(xhr.body === file, 'the File is streamed by the browser, not read into memory');
    xhr.progress(8, 16);
    xhr.progress(16, 16);
    xhr.respond(200);
    await done;
    assert.deepEqual(progress, [50, 99, 100]);
    assert.equal(fetchCalls.length, 0);
  });

  it('accepts 201 from GCS', async () => {
    const file = videoFile();
    const done = transferCreatorUpdateVideo({
      intent: intentFor(file, { contentType: 'video/quicktime' }),
      file,
      signal: new AbortController().signal,
      onProgress: () => {},
    });
    assert.equal(FakeXhr.instances[0].headers['Content-Type'], 'video/quicktime');
    FakeXhr.instances[0].respond(201);
    await done;
  });

  it('refuses a file whose size differs from the session before sending anything', async () => {
    const file = videoFile(16);
    await assert.rejects(
      transferCreatorUpdateVideo({
        intent: intentFor(file, { sizeBytes: 17 }),
        file,
        signal: new AbortController().signal,
        onProgress: () => {},
      }),
      CreatorUpdateVideoTransferError,
    );
    assert.equal(FakeXhr.instances.length, 0);
  });

  it('reports failures with the status and never the session URL', async () => {
    for (const status of [400, 403, 404, 410, 503]) {
      FakeXhr.instances = [];
      const file = videoFile();
      const done = transferCreatorUpdateVideo({
        intent: intentFor(file),
        file,
        signal: new AbortController().signal,
        onProgress: () => {},
      });
      FakeXhr.instances[0].respond(status);
      const error = await done.then(
        () => assert.fail('expected a failure'),
        (caught: unknown) => caught,
      );
      assert.ok(error instanceof CreatorUpdateVideoTransferError);
      assert.equal(error.status, status);
      assert.ok(!`${error.message} ${String(error.stack)}`.includes('SECRET-SESSION'));
    }
    FakeXhr.instances = [];
    const file = videoFile();
    const done = transferCreatorUpdateVideo({
      intent: intentFor(file),
      file,
      signal: new AbortController().signal,
      onProgress: () => {},
    });
    FakeXhr.instances[0].networkError();
    const error = await done.then(
      () => assert.fail('expected a failure'),
      (caught: unknown) => caught,
    );
    assert.ok(error instanceof CreatorUpdateVideoTransferError);
    assert.equal(error.status, null);
  });

  it('aborts the active request on cancellation and leaves session cleanup to the caller', async () => {
    const file = videoFile();
    const controller = new AbortController();
    const done = transferCreatorUpdateVideo({
      intent: intentFor(file),
      file,
      signal: controller.signal,
      onProgress: () => {},
    });
    controller.abort();
    const error = await done.then(
      () => assert.fail('expected an abort'),
      (caught: unknown) => caught,
    );
    assert.ok(isAbortError(error));
    assert.equal(FakeXhr.instances[0].aborted, true);
    assert.equal(fetchCalls.length, 0);
  });

  it('does not start when already cancelled', async () => {
    const file = videoFile();
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(
      transferCreatorUpdateVideo({ intent: intentFor(file), file, signal: controller.signal, onProgress: () => {} }),
      (caught: unknown) => isAbortError(caught),
    );
    assert.equal(FakeXhr.instances.length, 0);
  });

  it('ignores a cancellation that arrives after the upload finished', async () => {
    const file = videoFile();
    const controller = new AbortController();
    const done = transferCreatorUpdateVideo({
      intent: intentFor(file),
      file,
      signal: controller.signal,
      onProgress: () => {},
    });
    FakeXhr.instances[0].respond(200);
    controller.abort();
    await done;
    assert.equal(FakeXhr.instances[0].aborted, false);
  });
});

describe('creator update video session cancellation', () => {
  it('sends a bare DELETE without credentials, referrer or application headers', async () => {
    stubFetch(() => new Response(null, { status: 499 }));
    assert.equal(await cancelCreatorUpdateVideoResumableSession(SESSION_URL), 'cancelled');
    assert.equal(fetchCalls.length, 1);
    const [{ url, init }] = fetchCalls;
    assert.equal(url, SESSION_URL);
    assert.equal(init.method, 'DELETE');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.referrerPolicy, 'no-referrer');
    assert.equal(init.headers, undefined);
    assert.equal(init.body, undefined);
  });

  it('classifies the documented GCS responses and never rejects', async () => {
    const cases: Array<[number, string]> = [
      [499, 'cancelled'],
      [404, 'gone'],
      [410, 'gone'],
      [200, 'completed'],
      [201, 'completed'],
      [500, 'unknown'],
    ];
    for (const [status, expected] of cases) {
      stubFetch(() => new Response(null, { status }));
      assert.equal(await cancelCreatorUpdateVideoResumableSession(SESSION_URL), expected);
    }
    stubFetch(() => Promise.reject(new TypeError('CORS')));
    assert.equal(await cancelCreatorUpdateVideoResumableSession(SESSION_URL), 'unknown');
  });

  it('cancels storage and the server intent concurrently and independently', async () => {
    let releaseStorage: (response: Response) => void = () => {};
    stubFetch(
      () =>
        new Promise<Response>((resolve) => {
          releaseStorage = resolve;
        }),
    );
    let intentCalls = 0;
    const pending = abandonCreatorUpdateVideoUpload({
      uploadUrl: SESSION_URL,
      cancelIntent: async () => {
        intentCalls += 1;
      },
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(intentCalls, 1, 'the server cancel does not wait for storage');
    assert.equal(fetchCalls.length, 1);
    releaseStorage(new Response(null, { status: 499 }));
    assert.deepEqual(await pending, { session: 'cancelled', intentError: null });
  });

  it('still cancels the server intent when storage cancellation fails', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    let intentCalls = 0;
    const result = await abandonCreatorUpdateVideoUpload({
      uploadUrl: SESSION_URL,
      cancelIntent: async () => {
        intentCalls += 1;
      },
    });
    assert.equal(intentCalls, 1);
    assert.deepEqual(result, { session: 'unknown', intentError: null });
  });

  it('still cancels storage when the server cancel throws', async () => {
    stubFetch(() => new Response(null, { status: 499 }));
    const failure = new Error('offline');
    const result = await abandonCreatorUpdateVideoUpload({
      uploadUrl: SESSION_URL,
      cancelIntent: () => {
        throw failure;
      },
    });
    assert.equal(fetchCalls.length, 1);
    assert.equal(result.session, 'cancelled');
    assert.equal(result.intentError, failure);
  });

  it('cancels only the server intent once the upload finished', async () => {
    stubFetch(() => new Response(null, { status: 499 }));
    let intentCalls = 0;
    const result = await abandonCreatorUpdateVideoUpload({
      uploadUrl: null,
      cancelIntent: async () => {
        intentCalls += 1;
      },
    });
    assert.equal(fetchCalls.length, 0);
    assert.equal(intentCalls, 1);
    assert.equal(result.session, null);
  });
});

describe('creator update video Studio API calls', () => {
  const API = 'https://api2.inigo.now';

  it('requests an intent with only content type and size, authenticated to the API', async () => {
    stubFetch(() =>
      jsonResponse(201, {
        upload_id: 'b'.repeat(32),
        upload_url: SESSION_URL,
        upload_method: 'PUT',
        content_type: 'video/mp4',
        size_bytes: 50_000_000,
        max_upload_bytes: 209_715_200,
        expires_at: '2026-12-27T20:00:00+00:00',
        max_source_duration_seconds: 300,
        max_duration_seconds: 90,
      }),
    );
    const intent = await requestCreatorUpdateVideoUploadIntent('id-token', 7, {
      content_type: 'video/mp4',
      size_bytes: 50_000_000,
    });
    assert.equal(intent.uploadUrl, SESSION_URL);
    assert.equal(intent.sizeBytes, 50_000_000);
    const [{ url, init }] = fetchCalls;
    assert.equal(url, `${API}/api/studio/creator-updates/7/video/upload-intent/`);
    assert.equal(init.method, 'POST');
    assert.deepEqual(JSON.parse(String(init.body)), { content_type: 'video/mp4', size_bytes: 50_000_000 });
    assert.equal((init.headers as Record<string, string>).Authorization, 'Bearer id-token');
  });

  it('rejects an intent without a usable session', async () => {
    stubFetch(() => jsonResponse(201, { upload_id: 'b'.repeat(32), storage_path: 'creator-update-uploads/x.mp4' }));
    await assert.rejects(
      requestCreatorUpdateVideoUploadIntent('id-token', 7, { content_type: 'video/mp4', size_bytes: 1 }),
    );
  });

  it('cancels an intent through the authenticated backend route', async () => {
    stubFetch(() => jsonResponse(200, { upload_id: 'b'.repeat(32), status: 'discarded' }));
    await cancelCreatorUpdateVideoUploadIntent('id-token', 7, 'b'.repeat(32));
    const [{ url, init }] = fetchCalls;
    assert.equal(url, `${API}/api/studio/creator-updates/7/video/upload-intent/${'b'.repeat(32)}/cancel/`);
    assert.equal(init.method, 'POST');
    assert.equal((init.headers as Record<string, string>).Authorization, 'Bearer id-token');
  });

  it('surfaces upload_already_attached so the caller can show the attached video', async () => {
    stubFetch(() =>
      jsonResponse(409, { reason_code: 'upload_already_attached', detail: 'Already attached', details: {} }),
    );
    await assert.rejects(cancelCreatorUpdateVideoUploadIntent('id-token', 7, 'b'.repeat(32)), (caught: unknown) => {
      const body = (caught as { body?: { reason_code?: string } }).body;
      return body?.reason_code === 'upload_already_attached';
    });
  });

  it('attaches with absolute source times and returns the processing record', async () => {
    stubFetch(() =>
      jsonResponse(202, {
        id: 7,
        kind: 'community_message',
        status: 'draft',
        publisher_id: 3,
        created_by_id: 5,
        title: 'Clip',
        body: 'Body',
        image_url: null,
        media_type: 'video',
        video: { status: 'pending', trim_start_ms: 20_000, trim_end_ms: 110_000, cover_frame_ms: 35_000 },
        external_url: null,
        expires_at: null,
        promotion_ends_at: null,
        approved: null,
        created_at: '2026-12-27T10:00:00+00:00',
        updated_at: '2026-12-27T10:05:00+00:00',
        permitted_actions: { edit: true, submit: false, upload_video: true, remove_video: true, retry_video: false },
      }),
    );
    const record = await attachCreatorUpdateVideo('id-token', 7, {
      upload_id: 'b'.repeat(32),
      trim_start_ms: 20_000,
      trim_end_ms: 110_000,
      cover_frame_ms: 35_000,
      expected_updated_at: '2026-12-27T10:00:00+00:00',
    });
    assert.equal(record.video?.status, 'processing');
    assert.equal(record.permittedActions.submit, false);
    const [{ url, init }] = fetchCalls;
    assert.equal(url, `${API}/api/studio/creator-updates/7/video/`);
    assert.deepEqual(JSON.parse(String(init.body)), {
      upload_id: 'b'.repeat(32),
      trim_start_ms: 20_000,
      trim_end_ms: 110_000,
      cover_frame_ms: 35_000,
      expected_updated_at: '2026-12-27T10:00:00+00:00',
    });
  });
});

describe('creator update video session URL handling', () => {
  const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

  it('never persists, logs or reports the session URL', () => {
    const files = [
      'src/hooks/useCreatorUpdateVideoAuthoring.ts',
      'src/lib/studio/creatorUpdateVideoClient.ts',
      'src/lib/studio/creatorUpdateVideo.ts',
      'src/components/studio/updates/CreatorUpdateEditor.tsx',
      'src/components/studio/updates/CreatorUpdateMediaSection.tsx',
    ];
    for (const file of files) {
      const text = source(file);
      assert.ok(!/console\.|captureException|localStorage/.test(text), file);
      for (const line of text.split('\n')) {
        if (/sessionStorage|saveCreatorUpdatePendingVideoAttach\(|setLocal|patchLocal\(|commit\(/.test(line)) {
          assert.ok(!/uploadUrl|upload_url|openSessionUrl/.test(line), `${file}: ${line.trim()}`);
        }
      }
    }
  });

  it('keeps Creator Update video uploads off the Firebase Storage SDK', () => {
    for (const file of [
      'src/hooks/useCreatorUpdateVideoAuthoring.ts',
      'src/lib/studio/creatorUpdateVideoClient.ts',
      'src/lib/studio/creatorUpdateVideo.ts',
    ]) {
      const text = source(file);
      assert.ok(!/from ['"](firebase\/|@\/lib\/firebase)|getDownloadURL|uploadFileToFirebaseStorage/.test(text), file);
    }
  });
});


describe('video permission denials from the Studio API', () => {
  it('propagates upload, retry and approval denials without automatically retrying', async () => {
    const cases: Array<[string, () => Promise<unknown>]> = [
      ['creator_update_video_pilot_forbidden', () => requestCreatorUpdateVideoUploadIntent('token', 7, { content_type: 'video/mp4', size_bytes: 16 })],
      ['creator_update_video_disabled', () => retryCreatorUpdateVideo('token', 7)],
      ['creator_update_video_publication_restricted', () => approveCreatorUpdateReview('token', 7, 'version')],
    ];
    for (const [reason, request] of cases) {
      fetchCalls = [];
      stubFetch(() => jsonResponse(403, { reason_code: reason, detail: 'Forbidden', details: {} }));
      await assert.rejects(request(), (error: unknown) => {
        const failure = parseCreatorUpdateApiFailure(error);
        assert.equal(failure.status, 403);
        assert.equal(failure.reasonCode, reason);
        return true;
      });
      assert.equal(fetchCalls.length, 1);
    }
  });
});
