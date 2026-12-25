'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import {
  canPublishCreatorUpdatesAsInigo,
  hasCreatorUpdatesStudioAccess,
} from '@/lib/api/studioBootstrap';
import {
  createCreatorUpdate,
  getCreatorUpdate,
  parseCreatorUpdateApiFailure,
  patchCreatorUpdate,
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
  creatorUpdatePreviewDisplayName,
  creatorUpdatePreviewPhotoUrl,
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
import { creatorUpdateHref, studioHomeHref } from '@/lib/studio/studioAreas';
import { useStudioUnsavedFlag } from '@/hooks/useStudioUnsavedFlag';
import CreatorUpdatePreview from './CreatorUpdatePreview';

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
} as const satisfies Record<CreatorUpdateFormIssue, string>;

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
  const { user, getIdToken } = useAuth();
  const { status, enabled, creatorUpdates, creatorIdentity } = useStudioAccess();
  const allowed =
    status.state === 'connected' && hasCreatorUpdatesStudioAccess({ enabled, creatorUpdates });
  const officialAllowed = canPublishCreatorUpdatesAsInigo({ enabled, creatorUpdates });

  const [record, setRecord] = useState<CreatorUpdateRecord | null>(null);
  const [values, setValues] = useState<CreatorUpdateFormValues>(emptyCreatorUpdateForm);
  const [baseline, setBaseline] = useState<CreatorUpdateFormValues>(emptyCreatorUpdateForm);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreview, setPendingPreview] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [loading, setLoading] = useState(mode === 'edit');
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldIssues, setFieldIssues] = useState<CreatorUpdateFormIssue[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const lockRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const savedIdRef = useRef<number | null>(updateId ?? null);

  const dirty =
    !creatorUpdateFormsEqual(values, baseline) || pendingFile != null || removeImage;
  useStudioUnsavedFlag('creator-update-editor', dirty);
  const kindLocked = creatorUpdateKindLocked(record);
  const editable = mode === 'create' || record?.permittedActions.edit === true;
  const imageSrc = pendingPreview || (!removeImage ? record?.imageUrl ?? null : null);
  const officialPublisher = values.publisher === 'inigo';
  const publisherName = creatorUpdatePreviewDisplayName({
    official: officialPublisher,
    officialLabel: t('publisherInigo'),
    bootstrapName: creatorIdentity.publicDisplayName,
    authDisplayName: user?.displayName,
    authEmail: user?.email,
    fallback: t('previewPublisherFallback'),
  });
  const publisherPhotoUrl = creatorUpdatePreviewPhotoUrl({
    official: officialPublisher,
    bootstrapPhotoUrl: creatorIdentity.profileImageUrl,
    authPhotoUrl: user?.photoURL,
  });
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
      if (detail.publisherId && user && detail.createdById && detail.publisherId !== detail.createdById) {
        next.publisher = officialAllowed ? 'inigo' : 'self';
      }
      setValues(next);
      setBaseline(next);
      setPendingFile(null);
      setRemoveImage(false);
      setSubmitted(detail.status === 'pending_review');
    } catch (err) {
      setError(parseCreatorUpdateApiFailure(err).detail);
    } finally {
      setLoading(false);
    }
  }, [allowed, getIdToken, mode, officialAllowed, updateId, user]);

  useEffect(() => {
    void load();
  }, [load]);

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
    if (values.publisher === 'inigo') next.publisher = 'inigo';
    setValues(next);
    setBaseline(next);
    if (!keepPendingFile) setPendingFile(null);
    setRemoveImage(false);
  };

  const onFile = async (file: File | null) => {
    if (!file) return;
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
    setPendingFile(file);
    setRemoveImage(false);
    setError(null);
  };

  const persist = async (
    requireComplete: boolean,
    options?: { navigateOnCreate?: boolean },
  ): Promise<CreatorUpdateRecord | null> => {
    const issues = validateCreatorUpdateForm(values, { requireComplete });
    setFieldIssues(issues);
    if (issues.length > 0) {
      setError(t(ISSUE_KEYS[issues[0]!]));
      return null;
    }
    const token = await getIdToken();
    const accountId = user?.uid;
    let current = record;
    const createdNow = !current;
    const payload = buildCreatorUpdateWritePayload(values, {
      expectedUpdatedAt: current?.updatedAt,
      allowOfficialPublisher: officialAllowed && createdNow,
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
    if (pendingFile) {
      try {
        current = await uploadCreatorUpdateImage(token, current.id, pendingFile);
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

  const saveDraft = async () => {
    if (!allowed || !editable || lockRef.current) return;
    lockRef.current = true;
    setSaving(true);
    setError(null);
    try {
      await persist(false);
    } catch (err) {
      const failure = parseCreatorUpdateApiFailure(err);
      if (failure.reasonCode === 'concurrency_conflict') {
        setError(t('errorConcurrency'));
        await load();
      } else if (failure.field === 'promotion_ends_at') {
        setError(t('errorPromotionAfterExpiry'));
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
      if (failure.reasonCode === 'concurrency_conflict') {
        setError(t('errorConcurrency'));
        await load();
      } else if (failure.field === 'promotion_ends_at') {
        setError(t('errorPromotionAfterExpiry'));
      } else if (failure.reasonCode === 'kind_immutable') {
        setError(t('kindLocked'));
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

  const preview = useMemo(
    () => (
      <CreatorUpdatePreview
        publisherName={publisherName}
        publisherPhotoUrl={publisherPhotoUrl}
        kind={values.kind}
        title={values.title}
        body={values.body}
        imageSrc={imageSrc}
        externalUrl={values.externalUrl}
      />
    ),
    [imageSrc, publisherName, publisherPhotoUrl, values.body, values.externalUrl, values.kind, values.title],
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

      {loading ? <p className="studio-session-list__status">{t('loading')}</p> : null}

      {!loading ? (
        <div className="studio-update-editor__layout">
          <div className="studio-update-editor__form">
            <header className="studio-update-editor__header">
              <h1>{mode === 'create' ? t('createHeading') : t('editHeading')}</h1>
              <p>{t('createPrompt')}</p>
            </header>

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

            <div className="studio-update-editor__media">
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

            {officialAllowed && mode === 'create' ? (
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

            <div className="studio-update-editor__actions">
              {canSubmit ? (
                <button
                  type="button"
                  className="studio-form__submit"
                  disabled={busy}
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
    </div>
  );
}
