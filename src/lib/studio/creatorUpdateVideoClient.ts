import {
  classifyCreatorUpdateVideoSessionCancel,
  creatorUpdatePendingVideoAttachKey,
  parseCreatorUpdatePendingVideoAttach,
  type CreatorUpdatePendingVideoAttach,
  type CreatorUpdateVideoSessionCancelResult,
  type CreatorUpdateVideoSourceMeta,
  type CreatorUpdateVideoUploadIntent,
} from '@/lib/studio/creatorUpdateVideo';

/**
 * Browser-only helpers for Creator Update video authoring. Files are always
 * read through object URLs and streamed by the browser; nothing here loads
 * the whole video into JavaScript memory.
 */

const UNKNOWN_META: CreatorUpdateVideoSourceMeta = {
  durationMs: null,
  width: null,
  height: null,
  playable: false,
};

function releaseVideo(video: HTMLVideoElement) {
  video.onloadedmetadata = null;
  video.onerror = null;
  video.onseeked = null;
  video.removeAttribute('src');
  try {
    video.load();
  } catch {
    // ignore
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

/** Reads duration and dimensions with `preload="metadata"`. Never rejects. */
export function probeCreatorUpdateVideo(
  objectUrl: string,
  options?: { timeoutMs?: number; signal?: AbortSignal },
): Promise<CreatorUpdateVideoSourceMeta> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    let settled = false;
    const finish = (meta: CreatorUpdateVideoSourceMeta) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      options?.signal?.removeEventListener('abort', onAbort);
      releaseVideo(video);
      resolve(meta);
    };
    const onAbort = () => finish(UNKNOWN_META);
    const timer = window.setTimeout(() => finish(UNKNOWN_META), options?.timeoutMs ?? 15_000);
    options?.signal?.addEventListener('abort', onAbort, { once: true });
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.onloadedmetadata = () => {
      const seconds = video.duration;
      const durationMs = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : null;
      const width = video.videoWidth > 0 ? video.videoWidth : null;
      const height = video.videoHeight > 0 ? video.videoHeight : null;
      finish({ durationMs, width, height, playable: width != null && height != null });
    };
    video.onerror = () => finish(UNKNOWN_META);
    video.src = objectUrl;
  });
}

function waitForSeek(video: HTMLVideoElement, seconds: number, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      resolve(ok);
    };
    const onSeeked = () => finish(true);
    const onError = () => finish(false);
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('error', onError);
    if (Math.abs(video.currentTime - seconds) < 0.001 && video.readyState >= 2) {
      finish(true);
      return;
    }
    video.currentTime = seconds;
  });
}

function drawCover(
  context: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  if (!sourceWidth || !sourceHeight) return;
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const cropWidth = width / scale;
  const cropHeight = height / scale;
  context.drawImage(
    video,
    (sourceWidth - cropWidth) / 2,
    (sourceHeight - cropHeight) / 2,
    cropWidth,
    cropHeight,
    x,
    y,
    width,
    height,
  );
}

/**
 * Draws a bounded number of timeline frames with one transient video element.
 * Best effort: stops quietly on decode or seek failure, or when aborted.
 */
export async function drawCreatorUpdateVideoFilmstrip(input: {
  objectUrl: string;
  canvas: HTMLCanvasElement;
  durationMs: number;
  frames: number;
  signal: AbortSignal;
}): Promise<void> {
  const { canvas, signal } = input;
  const context = canvas.getContext('2d');
  if (!context || input.frames < 1 || input.durationMs <= 0) return;
  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  video.src = input.objectUrl;
  try {
    const slotWidth = canvas.width / input.frames;
    for (let index = 0; index < input.frames; index += 1) {
      if (signal.aborted) return;
      const centerMs = ((index + 0.5) / input.frames) * input.durationMs;
      const ok = await waitForSeek(video, centerMs / 1000, 4_000);
      if (!ok || signal.aborted) return;
      drawCover(context, video, Math.round(index * slotWidth), 0, Math.ceil(slotWidth), canvas.height);
    }
  } finally {
    releaseVideo(video);
  }
}

/**
 * Seeks the given element and returns a small JPEG object URL of that frame,
 * or null. The caller owns the URL and must revoke it.
 */
export async function captureCreatorUpdateVideoFrame(
  video: HTMLVideoElement,
  timeMs: number,
  maxEdge = 480,
): Promise<string | null> {
  if (!video.videoWidth || !video.videoHeight) return null;
  const ok = await waitForSeek(video, timeMs / 1000, 3_000);
  if (!ok) return null;
  const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) return null;
  try {
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
  } catch {
    return null;
  }
  const blob = await new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob(resolve, 'image/jpeg', 0.82);
    } catch {
      resolve(null);
    }
  });
  canvas.width = 0;
  canvas.height = 0;
  return blob ? URL.createObjectURL(blob) : null;
}

