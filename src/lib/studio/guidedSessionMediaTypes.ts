import type { StudioGuidedSession } from '@/lib/api/studioGuidedSessions';
import type { GuidedSessionMediaRole } from '@/lib/studio/guidedSessionMedia';

export type DetectedMediaDuration = {
  role: 'audio' | 'video';
  seconds: number;
  durationString: string;
  displayLabel: string;
};

/**
 * Media bytes uploaded but attach has not completed yet.
 * Stored in the media slot so the creator can retry attach without re-uploading.
 */
export type PendingMediaAttach = {
  sessionId: number;
  mediaRole: GuidedSessionMediaRole;
  storageUrl: string;
  storagePath: string;
  fileMetadata: Record<string, unknown>;
  detectedDuration?: DetectedMediaDuration;
  originalFileName?: string;
  /** Server intent identifier; upload session URLs are deliberately never retained. */
  uploadId?: string;
};

export type MediaSessionUpdateMeta = {
  durationDetected?: DetectedMediaDuration;
};

export type OnGuidedSessionMediaUpdated = (
  session: StudioGuidedSession,
  meta?: MediaSessionUpdateMeta,
) => void;
