'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import {
  canCreateCreatorUpdatesOnBehalf,
  canPublishCreatorUpdatesAsInigo,
  creatorUpdateVideoConfigFrom,
  hasCreatorUpdatesStudioAccess,
} from '@/lib/api/studioBootstrap';
import {
  createCreatorUpdate,
  getCreatorUpdate,
  parseCreatorUpdateApiFailure,
  patchCreatorUpdate,
  retryCreatorUpdateVideo,
  submitCreatorUpdate,
  uploadCreatorUpdateImage,
} from '@/lib/api/studioCreatorUpdates';
import { creatorUpdateListCache } from '@/lib/studio/creatorUpdateCache';
import {
  CREATOR_UPDATE_BODY_MAX,
  CREATOR_UPDATE_TITLE_MAX,
  buildCreatorUpdateWritePayload,
  creatorUpdateFormsEqual,
  creatorUpdateImageAccept,
  creatorUpdateKindLocked,
  creatorUpdateEditorPreviewIdentity,
  creatorUpdateFailureMessageKey,
  defaultCreatorUpdatePublisher,
  emptyCreatorUpdateForm,
  formFromCreatorUpdate,
  isValidHttpsUrl,
  validateCreatorUpdateForm,
  validateCreatorUpdateImageMeta,
  type CreatorUpdateFormIssue,
  type CreatorUpdateFormValues,
  type CreatorUpdateKind,
  type CreatorUpdateRecord,
} from '@/lib/studio/creatorUpdate';
import {
  creatorUpdateVideoAccept,
  creatorUpdateVideoFailureMessageKey,
  formatCreatorUpdateVideoLimitDuration,
  formatCreatorUpdateVideoLimitSize,
  mergeCreatorUpdateMediaRefresh,
} from '@/lib/studio/creatorUpdateVideo';
import { creatorUpdateHref, studioHomeHref } from '@/lib/studio/studioAreas';
import { useStudioUnsavedFlag } from '@/hooks/useStudioUnsavedFlag';
import {
  useCreatorUpdateVideoAuthoring,
  type CreatorUpdateVideoErrorCode,
} from '@/hooks/useCreatorUpdateVideoAuthoring';
import { useCreatorUpdateVideoStatusRefresh } from '@/hooks/useCreatorUpdateVideoStatusRefresh';
import CreatorUpdateMediaSection from './CreatorUpdateMediaSection';
import CreatorUpdatePreview from './CreatorUpdatePreview';
import { useCreatorUpdatePreviewRefresh } from '@/hooks/useCreatorUpdatePreviewRefresh';
import CreatorUpdatePublisherSelector from './CreatorUpdatePublisherSelector';
import CreatorUpdateVideoTrimDialog from './CreatorUpdateVideoTrimDialog';

type Props = {
  mode: 'create' | 'edit';
  updateId?: number;
};

const ISSUE_KEYS = {
  titleRequired: 'errorTitleRequired',
  titleTooLong: 'errorTitleTooLong',
  bodyRequired: 'errorBodyRequired',
  bodyTooLong: 'errorBodyTooLong',
  urlInvalid: 'errorUrlInvalid',
  expiresDateMissing: 'errorExpiresDateMissing',
  expiresDateInvalid: 'errorExpiresDateInvalid',
  expiresDatePast: 'errorExpiresDatePast',
  kindRequired: 'errorKindRequired',
  publisherRequired: 'errorPublisherRequired',
} as const satisfies Record<CreatorUpdateFormIssue, string>;

function needsOnBehalfPublisher(
  record: CreatorUpdateRecord | null,
  onBehalfAllowed: boolean,
  publisher: CreatorUpdateFormValues['publisher'],
): boolean {
  return !record && onBehalfAllowed && publisher !== 'self' && publisher !== 'inigo';
}

const VIDEO_ERROR_KEYS = {
  type: 'videoErrorType',
  empty: 'videoErrorEmpty',
  tooLarge: 'videoErrorTooLarge',
  sourceTooLong: 'videoErrorSourceTooLong',
  sourceTooShort: 'videoErrorSourceTooShort',
  draftRequired: 'videoErrorDraftRequired',
  videoUnavailable: 'videoErrorUnavailable',
  uploadGone: 'videoErrorUploadGone',
} as const satisfies Record<CreatorUpdateVideoErrorCode, string>;

async function readImageSize(file: File): Promise<{ width: number; height: number } | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return null;
  }
}

