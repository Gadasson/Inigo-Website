export class ResumableUploadError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.name = 'ResumableUploadError';
    this.status = status;
  }
}

/** Sends only the exact content type and file bytes to a server-issued GCS URL. */
export function putResumableUpload(input: {
  uploadUrl: string;
  contentType: string;
  file: File;
  onProgress: (percent: number) => void;
  signal: AbortSignal;
}): Promise<void> {
  if (input.signal.aborted) return Promise.reject(new DOMException('Upload cancelled', 'AbortError'));
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const finish = () => input.signal.removeEventListener('abort', onAbort);
    const onAbort = () => xhr.abort();
    input.signal.addEventListener('abort', onAbort, { once: true });
    try {
      xhr.open('PUT', input.uploadUrl);
      xhr.withCredentials = false;
      xhr.setRequestHeader('Content-Type', input.contentType);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) input.onProgress(Math.min(99, Math.round(event.loaded / event.total * 100)));
      };
      xhr.onload = () => {
        finish();
        if (xhr.status === 200 || xhr.status === 201) { input.onProgress(100); resolve(); }
        else reject(new ResumableUploadError(`Upload failed (${xhr.status})`, xhr.status));
      };
      xhr.onerror = () => { finish(); reject(new ResumableUploadError('Upload failed (network)', null)); };
      xhr.onabort = () => { finish(); reject(new DOMException('Upload cancelled', 'AbortError')); };
      xhr.send(input.file);
    } catch {
      finish();
      reject(new ResumableUploadError('Upload failed (network)', null));
    }
  });
}

export function deleteResumableSession(uploadUrl: string): Promise<number | null> {
  return fetch(uploadUrl, { method: 'DELETE', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
    .then((response) => response.status, () => null);
}
