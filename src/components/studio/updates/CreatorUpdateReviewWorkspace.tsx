'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import {
  approveCreatorUpdateReview,
  endCreatorUpdateReviewPromotion,
  getCreatorUpdateReview,
  parseCreatorUpdateApiFailure,
  rejectCreatorUpdateReview,
  requestCreatorUpdateReviewChanges,
  withdrawCreatorUpdateReview,
} from '@/lib/api/studioCreatorUpdateReview';
import {
  creatorUpdatePendingLiveEdit,
  creatorUpdatePromotionDisplay,
  inclusiveDateFromExclusiveEnd,
} from '@/lib/studio/creatorUpdate';
import {
  CREATOR_UPDATE_REVIEW_FEEDBACK_MAX,
  creatorUpdateReviewChangedFields,
  creatorUpdateReviewPublicVersion,
  creatorUpdateReviewQueueHref,
  parseCreatorUpdateReviewSearchParams,
  validateCreatorUpdateReviewFeedback,
  type CreatorUpdateEditorialAction,
  type CreatorUpdateReviewRecord,
} from '@/lib/studio/creatorUpdateReview';
import { creatorUpdateVideoFailureMessageKey, formatCreatorUpdateVideoTime, type CreatorUpdateVideo } from '@/lib/studio/creatorUpdateVideo';
import { formatSessionDate } from '@/lib/studio/formatSessionDate';
import { useStudioUnsavedFlag } from '@/hooks/useStudioUnsavedFlag';
import { useCreatorUpdatePreviewRefresh } from '@/hooks/useCreatorUpdatePreviewRefresh';
import CreatorUpdatePreview from '@/components/studio/updates/CreatorUpdatePreview';
import CreatorUpdateReviewExternalLink from '@/components/studio/updates/CreatorUpdateReviewExternalLink';
import CreatorUpdateVideoPlayer from '@/components/studio/updates/CreatorUpdateVideoPlayer';
import StudioConfirmDialog from '@/components/studio/StudioConfirmDialog';

type ConfirmKind = 'reject' | 'withdraw' | 'end_promotion';

function FieldValue({
  label,
  value,
  changed,
}: {
  label: string;
  value: string;
  changed?: boolean;
}) {
  return (
    <div className={`studio-update-review__field${changed ? ' studio-update-review__field--changed' : ''}`}>
      <p className="studio-update-review__label">{label}</p>
      <p className="studio-update-review__value">{value}</p>
    </div>
  );
}