export default function CreatorUpdateEditor({ mode, updateId }: Props) {
  const router = useRouter();
  const t = useTranslations('updates');
  const locale = useLocale();
  const { user, getIdToken } = useAuth();
  const { status, enabled, creatorUpdates, creatorIdentity } = useStudioAccess();
  const allowed =
    status.state === 'connected' && hasCreatorUpdatesStudioAccess({ enabled, creatorUpdates });
  const officialAllowed = canPublishCreatorUpdatesAsInigo({ enabled, creatorUpdates });
  const onBehalfAllowed = canCreateCreatorUpdatesOnBehalf({ enabled, creatorUpdates });
  const personalAllowed = creatorUpdates.canCreate === true;
  const [videoDeniedFor, setVideoDeniedFor] = useState<string | null>(null);
  const baseVideoConfig = creatorUpdateVideoConfigFrom({ enabled, creatorUpdates });
  const videoConfig = { ...baseVideoConfig, enabled: baseVideoConfig.enabled && videoDeniedFor !== user?.uid };

  const [record, setRecord] = useState<CreatorUpdateRecord | null>(null);
  const [values, setValues] = useState<CreatorUpdateFormValues>(() => ({
    ...emptyCreatorUpdateForm(),
    publisher: defaultCreatorUpdatePublisher(personalAllowed),
  }));
  const [baseline, setBaseline] = useState<CreatorUpdateFormValues>(() => ({
    ...emptyCreatorUpdateForm(),
    publisher: defaultCreatorUpdatePublisher(personalAllowed),
  }));
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreview, setPendingPreview] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [removeVideo, setRemoveVideo] = useState(false);
  const [retryingProcessing, setRetryingProcessing] = useState(false);
  const [loading, setLoading] = useState(mode === 'edit');
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldIssues, setFieldIssues] = useState<CreatorUpdateFormIssue[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const lockRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const savedIdRef = useRef<number | null>(updateId ?? null);
  const recordRef = useRef<CreatorUpdateRecord | null>(null);
  recordRef.current = record;

  const kindLocked = creatorUpdateKindLocked(record);
  const editable = mode === 'create' || record?.permittedActions.edit === true;
  const imageSrc = pendingPreview || (!removeImage ? record?.imageUrl ?? null : null);
  const serverVideo = record?.video ?? null;
  const videoAllowed =
    videoConfig.enabled &&
    editable &&
    (record ? record.permittedActions.upload_video === true : mode === 'create');
  const imageAllowed = mode !== 'edit' || record?.permittedActions.upload_image !== false;

  const applyMediaRecord = useCallback((next: CreatorUpdateRecord) => {
    savedIdRef.current = next.id;
    setRecord((current) =>
      current && current.id === next.id ? mergeCreatorUpdateMediaRefresh(current, next) : next,
    );
  }, []);

  const video = useCreatorUpdateVideoAuthoring({
    config: videoConfig,
    onPermissionDenied: () => setVideoDeniedFor(user?.uid ?? null),
    record,
    getIdToken,
    ensureRecord: (options) => ensureRecordForVideo(options),
    onRecord: applyMediaRecord,
    onAttached: (next) => onVideoAttached(next),
    hasExistingMedia: () =>
      pendingFile != null ||
      (record?.imageUrl != null && !removeImage) ||
      (record?.video != null && !removeVideo),
    onVideoConfirmed: () => {
      setPendingFile(null);
      setRemoveImage(false);
      setRemoveVideo(false);
    },
  });
  const previewRefresh = useCreatorUpdatePreviewRefresh({
    record,
    enabled: !removeVideo && !pendingFile && !video.active && (mode !== 'edit' || record?.id === updateId),
    fetchDetail: async (id, signal) => getCreatorUpdate(await getIdToken(), id, signal),
    setRecord,
  });
  const videoStatus = useCreatorUpdateVideoStatusRefresh({
    updateId: record?.id ?? null,
    videoStatus: removeVideo ? null : serverVideo?.status,
    getIdToken,
    onRecord: applyMediaRecord,
  });

  const dirty =
    !creatorUpdateFormsEqual(values, baseline) ||
    pendingFile != null ||
    removeImage ||
    removeVideo ||
    video.active;
  useStudioUnsavedFlag('creator-update-editor', dirty);

  const previewIdentity = creatorUpdateEditorPreviewIdentity({
    record,
    publisher: values.publisher,
    selectedName: values.publisherDisplayName,
    selectedAvatarUrl: values.publisherAvatarUrl,
    officialLabel: t('publisherInigo'),
    bootstrapName: creatorIdentity.publicDisplayName,
    bootstrapPhotoUrl: creatorIdentity.profileImageUrl,
    authDisplayName: user?.displayName,
    authEmail: user?.email,
    authPhotoUrl: user?.photoURL,
    fallback: personalAllowed ? t('previewPublisherFallback') : t('publisherUnknown'),
  });
  const publisherName = previewIdentity.name;
  const publisherPhotoUrl = previewIdentity.photoUrl;
  const publisherLocked = record != null;
  const validExternalUrl = isValidHttpsUrl(values.externalUrl) ? values.externalUrl.trim() : null;

  const load = useCallback(async () => {
    if (mode !== 'edit' || !updateId || !allowed) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const detail = await getCreatorUpdate(token, updateId);
      savedIdRef.current = detail.id;
      setRecord(detail);
      const next = formFromCreatorUpdate(detail);
      setValues(next);
      setBaseline(next);
      setPendingFile(null);
      setRemoveImage(false);
      setRemoveVideo(false);
      setSubmitted(detail.status === 'pending_review');
    } catch (err) {
      const failure = parseCreatorUpdateApiFailure(err);
      const messageKey = creatorUpdateFailureMessageKey(failure.reasonCode);
      setError(messageKey ? t(messageKey) : failure.detail);
    } finally {
      setLoading(false);
    }
  }, [allowed, getIdToken, mode, t, updateId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (mode !== 'create' || record) return;
    const nextPublisher = defaultCreatorUpdatePublisher(personalAllowed);
    setValues((current) => {
      if (current.publisher === 'self' && nextPublisher == null) {
        return { ...current, publisher: null };
      }
      if (current.publisher == null && nextPublisher === 'self') {
        return { ...current, publisher: 'self' };
      }
      return current;
    });
    setBaseline((current) => {
      if (current.publisher === 'self' && nextPublisher == null) {
        return { ...current, publisher: null };
      }
      if (current.publisher == null && nextPublisher === 'self') {
        return { ...current, publisher: 'self' };
      }
      return current;
    });
  }, [mode, personalAllowed, record]);

  useEffect(() => {
    if (!pendingFile) {
      setPendingPreview(null);
      return;
    }
    const url = URL.createObjectURL(pendingFile);
    setPendingPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingFile]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const confirmLeave = () => {
    if (!dirty) return true;
    return window.confirm(t('unsavedLeaveConfirm'));
  };

  const patchValues = (patch: Partial<CreatorUpdateFormValues>) => {
    setValues((current) => {
      const next = { ...current, ...patch };
      if (record) {
        next.publisher = current.publisher;
        next.publisherUserId = current.publisherUserId;
        next.publisherDisplayName = current.publisherDisplayName;
        next.publisherAvatarUrl = current.publisherAvatarUrl;
      }
      if (next.kind !== 'invitation') {
        next.relevanceMode = 'open';
      } else if (patch.kind === 'invitation' && next.expiresDate.trim()) {
        next.relevanceMode = 'until_date';
      }
      if (next.kind === 'invitation' && next.relevanceMode === 'open') {
        next.expiresDate = '';
      }
      return next;
    });
    setFieldIssues([]);
    setError(null);
  };

  const onKind = (kind: CreatorUpdateKind) => {
    if (kindLocked || !editable) return;
    patchValues({ kind });
  };

  const applySavedRecord = (current: CreatorUpdateRecord, keepPendingFile = false) => {
    savedIdRef.current = current.id;
    setRecord(current);
    const next = formFromCreatorUpdate(current);
    setValues(next);
    setBaseline(next);
    if (!keepPendingFile) setPendingFile(null);
    setRemoveImage(false);
    setRemoveVideo(false);
  };

  const onFile = async (file: File | null) => {
    if (!file) return;
    video.clearError();
    const size = await readImageSize(file);
    const issue = validateCreatorUpdateImageMeta({
      mimeType: file.type,
      sizeBytes: file.size,
      width: size?.width,
      height: size?.height,
    });
    if (issue) {
      setError(t('errorImageInvalid'));
      return;
    }
    // A local video is not attached yet, so choosing an image simply drops it.
    if (video.active) video.discard();
    setPendingFile(file);
    setRemoveImage(false);
    setRemoveVideo(false);
    setError(null);
  };

  const persist = async (
    requireComplete: boolean,
    options?: { navigateOnCreate?: boolean; skipPendingImage?: boolean },
  ): Promise<CreatorUpdateRecord | null> => {
    const issues = validateCreatorUpdateForm(values, {
      requireComplete,
      requirePublisher: needsOnBehalfPublisher(record, onBehalfAllowed, values.publisher),
    });
    setFieldIssues(issues);
    if (issues.length > 0) {
      setError(t(ISSUE_KEYS[issues[0]!]));
      return null;
    }
    if (!record && (values.publisher == null || values.publisher === 'self') && !personalAllowed) {
      setError(t('errorPublisherRequired'));
      return null;
    }
    if (!record && values.publisher === 'inigo' && !officialAllowed) {
      setError(t('errorInigoUnavailable'));
      return null;
    }
    if (!record && values.publisher === 'on_behalf' && !onBehalfAllowed) {
      setError(t('errorOnBehalfForbidden'));
      return null;
    }
    const token = await getIdToken();
    const accountId = user?.uid;
    let current = record;
    const createdNow = !current;
    const payload = buildCreatorUpdateWritePayload(values, {
      expectedUpdatedAt: current?.updatedAt,
      allowOfficialPublisher: officialAllowed && createdNow,
      allowOnBehalfPublisher: onBehalfAllowed && createdNow,
      record: current,
    });
    if (!current) {
      current = await createCreatorUpdate(token, payload);
      savedIdRef.current = current.id;
      setRecord(current);
    } else if (!creatorUpdateFormsEqual(values, baseline)) {
      current = await patchCreatorUpdate(token, current.id, {
        ...payload,
        expected_updated_at: current.updatedAt,
      });
    }
    if (current && removeImage && !pendingFile) {
      current = await patchCreatorUpdate(token, current.id, {
        image: null,
        expected_updated_at: current.updatedAt,
      });
    }
    if (current && removeVideo && current.video) {
      current = await patchCreatorUpdate(token, current.id, {
        video: null,
        expected_updated_at: current.updatedAt,
      });
    }
    const uploadImage = options?.skipPendingImage ? null : pendingFile;
    if (uploadImage) {
      try {
        // The server clears any working video when an image is attached.
        current = await uploadCreatorUpdateImage(token, current.id, uploadImage);
      } catch (err) {
        applySavedRecord(current, true);
        if (accountId) creatorUpdateListCache.invalidateAccount(accountId);
        throw err;
      }
    }
    applySavedRecord(current);
    if (accountId) creatorUpdateListCache.invalidateAccount(accountId);
    if (createdNow && options?.navigateOnCreate !== false) {
      router.replace(creatorUpdateHref(current.id));
    }
    return current;
  };

  /** A video needs a saved draft. New updates are created without leaving the editor. */
  const ensureRecordForVideo = async (options: {
    skipPendingImage: boolean;
  }): Promise<CreatorUpdateRecord | null> => {
    if (recordRef.current) return recordRef.current;
    if (!allowed || !editable || lockRef.current) return null;
    lockRef.current = true;
    setSaving(true);
    try {
      const created = await persist(false, {
        navigateOnCreate: false,
        skipPendingImage: options.skipPendingImage,
      });
      if (created) {
        recordRef.current = created;
        // Keep this mounted editor (and its upload) while making the URL reopenable.
        window.history.replaceState(null, '', creatorUpdateHref(created.id));
      }
      return created;
    } finally {
      lockRef.current = false;
      setSaving(false);
    }
  };

  /** The server clears the working image when a video is attached. */
  const onVideoAttached = (next: CreatorUpdateRecord) => {
    applyMediaRecord(next);
    setRemoveImage(false);
    if (user?.uid) creatorUpdateListCache.invalidateAccount(user.uid);
  };

  const retryVideoProcessing = async () => {
    const current = recordRef.current;
    if (!current || retryingProcessing || current.permittedActions.retry_video !== true) return;
    setRetryingProcessing(true);
    setError(null);
    try {
      const token = await getIdToken();
      applyMediaRecord(await retryCreatorUpdateVideo(token, current.id));
    } catch (err) {
      const failure = parseCreatorUpdateApiFailure(err);
      setError(describeVideoFailure(failure.reasonCode) ?? (failure.detail || t('errorGeneric')));
      if (failure.status === 403) setRecord(value => value && value.id === current.id ? { ...value, permittedActions: { ...value.permittedActions, retry_video: false } } : value);
      if (failure.reasonCode === 'video_source_expired' || failure.reasonCode === 'video_retry_unavailable') {
        // The server no longer offers a retry; show its current video state.
        try {
          applyMediaRecord(await getCreatorUpdate(await getIdToken(), current.id));
        } catch {
          // Keep the message; the next load refreshes the video.
        }
      }
    } finally {
      setRetryingProcessing(false);
    }
  };

  const saveDraft = async () => {
    if (!allowed || !editable || lockRef.current) return;
    lockRef.current = true;
    setSaving(true);
    setError(null);
    try {
      await persist(false);
    } catch (err) {
      const failure = parseCreatorUpdateApiFailure(err);
      const mapped = creatorUpdateFailureMessageKey(failure.reasonCode);
      if (failure.reasonCode === 'concurrency_conflict') {
        setError(t('errorConcurrency'));
        await load();
      } else if (creatorUpdateVideoFailureMessageKey(failure.reasonCode)) {
        setError(describeVideoFailure(failure.reasonCode));
      } else if (failure.field === 'promotion_ends_at') {
        setError(t('errorPromotionAfterExpiry'));
      } else if (mapped) {
        setError(t(mapped));
      } else {
        setError(failure.detail || t('errorGeneric'));
      }
    } finally {
      lockRef.current = false;
      setSaving(false);
    }
  };

  const submit = async () => {
    if (!allowed || lockRef.current) return;
    if (record && record.permittedActions.submit !== true) return;
    if (videoBlocksSubmit) {
      setError(t('videoSubmitBlocked'));
      return;
    }
    lockRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const saved = await persist(true, { navigateOnCreate: false });
      if (!saved) return;
      const token = await getIdToken();
      const submittedRecord = await submitCreatorUpdate(token, saved.id, saved.updatedAt);
      applySavedRecord(submittedRecord);
      setSubmitted(true);
      if (user?.uid) creatorUpdateListCache.invalidateAccount(user.uid);
      if (mode === 'create') router.replace(creatorUpdateHref(submittedRecord.id));
    } catch (err) {
      const failure = parseCreatorUpdateApiFailure(err);
      const mapped = creatorUpdateFailureMessageKey(failure.reasonCode);
      if (failure.reasonCode === 'concurrency_conflict') {
        setError(t('errorConcurrency'));
        await load();
      } else if (creatorUpdateVideoFailureMessageKey(failure.reasonCode)) {
        setError(describeVideoFailure(failure.reasonCode));
      } else if (failure.field === 'promotion_ends_at') {
        setError(t('errorPromotionAfterExpiry'));
      } else if (failure.reasonCode === 'kind_immutable') {
        setError(t('kindLocked'));
      } else if (mapped) {
        setError(t(mapped));
      } else {
        setError(failure.detail || t('errorGeneric'));
      }
      if (mode === 'create' && savedIdRef.current && !pendingFile) {
        router.replace(creatorUpdateHref(savedIdRef.current));
      }
    } finally {
      lockRef.current = false;
      setSubmitting(false);
    }
  };

  const busy = saving || submitting;
  const canSubmit =
    editable &&
    (mode === 'create' || record?.permittedActions.submit === true) &&
    record?.status !== 'pending_review';

  const issueFor = (issue: CreatorUpdateFormIssue) => fieldIssues.includes(issue);

  const imageReplacesVideo = pendingFile != null && serverVideo != null && !removeVideo;
  const effectiveVideo = removeVideo || imageReplacesVideo ? null : serverVideo;
  const localVideo = video.local;
  const showMediaSection = videoConfig.enabled || serverVideo != null || video.recovered != null || video.local != null;
  const mediaHelper = t('mediaHelper', {
    duration: formatCreatorUpdateVideoLimitDuration(videoConfig.maxDurationSeconds, locale),
    size: formatCreatorUpdateVideoLimitSize(videoConfig.maxUploadBytes),
  });
  const describeVideoFailure = (reason: string | null) => {
    const key = creatorUpdateVideoFailureMessageKey(reason);
    return key
      ? t(key, {
          size: formatCreatorUpdateVideoLimitSize(videoConfig.maxUploadBytes),
          duration: formatCreatorUpdateVideoLimitDuration(videoConfig.maxSourceDurationSeconds, locale),
        })
      : null;
  };
  const videoErrorText = video.error
    ? t(VIDEO_ERROR_KEYS[video.error], {
        size: formatCreatorUpdateVideoLimitSize(videoConfig.maxUploadBytes),
        duration: formatCreatorUpdateVideoLimitDuration(videoConfig.maxSourceDurationSeconds, locale),
      })
    : null;
  /** Submission waits for an attached, processed video. */
  const videoBlocksSubmit =
    localVideo != null || video.recovered != null || (effectiveVideo != null && effectiveVideo.status !== 'ready');

  const previewImageSrc = localVideo?.confirmed ? null : imageSrc;
  const previewVideo = previewImageSrc ? null : effectiveVideo;
  const previewPosterFallback = localVideo?.thumbnailUrl ?? video.processingThumbUrl;
  const preview = useMemo(
    () => (
      <CreatorUpdatePreview
        publisherName={publisherName}
        publisherPhotoUrl={publisherPhotoUrl}
        kind={values.kind}
        title={values.title}
        body={values.body}
        imageSrc={previewImageSrc}
        externalUrl={values.externalUrl}
        video={localVideo ? null : previewVideo}
        videoPosterFallback={previewPosterFallback}
        videoPending={localVideo != null && localVideo.confirmed}
      />
    ),
    [
      previewImageSrc,
      localVideo,
      previewPosterFallback,
      previewVideo,
      publisherName,
      publisherPhotoUrl,
      values.body,
      values.externalUrl,
      values.kind,
      values.title,
    ],
  );

  if (!allowed) return null;

  return (
    <div className="studio-update-editor">
      <div className="studio-update-editor__top">
        <Link
          href={studioHomeHref('updates')}
          className="studio-form-page__back"
          onClick={(event) => {
            if (!confirmLeave()) event.preventDefault();
          }}
        >
          <span className="studio-back-arrow" aria-hidden>
            ←
          </span>{' '}
          {t('backToUpdates')}
        </Link>
      </div>

      {previewRefresh.failure ? <div role="alert">
        <p>{t(previewRefresh.failure === 'conflict' ? 'videoPreviewConflict' : 'videoPreviewRefreshFailed')}</p>
        {previewRefresh.failure === 'failed' ? <button type="button" disabled={previewRefresh.busy} onClick={() => void previewRefresh.refresh()}>{t('videoRetry')}</button> : null}
      </div> : null}
      {loading ? <p className="studio-session-list__status">{t('loading')}</p> : null}

      {!loading ? (
        <div className="studio-update-editor__layout">
          <div className="studio-update-editor__form">
            <header className="studio-update-editor__header">
              <h1>{mode === 'create' ? t('createHeading') : t('editHeading')}</h1>
              <p>{t('createPrompt')}</p>
            </header>

            {onBehalfAllowed ? (
              <CreatorUpdatePublisherSelector
                values={values}
                record={record}
                locked={publisherLocked}
                disabled={busy || !editable}
                allowSelf={personalAllowed}
                allowInigo={officialAllowed}
                onChange={patchValues}
              />
            ) : null}

            {record?.reviewFeedback ? (
              <div className="studio-update-editor__feedback" role="status">
                <p className="studio-update-editor__feedback-title">{t('reviewFeedbackTitle')}</p>
                <p>{record.reviewFeedback}</p>
              </div>
            ) : null}

            {submitted ? (
              <div className="studio-update-editor__confirm" role="status">
                <p>{t('submitConfirmTitle')}</p>
                <p>{t('submitConfirmBody')}</p>
              </div>
            ) : null}

            <fieldset className="studio-update-kind" disabled={!editable || kindLocked || busy}>
              <legend>{t('kindLegend')}</legend>
              <div className="studio-update-kind__options">
                <button
                  type="button"
                  className={`studio-update-kind__btn${
                    values.kind === 'invitation' ? ' studio-update-kind__btn--active' : ''
                  }`}
                  aria-pressed={values.kind === 'invitation'}
                  onClick={() => onKind('invitation')}
                >
                  {values.kind === 'invitation' ? '✓ ' : ''}
                  {t('kindInvitation')}
                </button>
                <button
                  type="button"
                  className={`studio-update-kind__btn${
                    values.kind === 'community_message' ? ' studio-update-kind__btn--active' : ''
                  }`}
                  aria-pressed={values.kind === 'community_message'}
                  onClick={() => onKind('community_message')}
                >
                  {values.kind === 'community_message' ? '✓ ' : ''}
                  {t('kindMessage')}
                </button>
              </div>
              <p className="studio-form__field-lede">
                {values.kind === 'invitation' ? t('kindInvitationHelp') : t('kindMessageHelp')}
              </p>
              {kindLocked ? <p className="studio-form__field-lede">{t('kindLocked')}</p> : null}
            </fieldset>

            <label className="studio-form__field">
              <span>{t('titleLabel')}</span>
              <input
                type="text"
                maxLength={CREATOR_UPDATE_TITLE_MAX}
                value={values.title}
                disabled={!editable || busy}
                aria-invalid={issueFor('titleRequired') || issueFor('titleTooLong')}
                onChange={(event) => patchValues({ title: event.target.value })}
              />
              <span className="studio-update-editor__count">
                {values.title.length}/{CREATOR_UPDATE_TITLE_MAX}
              </span>
            </label>

            <label className="studio-form__field">
              <span>{t('bodyLabel')}</span>
              <textarea
                rows={5}
                maxLength={CREATOR_UPDATE_BODY_MAX}
                value={values.body}
                disabled={!editable || busy}
                aria-invalid={issueFor('bodyRequired') || issueFor('bodyTooLong')}
                onChange={(event) => patchValues({ body: event.target.value })}
              />
              <span className="studio-update-editor__count">
                {values.body.length}/{CREATOR_UPDATE_BODY_MAX}
              </span>
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept={creatorUpdateImageAccept()}
              hidden
              onChange={(event) => {
                void onFile(event.target.files?.[0] ?? null);
                event.target.value = '';
              }}
            />
            {showMediaSection ? (
              <>
                <input
                  ref={videoInputRef}
                  type="file"
                  accept={creatorUpdateVideoAccept()}
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    event.target.value = '';
                    setError(null);
                    void video.selectFile(file);
                  }}
                />
                <CreatorUpdateMediaSection
                  editable={editable}
                  busy={busy}
                  imageAllowed={imageAllowed}
                  videoAllowed={videoAllowed}
                  helperText={videoConfig.enabled ? mediaHelper : ''}
                  imageSrc={imageSrc}
                  imageReplacesVideo={imageReplacesVideo}
                  serverVideo={serverVideo}
                  removeVideoStaged={removeVideo}
                  local={localVideo}
                  processingThumbUrl={video.processingThumbUrl}
                  recovered={video.recovered}
                  recoveryBusy={video.recoveryBusy}
                  recoveryFailed={video.recoveryFailed}
                  statusExhausted={videoStatus.exhausted}
                  statusChecking={videoStatus.checking}
                  errorText={videoErrorText}
                  onPickImage={() => fileInputRef.current?.click()}
                  onPickVideo={() => videoInputRef.current?.click()}
                  onRemoveImage={() => {
                    setPendingFile(null);
                    setRemoveImage(Boolean(record?.imageUrl));
                  }}
                  removeVideoAllowed={record?.permittedActions.remove_video === true}
                  retryProcessingAllowed={
                    serverVideo?.retryable === true && record?.permittedActions.retry_video === true
                  }
                  retryingProcessing={retryingProcessing}
                  describeFailure={describeVideoFailure}
                  onRetryProcessing={() => void retryVideoProcessing()}
                  onRemoveVideo={() => setRemoveVideo(true)}
                  onUndoRemoveVideo={() => setRemoveVideo(false)}
                  onCancelLocal={video.discard}
                  onRetryLocal={video.retry}
                  onEditLocal={video.openDialog}
                  onCheckStatus={videoStatus.checkNow}
                  onRetryRecovered={() => void video.retryRecovered()}
                  onDismissRecovered={video.dismissRecovered}
                />
              </>
            ) : (
              <div className="studio-update-editor__media">
                <div className="studio-update-editor__image-actions">
                  <button
                    type="button"
                    className="studio-update-editor__chip"
                    disabled={!editable || busy || record?.permittedActions.upload_image === false && mode === 'edit'}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {imageSrc ? t('replaceImage') : t('addImage')}
                  </button>
                  {imageSrc ? (
                    <button
                      type="button"
                      className="studio-update-editor__chip"
                      disabled={!editable || busy}
                      onClick={() => {
                        setPendingFile(null);
                        setRemoveImage(Boolean(record?.imageUrl));
                      }}
                    >
                      {t('removeImage')}
                    </button>
                  ) : null}
                </div>
              </div>
            )}

            <label className="studio-form__field studio-update-editor__link-field">
              <span>{t('externalUrlLabel')}</span>
              <input
                type="url"
                dir="ltr"
                inputMode="url"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder={t('externalUrlPlaceholder')}
                value={values.externalUrl}
                disabled={!editable || busy}
                aria-invalid={issueFor('urlInvalid')}
                onChange={(event) => patchValues({ externalUrl: event.target.value })}
              />
              {validExternalUrl ? (
                <a
                  className="studio-update-editor__test-link"
                  href={validExternalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t('testLink')}
                </a>
              ) : null}
            </label>

            {values.kind === 'invitation' ? (
              <section className="studio-update-promotion" aria-labelledby="studio-update-relevance-heading">
                <h2 id="studio-update-relevance-heading">{t('relevanceHeading')}</h2>
                <div
                  className="studio-update-relevance"
                  role="radiogroup"
                  aria-labelledby="studio-update-relevance-heading"
                >
                  <button
                    type="button"
                    role="radio"
                    className={`studio-update-relevance__option${
                      values.relevanceMode === 'open' ? ' studio-update-relevance__option--active' : ''
                    }`}
                    aria-checked={values.relevanceMode === 'open'}
                    disabled={!editable || busy}
                    onClick={() => patchValues({ relevanceMode: 'open', expiresDate: '' })}
                  >
                    <span className="studio-update-relevance__title">
                      {values.relevanceMode === 'open' ? '✓ ' : ''}
                      {t('relevanceOpen')}
                    </span>
                    <span className="studio-form__field-lede">{t('relevanceOpenHelp')}</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    className={`studio-update-relevance__option${
                      values.relevanceMode === 'until_date' ? ' studio-update-relevance__option--active' : ''
                    }`}
                    aria-checked={values.relevanceMode === 'until_date'}
                    disabled={!editable || busy}
                    onClick={() => patchValues({ relevanceMode: 'until_date' })}
                  >
                    <span className="studio-update-relevance__title">
                      {values.relevanceMode === 'until_date' ? '✓ ' : ''}
                      {t('relevanceUntil')}
                    </span>
                    <span className="studio-form__field-lede">{t('relevanceUntilHelp')}</span>
                  </button>
                </div>
                {values.relevanceMode === 'until_date' ? (
                  <label className="studio-form__field">
                    <span>{t('relevanceDateLabel')}</span>
                    <input
                      type="date"
                      dir="ltr"
                      value={values.expiresDate}
                      disabled={!editable || busy}
                      aria-invalid={
                        issueFor('expiresDateMissing') ||
                        issueFor('expiresDateInvalid') ||
                        issueFor('expiresDatePast')
                      }
                      onChange={(event) => patchValues({ expiresDate: event.target.value })}
                    />
                  </label>
                ) : null}
              </section>
            ) : (
              <section className="studio-update-promotion" aria-labelledby="studio-update-message-expiry-heading">
                <h2 id="studio-update-message-expiry-heading">{t('messageExpiresHeading')}</h2>
                <label className="studio-form__field">
                  <span>{t('messageExpiresLabel')}</span>
                  <input
                    type="date"
                    dir="ltr"
                    value={values.expiresDate}
                    disabled={!editable || busy}
                    aria-invalid={issueFor('expiresDateInvalid') || issueFor('expiresDatePast')}
                    onChange={(event) => patchValues({ expiresDate: event.target.value })}
                  />
                </label>
                <p className="studio-form__field-lede">{t('messageExpiresHelp')}</p>
              </section>
            )}

            {officialAllowed && !onBehalfAllowed && mode === 'create' && !record ? (
              <details className="studio-update-advanced">
                <summary>{t('additionalOptions')}</summary>
                <fieldset className="studio-update-publisher">
                  <legend>{t('publisherLegend')}</legend>
                  <label>
                    <input
                      type="radio"
                      name="publisher"
                      checked={values.publisher === 'self'}
                      disabled={busy}
                      onChange={() => patchValues({ publisher: 'self' })}
                    />
                    {t('publisherSelf')}
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="publisher"
                      checked={values.publisher === 'inigo'}
                      disabled={busy}
                      onChange={() => patchValues({ publisher: 'inigo' })}
                    />
                    {t('publisherInigo')}
                  </label>
                </fieldset>
              </details>
            ) : null}

            {error ? (
              <p className="studio-form__error" role="alert">
                {error}
              </p>
            ) : null}

            {canSubmit && videoBlocksSubmit ? (
              <p className="studio-form__field-lede studio-update-editor__submit-hint" role="status">
                {t('videoSubmitBlocked')}
              </p>
            ) : null}

            <div className="studio-update-editor__actions">
              {canSubmit ? (
                <button
                  type="button"
                  className="studio-form__submit"
                  disabled={busy || videoBlocksSubmit}
                  onClick={() => void submit()}
                >
                  {submitting ? t('submitting') : t('submitAction')}
                </button>
              ) : null}
              {editable ? (
                <button
                  type="button"
                  className="studio-update-editor__secondary"
                  disabled={busy || !dirty}
                  onClick={() => void saveDraft()}
                >
                  {saving ? t('saving') : t('saveDraft')}
                </button>
              ) : null}
            </div>
          </div>

          <div className="studio-update-editor__preview-desktop">{preview}</div>
        </div>
      ) : null}

      <div className="studio-update-editor__preview-mobile">
        <button
          type="button"
          className="studio-update-editor__preview-toggle"
          aria-expanded={previewOpen}
          aria-controls="studio-update-preview-mobile"
          onClick={() => setPreviewOpen((open) => !open)}
        >
          {t('previewHeading')}
        </button>
        {previewOpen ? <div id="studio-update-preview-mobile">{preview}</div> : null}
      </div>

      {video.dialogOpen && localVideo ? (
        <CreatorUpdateVideoTrimDialog
          objectUrl={localVideo.objectUrl}
          meta={localVideo.meta}
          maxDurationSeconds={videoConfig.maxDurationSeconds}
          initialSelection={localVideo.selection}
          initialCover={localVideo.cover}
          onCancel={video.cancelDialog}
          onConfirm={video.confirmDialog}
        />
      ) : null}
    </div>
  );
}
