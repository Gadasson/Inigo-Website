import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { putResumableUpload } from '@/lib/studio/resumableUploadTransport';

class FakeXhr {
  static last: FakeXhr;
  status = 200;
  withCredentials = true;
  headers: Record<string, string> = {};
  upload: { onprogress: ((event: { lengthComputable: boolean; total: number; loaded: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  method = '';
  url = '';
  sent: unknown;
  constructor() { FakeXhr.last = this; }
  open(method: string, url: string) { this.method = method; this.url = url; }
  setRequestHeader(name: string, value: string) { this.headers[name] = value; }
  send(file: unknown) { this.sent = file; }
  abort() { this.onabort?.(); }
}

describe('resumableUploadTransport', () => {
  it('PUTs exact bytes and content type without credentials and reports progress', async () => {
    const previous = globalThis.XMLHttpRequest;
    Object.assign(globalThis, { XMLHttpRequest: FakeXhr });
    try {
      const controller = new AbortController();
      const file = { size: 4 } as File;
      const progress: number[] = [];
      const done = putResumableUpload({ uploadUrl: 'https://gcs.test/session', contentType: 'audio/mpeg', file, signal: controller.signal, onProgress: (n) => progress.push(n) });
      const xhr = FakeXhr.last;
      assert.equal(xhr.method, 'PUT');
      assert.equal(xhr.url, 'https://gcs.test/session');
      assert.equal(xhr.withCredentials, false);
      assert.deepEqual(xhr.headers, { 'Content-Type': 'audio/mpeg' });
      assert.equal(xhr.sent, file);
      xhr.upload.onprogress?.({ lengthComputable: true, total: 4, loaded: 2 });
      xhr.onload?.();
      await done;
      assert.deepEqual(progress, [50, 100]);
    } finally { globalThis.XMLHttpRequest = previous; }
  });

  it('rejects cancellation and failed GCS responses', async () => {
    const previous = globalThis.XMLHttpRequest;
    Object.assign(globalThis, { XMLHttpRequest: FakeXhr });
    try {
      const controller = new AbortController();
      const done = putResumableUpload({ uploadUrl: 'https://gcs.test/session', contentType: 'video/mp4', file: {} as File, signal: controller.signal, onProgress: () => {} });
      controller.abort();
      await assert.rejects(done, { name: 'AbortError' });
      const failed = putResumableUpload({ uploadUrl: 'https://gcs.test/session', contentType: 'video/mp4', file: {} as File, signal: new AbortController().signal, onProgress: () => {} });
      FakeXhr.last.status = 410;
      FakeXhr.last.onload?.();
      await assert.rejects(failed, /410/);
    } finally { globalThis.XMLHttpRequest = previous; }
  });
});