export class CreatorUpdateVideoTransferError extends Error {
  status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.name = 'CreatorUpdateVideoTransferError';
    this.status = status;
  }
}

/**
 * `DELETE` on the GCS resumable session. Sends no credentials, cookies,
 * referrer or application headers. Never rejects and never reports the URL.
 */
export async function cancelCreatorUpdateVideoResumableSession(
  uploadUrl: string,
): Promise<CreatorUpdateVideoSessionCancelResult> {
  try {
    const response = await fetch(uploadUrl, {
      method: 'DELETE',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
    return classifyCreatorUpdateVideoSessionCancel(response.status);
  } catch {
    return 'unknown';
  }
}

/**
 * Abandons an upload: cancels the storage session (when it may still be open)
 * and the server intent, concurrently and independently. The server cancel
 * also deletes bytes GCS already finalized, so it runs whatever the storage
 * result. `intentError` is the server cancel failure, if any.
 */
export async function abandonCreatorUpdateVideoUpload(input: {
  uploadUrl: string | null;
  cancelIntent: () => Promise<unknown>;
}): Promise<{ session: CreatorUpdateVideoSessionCancelResult | null; intentError: unknown }> {
  const session = input.uploadUrl
    ? cancelCreatorUpdateVideoResumableSession(input.uploadUrl)
    : Promise.resolve(null);
  const intent = Promise.resolve()
    .then(input.cancelIntent)
    .then(
      () => null,
      (error: unknown) => error ?? new Error('Upload cancellation failed'),
    );
  const [sessionResult, intentError] = await Promise.all([session, intent]);
  return { session: sessionResult, intentError };
}

/**
 * Sends the original File in one PUT to the server-issued resumable session.
 * GCS enforces the session's object name, content type and exact size; the
 * server re-checks both before attach. The browser streams the File; it is
 * never read into memory. Only `Content-Type` is sent: no Authorization,
 * Firebase or application headers, and no cookies (`withCredentials` false).
 * Rejects with an AbortError when cancelled. Errors never include the URL.
 */
export function transferCreatorUpdateVideo(input: {
  intent: CreatorUpdateVideoUploadIntent;
  file: File;
  onProgress: (percent: number) => void;
  signal: AbortSignal;
}): Promise<void> {
  const { intent, file, onProgress, signal } = input;
  if (file.size !== intent.sizeBytes) {
    return Promise.reject(new CreatorUpdateVideoTransferError('File changed after upload started', 400));
  }
  if (signal.aborted) {
    return Promise.reject(new DOMException('Upload cancelled', 'AbortError'));
  }
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    const finish = () => signal.removeEventListener('abort', onAbort);
    signal.addEventListener('abort', onAbort, { once: true });
    xhr.open('PUT', intent.uploadUrl);
    xhr.withCredentials = false;
    xhr.setRequestHeader('Content-Type', intent.contentType);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      finish();
      if (xhr.status === 200 || xhr.status === 201) {
        onProgress(100);
        resolve();
        return;
      }
      reject(new CreatorUpdateVideoTransferError(`Upload failed (${xhr.status})`, xhr.status));
    };
    xhr.onerror = () => {
      finish();
      reject(new CreatorUpdateVideoTransferError('Upload failed (network)', null));
    };
    xhr.onabort = () => {
      finish();
      reject(new DOMException('Upload cancelled', 'AbortError'));
    };
    xhr.send(file);
  });
}

export function saveCreatorUpdatePendingVideoAttach(pending: CreatorUpdatePendingVideoAttach): void {
  try {
    window.sessionStorage.setItem(
      creatorUpdatePendingVideoAttachKey(pending.updateId),
      JSON.stringify(pending),
    );
  } catch {
    // Private mode or quota: recovery is best effort.
  }
}

export function loadCreatorUpdatePendingVideoAttach(
  updateId: number,
): CreatorUpdatePendingVideoAttach | null {
  try {
    const key = creatorUpdatePendingVideoAttachKey(updateId);
    const parsed = parseCreatorUpdatePendingVideoAttach(window.sessionStorage.getItem(key), updateId);
    if (!parsed) window.sessionStorage.removeItem(key);
    return parsed;
  } catch {
    return null;
  }
}

export function clearCreatorUpdatePendingVideoAttach(updateId: number): void {
  try {
    window.sessionStorage.removeItem(creatorUpdatePendingVideoAttachKey(updateId));
  } catch {
    // ignore
  }
}