function ReviewImageAndLink({
  imageUrl,
  imageChanged,
  imageNone,
  video,
  videoSegment,
  url,
  urlChanged,
  linkHeading,
  removedUrlLabel,
  removedUrlValue,
}: {
  imageUrl: string | null;
  imageChanged?: boolean;
  imageNone: string;
  video?: CreatorUpdateVideo | null;
  videoSegment?: string | null;
  url: string | null;
  urlChanged?: boolean;
  linkHeading?: string;
  removedUrlLabel?: string;
  removedUrlValue?: string;
}) {
  const showVideo = !imageUrl && video != null;
  return (
    <>
      {imageUrl ? (
        <div
          className={`studio-update-review__image-frame${
            imageChanged ? ' studio-update-review__field--changed' : ''
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="studio-update-review__image" src={imageUrl} alt="" />
        </div>
      ) : null}
      {showVideo ? (
        <div
          className={`studio-update-review__image-frame studio-update-review__video-frame${
            imageChanged ? ' studio-update-review__field--changed' : ''
          }`}
        >
          <CreatorUpdateVideoPlayer video={video} />
          {videoSegment ? (
            <p className="studio-update-review__video-meta">
              <bdi dir="ltr">{videoSegment}</bdi>
            </p>
          ) : null}
        </div>
      ) : null}
      {url ? (
        <CreatorUpdateReviewExternalLink url={url} changed={urlChanged} heading={linkHeading} />
      ) : urlChanged && removedUrlLabel && removedUrlValue ? (
        <FieldValue label={removedUrlLabel} value={removedUrlValue} changed />
      ) : null}
      {imageUrl || showVideo ? null : (
        <p
          className={`studio-update-review__value${
            imageChanged ? ' studio-update-review__field--changed' : ''
          }`}
        >
          {imageNone}
        </p>
      )}
    </>
  );
}

export default function CreatorUpdateReviewWorkspace({ updateId }: { updateId: number }) {
  const t = useTranslations('updatesReview');
  const updatesT = useTranslations('updates');
  const locale = useLocale();
  const searchParams = useSearchParams();
  const { getIdToken } = useAuth();
  const queueQuery = useMemo(() => parseCreatorUpdateReviewSearchParams(searchParams), [searchParams]);
  const backHref = creatorUpdateReviewQueueHref(queueQuery);

  const [record, setRecord] = useState<CreatorUpdateReviewRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [feedbackIssue, setFeedbackIssue] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<CreatorUpdateEditorialAction | null>(null);
  const [confirmKind, setConfirmKind] = useState<ConfirmKind | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const previewRefresh = useCreatorUpdatePreviewRefresh({
    record,
    enabled: !loading && !busyAction && record?.id === updateId,
    fetchDetail: async (id, signal) => getCreatorUpdateReview(await getIdToken(), id, signal),
    setRecord,
  });
  const feedbackDirty = feedback.trim().length > 0;
  useStudioUnsavedFlag('creator-update-review', feedbackDirty && !busyAction);

  useEffect(() => {
    setFeedback('');
    setFeedbackIssue(null);
    setActionError(null);
  }, [updateId]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getIdToken();
        const next = await getCreatorUpdateReview(token, updateId);
        if (cancelled) return;
        setRecord(next);
        setFeedbackIssue(null);
        setActionError(null);
      } catch (caught) {
        if (cancelled) return;
        setRecord(null);
        setError(parseCreatorUpdateApiFailure(caught).detail || t('errorGeneric'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getIdToken, reloadKey, t, updateId]);

  const publicVersion = record ? creatorUpdateReviewPublicVersion(record) : null;
  const changed = record ? creatorUpdateReviewChangedFields(record) : null;
  const pendingLiveEdit = record ? creatorUpdatePendingLiveEdit(record) : false;
  const showProposed = Boolean(record) && (!publicVersion || pendingLiveEdit);
  const identityName = record?.publisherDisplayName || t('identityUnavailable');
  const identityPhoto = record?.publisherPhotoUrl ?? null;

  const dateLabel = (value: string | null | undefined) =>
    formatSessionDate(value ?? undefined, locale) || t('dateNone');

  const videoSegment = (video: CreatorUpdateVideo | null | undefined) => {
    if (!video || video.trimStartMs == null || video.trimEndMs == null) return null;
    if (video.trimEndMs <= video.trimStartMs) return null;
    return updatesT('videoSegmentSummary', {
      start: formatCreatorUpdateVideoTime(video.trimStartMs),
      end: formatCreatorUpdateVideoTime(video.trimEndMs),
      duration: formatCreatorUpdateVideoTime(video.trimEndMs - video.trimStartMs),
    });
  };

  const runAction = async (action: CreatorUpdateEditorialAction) => {
    if (!record || busyAction || record.permittedActions[action] !== true) return;
    if (action === 'request_changes' || action === 'reject') {
      const issue = validateCreatorUpdateReviewFeedback(feedback);
      if (issue) {
        setFeedbackIssue(issue === 'required' ? t('feedbackRequired') : t('feedbackTooLong'));
        return;
      }
    }
    setBusyAction(action);
    setActionError(null);
    setFeedbackIssue(null);
    try {
      const token = await getIdToken();
      let next: CreatorUpdateReviewRecord;
      if (action === 'approve') {
        next = await approveCreatorUpdateReview(token, record.id, record.updatedAt);
      } else if (action === 'request_changes') {
        next = await requestCreatorUpdateReviewChanges(
          token,
          record.id,
          feedback.trim(),
          record.updatedAt,
        );
      } else if (action === 'reject') {
        next = await rejectCreatorUpdateReview(token, record.id, feedback.trim(), record.updatedAt);
      } else if (action === 'withdraw') {
        next = await withdrawCreatorUpdateReview(token, record.id);
      } else {
        next = await endCreatorUpdateReviewPromotion(token, record.id);
      }
      setRecord(next);
      setFeedback('');
    } catch (caught) {
      const failure = parseCreatorUpdateApiFailure(caught);
      if (failure.reasonCode === 'concurrency_conflict' || failure.status === 409) {
        setActionError(t('errorConcurrency'));
        setReloadKey((value) => value + 1);
      } else if (failure.reasonCode === 'creator_update_video_disabled' || failure.reasonCode === 'creator_update_video_pilot_forbidden' || failure.reasonCode === 'creator_update_video_publication_restricted') {
        if (action === 'approve') setRecord(current => current && current.id === record.id ? { ...current, permittedActions: { ...current.permittedActions, approve: false } } : current);
        const key = creatorUpdateVideoFailureMessageKey(failure.reasonCode);
        setActionError(key ? updatesT(key) : t('errorGeneric'));
      } else if (failure.field === 'feedback') {
        setFeedbackIssue(t('feedbackRequired'));
      } else {
        setActionError(failure.detail || t('errorGeneric'));
      }
    } finally {
      setBusyAction(null);
      setConfirmKind(null);
    }
  };

  const requestAction = (action: CreatorUpdateEditorialAction) => {
    if (busyAction) return;
    if (action === 'reject' || action === 'withdraw' || action === 'end_promotion') {
      if (action === 'reject') {
        const issue = validateCreatorUpdateReviewFeedback(feedback);
        if (issue) {
          setFeedbackIssue(issue === 'required' ? t('feedbackRequired') : t('feedbackTooLong'));
          return;
        }
      }
      setConfirmKind(action);
      return;
    }
    void runAction(action);
  };

  const promotionText = (recordValue: CreatorUpdateReviewRecord) => {
    const display = creatorUpdatePromotionDisplay(recordValue);
    if (display.kind === 'none') return updatesT('promotionNone');
    if (display.kind === 'not_started') return updatesT('promotionNotStarted');
    if (display.kind === 'ended') return updatesT('promotionEnded');
    return updatesT('promotionRemaining', { count: display.days });
  };

  const confirmCopy = confirmKind
    ? {
        reject: {
          title: t('confirmRejectTitle'),
          message: t('confirmRejectBody'),
          action: t('actionReject'),
        },
        withdraw: {
          title: t('confirmWithdrawTitle'),
          message: t('confirmWithdrawBody'),
          action: t('actionWithdraw'),
        },
        end_promotion: {
          title: t('confirmEndPromotionTitle'),
          message: t('confirmEndPromotionBody'),
          action: t('actionEndPromotion'),
        },
      }[confirmKind]
    : null;

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page studio-update-review">
        <Link href={backHref} className="studio-form-page__back">
          <span className="studio-back-arrow" aria-hidden>
            ←
          </span>{' '}
          {t('backToQueue')}
        </Link>

        {previewRefresh.failure ? <div role="alert">
          <p>{updatesT(previewRefresh.failure === 'conflict' ? 'videoPreviewConflict' : 'videoPreviewRefreshFailed')}</p>
          {previewRefresh.failure === 'failed' ? <button type="button" disabled={previewRefresh.busy} onClick={() => void previewRefresh.refresh()}>{updatesT('videoRetry')}</button> : null}
        </div> : null}
        {loading ? (
          <p className="studio-session-list__status" role="status">
            {t('loadingDetail')}
          </p>
        ) : null}

        {!loading && error ? (
          <div className="studio-session-list__empty" role="alert">
            <p className="studio-session-list__empty-title">{t('errorTitle')}</p>
            <p className="studio-session-list__empty-text">{error}</p>
            <button
              type="button"
              className="studio-form__submit"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              {t('retry')}
            </button>
          </div>
        ) : null}

        {record && !loading ? (
          <div className="studio-update-review__layout">
            <div className="studio-update-review__main">
              <header className="studio-update-review__header">
                <div className="studio-update-review__identity">
                  {identityPhoto ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      className="studio-update-preview__avatar"
                      src={identityPhoto}
                      alt=""
                      width={36}
                      height={36}
                    />
                  ) : (
                    <span className="studio-update-preview__avatar studio-update-preview__avatar--empty" aria-hidden>
                      {record.publisherDisplayName?.trim().slice(0, 1) || '•'}
                    </span>
                  )}
                  <div>
                    <p className="studio-update-review__publisher">{identityName}</p>
                    <h1>{record.title.trim() || updatesT('untitled')}</h1>
                    <p className="studio-cr-queue__meta">
                      {record.kind === 'invitation' ? updatesT('kindInvitation') : updatesT('kindMessage')}
                    </p>
                    {record.createdByDisplayName ? (
                      <p className="studio-update-review__operator">
                        {t('createdByOperator', { name: record.createdByDisplayName })}
                      </p>
                    ) : null}
                  </div>
                </div>
                <p className="studio-update-review__status">
                  {pendingLiveEdit
                    ? updatesT('statusLivePending')
                    : updatesT(
                        `status_${record.status}` as
                          | 'status_draft'
                          | 'status_pending_review'
                          | 'status_changes_requested'
                          | 'status_rejected'
                          | 'status_published'
                          | 'status_withdrawn',
                      )}
                </p>
              </header>

              {pendingLiveEdit && publicVersion ? (
                <p className="studio-cr-live-note">{t('liveEditNote')}</p>
              ) : null}

              {record.reviewFeedback ? (
                <section className="studio-update-editor__feedback">
                  <h2>{updatesT('reviewFeedbackTitle')}</h2>
                  <p>{record.reviewFeedback}</p>
                </section>
              ) : null}

              {publicVersion ? (
                <section className="studio-update-review__version" aria-labelledby="studio-update-public-heading">
                  <h2 id="studio-update-public-heading">{t('publicVersionHeading')}</h2>
                  <FieldValue
                    label={updatesT('titleLabel')}
                    value={publicVersion.title.trim() || updatesT('untitled')}
                  />
                  <FieldValue label={updatesT('bodyLabel')} value={publicVersion.body} />
                  <ReviewImageAndLink
                    imageUrl={publicVersion.imageUrl}
                    imageNone={t('imageNone')}
                    video={publicVersion.video}
                    videoSegment={videoSegment(publicVersion.video)}
                    url={publicVersion.externalUrl}
                    linkHeading={t('approvedExternalLinkHeading')}
                  />
                  <FieldValue
                    label={updatesT('expiresLabel')}
                    value={dateLabel(publicVersion.expiresAt)}
                  />
                  {record.kind === 'invitation' ? (
                    <FieldValue
                      label={updatesT('promotionHeading')}
                      value={
                        inclusiveDateFromExclusiveEnd(publicVersion.promotionEndsAt) ||
                        dateLabel(publicVersion.promotionEndsAt)
                      }
                    />
                  ) : null}
                </section>
              ) : null}

              {showProposed ? (
                <section className="studio-update-review__version" aria-labelledby="studio-update-proposed-heading">
                  <h2 id="studio-update-proposed-heading">
                    {publicVersion ? t('proposedVersionHeading') : t('submissionHeading')}
                  </h2>
                  <FieldValue
                    label={updatesT('titleLabel')}
                    value={record.title.trim() || updatesT('untitled')}
                    changed={changed?.title}
                  />
                  <FieldValue label={updatesT('bodyLabel')} value={record.body} changed={changed?.body} />
                  <ReviewImageAndLink
                    imageUrl={record.imageUrl}
                    imageChanged={changed ? changed.image || changed.video : undefined}
                    imageNone={t('imageNone')}
                    video={record.video}
                    videoSegment={videoSegment(record.video)}
                    url={record.externalUrl}
                    urlChanged={changed?.url}
                    linkHeading={publicVersion ? t('proposedExternalLinkHeading') : undefined}
                    removedUrlLabel={publicVersion ? t('proposedExternalLinkHeading') : undefined}
                    removedUrlValue={t('urlNone')}
                  />
                  <FieldValue
                    label={updatesT('expiresLabel')}
                    value={dateLabel(record.expiresAt)}
                    changed={changed?.expires}
                  />
                  {record.kind === 'invitation' ? (
                    <>
                      <FieldValue
                        label={updatesT('promotionHeading')}
                        value={
                          inclusiveDateFromExclusiveEnd(record.promotionEndsAt) ||
                          dateLabel(record.promotionEndsAt)
                        }
                        changed={changed?.promotion}
                      />
                      <FieldValue label={t('promotionState')} value={promotionText(record)} />
                    </>
                  ) : null}
                  <FieldValue
                    label={t('publicationState')}
                    value={
                      record.publiclyAvailable
                        ? t('publicationLive')
                        : record.status === 'withdrawn'
                          ? t('publicationWithdrawn')
                          : record.publishedAt
                            ? t('publicationUnavailable')
                            : t('publicationNone')
                    }
                  />
                </section>
              ) : (
                <section className="studio-update-review__version">
                  <FieldValue
                    label={t('publicationState')}
                    value={
                      record.publiclyAvailable
                        ? t('publicationLive')
                        : record.status === 'withdrawn'
                          ? t('publicationWithdrawn')
                          : record.publishedAt
                            ? t('publicationUnavailable')
                            : t('publicationNone')
                    }
                  />
                  {record.kind === 'invitation' ? (
                    <FieldValue label={t('promotionState')} value={promotionText(record)} />
                  ) : null}
                </section>
              )}

              {(record.permittedActions.request_changes || record.permittedActions.reject) && (
                <label className="studio-form__field">
                  <span>{t('feedbackLabel')}</span>
                  <textarea
                    rows={4}
                    maxLength={CREATOR_UPDATE_REVIEW_FEEDBACK_MAX}
                    value={feedback}
                    onChange={(event) => {
                      setFeedback(event.target.value);
                      setFeedbackIssue(null);
                    }}
                    placeholder={t('feedbackPlaceholder')}
                  />
                  <span className="studio-update-editor__count">
                    {feedback.length}/{CREATOR_UPDATE_REVIEW_FEEDBACK_MAX}
                  </span>
                </label>
              )}
              {feedbackIssue ? (
                <p className="studio-form__error" role="alert">
                  {feedbackIssue}
                </p>
              ) : null}
              {actionError ? (
                <p className="studio-form__error" role="alert">
                  {actionError}
                </p>
              ) : null}

              {(record.permittedActions.withdraw || record.permittedActions.end_promotion) && (
                <p className="studio-update-review__note">{t('promotionVsWithdraw')}</p>
              )}

              <div className="studio-update-editor__actions">
                {record.permittedActions.approve ? (
                  <button
                    type="button"
                    className="studio-form__submit"
                    disabled={Boolean(busyAction)}
                    onClick={() => requestAction('approve')}
                  >
                    {busyAction === 'approve' ? t('approving') : t('actionApprove')}
                  </button>
                ) : null}
                {record.permittedActions.request_changes ? (
                  <button
                    type="button"
                    className="studio-update-editor__secondary"
                    disabled={Boolean(busyAction)}
                    onClick={() => requestAction('request_changes')}
                  >
                    {busyAction === 'request_changes' ? t('returning') : t('actionRequestChanges')}
                  </button>
                ) : null}
                {record.permittedActions.reject ? (
                  <button
                    type="button"
                    className="studio-update-editor__secondary"
                    disabled={Boolean(busyAction)}
                    onClick={() => requestAction('reject')}
                  >
                    {busyAction === 'reject' ? t('rejecting') : t('actionReject')}
                  </button>
                ) : null}
                {record.permittedActions.end_promotion ? (
                  <button
                    type="button"
                    className="studio-update-editor__secondary"
                    disabled={Boolean(busyAction)}
                    onClick={() => requestAction('end_promotion')}
                  >
                    {busyAction === 'end_promotion' ? t('endingPromotion') : t('actionEndPromotion')}
                  </button>
                ) : null}
                {record.permittedActions.withdraw ? (
                  <button
                    type="button"
                    className="studio-update-editor__secondary"
                    disabled={Boolean(busyAction)}
                    onClick={() => requestAction('withdraw')}
                  >
                    {busyAction === 'withdraw' ? t('withdrawing') : t('actionWithdraw')}
                  </button>
                ) : null}
              </div>
            </div>

            <div className="studio-update-review__previews">
              {publicVersion ? (
                <div>
                  <p className="studio-update-review__preview-label">{t('publicPreviewHeading')}</p>
                  <CreatorUpdatePreview
                    publisherName={identityName}
                    publisherPhotoUrl={identityPhoto}
                    kind={record.kind}
                    title={publicVersion.title}
                    body={publicVersion.body}
                    imageSrc={publicVersion.imageUrl}
                    externalUrl={publicVersion.externalUrl ?? ''}
                    video={publicVersion.video}
                  />
                </div>
              ) : null}
              {showProposed ? (
                <div>
                  <p className="studio-update-review__preview-label">
                    {publicVersion ? t('proposedPreviewHeading') : t('submissionPreviewHeading')}
                  </p>
                  <CreatorUpdatePreview
                    publisherName={identityName}
                    publisherPhotoUrl={identityPhoto}
                    kind={record.kind}
                    title={record.title}
                    body={record.body}
                    imageSrc={record.imageUrl}
                    externalUrl={record.externalUrl ?? ''}
                    video={record.video}
                  />
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        <StudioConfirmDialog
          open={Boolean(confirmCopy)}
          title={confirmCopy?.title ?? ''}
          message={confirmCopy?.message ?? ''}
          cancelLabel={updatesT('cancel')}
          confirmLabel={confirmCopy?.action ?? ''}
          confirmBusy={Boolean(busyAction)}
          onCancel={() => {
            if (!busyAction) setConfirmKind(null);
          }}
          onConfirm={() => {
            if (confirmKind) void runAction(confirmKind);
          }}
        />
      </div>
    </main>
  );
}
