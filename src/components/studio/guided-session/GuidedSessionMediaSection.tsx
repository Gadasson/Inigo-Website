'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { StudioGuidedSession } from '@/lib/api/studioGuidedSessions';
import {
  GUIDED_SESSION_MEDIA_SLOTS,
  hasGuidedSessionPrimaryMediaConflict,
  mergeGuidedSessionMediaActivity,
  type GuidedSessionMediaActivity,
} from '@/lib/studio/guidedSessionMedia';
import type { OnGuidedSessionMediaUpdated } from '@/lib/studio/guidedSessionMediaTypes';
import GuidedSessionMediaSlot from '@/components/studio/guided-session/GuidedSessionMediaSlot';
import LiveMediaReplacement from '@/components/studio/guided-session/LiveMediaReplacement';
import { useTranslations } from 'next-intl';
import { showEditablePublishedCoverSlot } from '@/lib/studio/mediaReplacement';
import { studioSessionPhase } from '@/lib/studio/guidedSessionPhase';

type Props = {
  session: StudioGuidedSession;
  isEditable: boolean;
  canReplaceLiveMedia?: boolean;
  canReplaceLiveCover?: boolean;
  directUploadEnabled?: boolean;
  onSessionUpdated: OnGuidedSessionMediaUpdated;
  onMediaActivityChange?: (activity: GuidedSessionMediaActivity) => void;
  allowOffsetEdit?: boolean;
  onOffsetChange?: (mediaKind: 'audio' | 'video', seconds: number | null) => void;
  onPendingSelectionChange?: (slotId: string, pending: boolean) => void;
  onSlotDeferredSelectionChange?: (slotId: string, pending: boolean) => void;
  onSubmitDeferredSelection?: (slotId: string, submit: (() => Promise<boolean>) | null) => void;
  onRequestReview?: () => void;
  cancelSelectionVersion?: number;
};

const IDLE_ACTIVITY: GuidedSessionMediaActivity = {
  uploading: false,
  attachPending: false,
};

export default function GuidedSessionMediaSection({
  session,
  isEditable,
  canReplaceLiveMedia = false,
  canReplaceLiveCover = false,
  directUploadEnabled = false,
  onSessionUpdated,
  onMediaActivityChange,
  allowOffsetEdit = false,
  onOffsetChange,
  onPendingSelectionChange,
  onSlotDeferredSelectionChange,
  onSubmitDeferredSelection,
  onRequestReview,
  cancelSelectionVersion = 0,
}: Props) {
  const t = useTranslations('media');
  const isPreviouslyPublishedOffline = studioSessionPhase(session) === 'offline';
  const showLegacyOfflineCoverSlot = isPreviouslyPublishedOffline && canReplaceLiveMedia && !directUploadEnabled;
  const activityBySlotRef = useRef<Record<string, GuidedSessionMediaActivity>>({});
  const onMediaActivityChangeRef = useRef(onMediaActivityChange);
  onMediaActivityChangeRef.current = onMediaActivityChange;
  const [activityEpoch, setActivityEpoch] = useState(0);

  const reportSlotActivity = useCallback((slotId: string, activity: GuidedSessionMediaActivity) => {
    const previous = activityBySlotRef.current[slotId];
    if (
      previous &&
      previous.uploading === activity.uploading &&
      previous.attachPending === activity.attachPending
    ) {
      return;
    }
    activityBySlotRef.current[slotId] = activity;
    setActivityEpoch((value) => value + 1);
  }, []);

  useEffect(() => {
    const merged = mergeGuidedSessionMediaActivity(
      Object.values(activityBySlotRef.current),
    );
    onMediaActivityChangeRef.current?.(merged);
  }, [activityEpoch]);

  useEffect(() => {
    return () => {
      onMediaActivityChangeRef.current?.(IDLE_ACTIVITY);
    };
  }, []);

  return (
    <section className="creator-workspace__section" aria-labelledby="workspace-media-heading">
      <h2 id="workspace-media-heading" className="creator-workspace__section-title">
        {t('title')}
      </h2>
      <p className="creator-workspace__section-lede">
        {isPreviouslyPublishedOffline ? t(allowOffsetEdit ? 'offlineEditLede' : 'offlineReadLede') : canReplaceLiveMedia ? t('liveLede') : t('lede')}
      </p>
      {!canReplaceLiveMedia && !isPreviouslyPublishedOffline ? <p className="creator-workspace__section-note">{t('uploadFlowNote')}</p> : null}

      {hasGuidedSessionPrimaryMediaConflict(session) ? (
        <p className="studio-form__error" role="alert">
          {t('primaryConflict')}
        </p>
      ) : null}

      {!isEditable && !canReplaceLiveMedia ? (
        <p className="creator-workspace__media-readonly" role="status">
          {t('readonly')}
        </p>
      ) : null}

      {canReplaceLiveMedia ? (
        <LiveMediaReplacement key={session.id} session={session} directUploadEnabled={directUploadEnabled} offlinePublished={isPreviouslyPublishedOffline} onSessionUpdated={onSessionUpdated} allowOffsetEdit={allowOffsetEdit} onOffsetChange={onOffsetChange} onPendingSelectionChange={onPendingSelectionChange} onDeferredSubmitChange={onSubmitDeferredSelection} onRequestReview={onRequestReview} cancelSelectionVersion={cancelSelectionVersion} />
      ) : null}

      {!isPreviouslyPublishedOffline || showLegacyOfflineCoverSlot ? <ul className="creator-workspace__media-list">
        {GUIDED_SESSION_MEDIA_SLOTS.filter((slot) => (!canReplaceLiveMedia || slot.id === 'cover') && (!isPreviouslyPublishedOffline || slot.id === 'cover') && !(canReplaceLiveCover && !showEditablePublishedCoverSlot(directUploadEnabled) && !isPreviouslyPublishedOffline && slot.id === 'cover')).map(
          (slot) => {
            const liveCover = canReplaceLiveCover && slot.id === 'cover';
            return (
              <GuidedSessionMediaSlot
                key={`${session.id}-${slot.id}`}
                slot={slot}
                session={session}
                disabled={liveCover ? !allowOffsetEdit : !isEditable}
                preserveCurrentCover={liveCover}
                allowRemove={!liveCover}
                directUploadEnabled={directUploadEnabled}
                onSessionUpdated={onSessionUpdated}
                onActivityChange={reportSlotActivity}
                onDeferredSelectionChange={onSlotDeferredSelectionChange}
                onSubmitDeferredSelection={onSubmitDeferredSelection}
                cancelDeferredSelectionVersion={cancelSelectionVersion}
              />
            );
          },
        )}
      </ul> : null}
    </section>
  );
}
