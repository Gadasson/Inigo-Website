'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { useStudioLocale } from '@/contexts/StudioIntlContext';
import StudioConfirmDialog from '@/components/studio/StudioConfirmDialog';
import DailyQuotesPreview from '@/components/studio/daily-quotes/DailyQuotesPreview';
import DailyQuotesScheduleDialog from '@/components/studio/daily-quotes/DailyQuotesScheduleDialog';
import {
  activateDailyQuote,
  checkDailyQuoteDuplicates,
  createDailyQuote,
  deactivateDailyQuote,
  fetchDailyQuote,
  fetchDailyQuoteAuthors,
  fetchDailyQuotesMeta,
  fetchDailyQuotesToday,
  parseDailyQuotesApiFailure,
  publishDailyQuote,
  saveDailyQuoteDraft,
  discardDailyQuoteDraft,
  type DailyQuoteDetail,
  type DailyQuoteDuplicateWarnings,
  type DailyQuoteMetaResponse,
} from '@/lib/api/studioDailyQuotes';
import {
  DAILY_QUOTE_SEARCH_DEBOUNCE_MS,
  applyPrimaryLanguageChange,
  buildCreateBody,
  buildDraftSaveBody,
  buildFirstSaveDraftBody,
  canDiscardSavedDraft,
  canEditDailyQuotes,
  canPublishDailyQuoteEditor,
  canPublishDailyQuotes,
  canSaveDailyQuoteEditor,
  categoryDisplayLabel,
  companionTranslationLanguages,
  conflictingTranslationForLanguage,
  draftRevisionOf,
  editorStatus,
  emptyDailyQuoteForm,
  extraTranslationLanguages,
  formatPlacementDate,
  formHasErrors,
  formStateFromDetail,
  formStatesEqual,
  primaryLanguageCode,
  publishedQuoteSummary,
  publishedRevisionId,
  quoteContentDirection,
  quoteHasOpenDraft,
  scheduleBlockReason,
  validateDailyQuoteForm,
  withCompanionTranslationSlots,
  type DailyQuoteFormErrors,
  type DailyQuoteFormState,
  type DailyQuoteTranslationDraft,
} from '@/lib/studio/dailyQuotesEditor';
import { DAILY_QUOTES_HREF } from '@/lib/studio/studioAreas';
import DailyQuotesAssist from '@/components/studio/assistant/DailyQuotesAssist';
import { AssistEntrySlot } from '@/components/studio/assistant/AssistEntrySlot';
import { assistEditorIdentityKey } from '@/lib/studio/editorialAssistLifecycle';

type Props = {
  quoteId?: number;
};

function AutoGrowTextarea({
  value,
  disabled,
  dir,
  lang,
  onChange,
}: {
  value: string;
  disabled: boolean;
  dir: 'rtl' | 'ltr';
  lang?: string;
  onChange: (value: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.style.height = 'auto';
    node.style.height = `${Math.max(node.scrollHeight, 96)}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={4}
      value={value}
      disabled={disabled}
      dir={dir}
      lang={lang}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function CalendarIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2" y="3" width="12" height="11" rx="1.5" fill="none" stroke="currentColor" />
      <path d="M2 6.5h12M5 2v2.5M11 2v2.5" fill="none" stroke="currentColor" />
    </svg>
  );
}

export default function DailyQuotesEditor({ quoteId }: Props) {
  const t = useTranslations('dailyQuotes');
  const router = useRouter();
  const { locale } = useStudioLocale();
  const { getIdToken } = useAuth();
  const { dailyQuotes } = useStudioAccess();
  const canEdit = canEditDailyQuotes(dailyQuotes);
  const canPublish = canPublishDailyQuotes(dailyQuotes);
  const isNew = quoteId == null;

  const [meta, setMeta] = useState<DailyQuoteMetaResponse | null>(null);
  const [detail, setDetail] = useState<DailyQuoteDetail | null>(null);
  const [form, setForm] = useState<DailyQuoteFormState>(() =>
    withCompanionTranslationSlots(emptyDailyQuoteForm()),
  );
  const [baseline, setBaseline] = useState<DailyQuoteFormState>(() =>
    withCompanionTranslationSlots(emptyDailyQuoteForm()),
  );
  const [errors, setErrors] = useState<DailyQuoteFormErrors>({});
  const [authors, setAuthors] = useState<string[]>([]);
  const [duplicates, setDuplicates] = useState<DailyQuoteDuplicateWarnings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [today, setToday] = useState('');
  const [confirmKind, setConfirmKind] = useState<'deactivate' | 'activate' | 'discard' | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [pendingLanguage, setPendingLanguage] = useState<string | null>(null);

  const dirty = !formStatesEqual(form, baseline);
  const status = editorStatus({ isNew, dirty, detail });
  const fieldsDisabled = !canEdit || saving;
  const contentDir = quoteContentDirection(form.language);
  const publishedQuote = publishedQuoteSummary(detail);
  const scheduleBlock = isNew ? 'unpublished' : scheduleBlockReason(detail);
  const showSave = canSaveDailyQuoteEditor({ canEdit, isNew, dirty });
  const showPublish = canPublishDailyQuoteEditor({ canEdit, canPublish, isNew, dirty, detail });
  const showDiscard = canDiscardSavedDraft({ canEdit, detail });

  const load = useCallback(async () => {
    setError(null);
    try {
      const token = await getIdToken();
      const [metaPayload, todayPayload] = await Promise.all([
        fetchDailyQuotesMeta(token),
        fetchDailyQuotesToday(token),
      ]);
      setMeta(metaPayload);
      setToday(todayPayload.date);
      if (quoteId == null) {
        const empty = withCompanionTranslationSlots(emptyDailyQuoteForm());
        setForm(empty);
        setBaseline(empty);
        setDetail(null);
        return;
      }
      const next = await fetchDailyQuote(quoteId, token);
      const nextForm = formStateFromDetail(next);
      setDetail(next);
      setForm(nextForm);
      setBaseline(nextForm);
    } catch (err) {
      setError(parseDailyQuotesApiFailure(err).detail);
    } finally {
      setLoading(false);
    }
  }, [getIdToken, quoteId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      void (async () => {
        try {
          const token = await getIdToken();
          const data = await fetchDailyQuoteAuthors(form.author, token);
          setAuthors(data.results);
        } catch {
          setAuthors([]);
        }
      })();
    }, DAILY_QUOTE_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [form.author, getIdToken]);

  useEffect(() => {
    if (!form.quote.trim()) {
      setDuplicates(null);
      return;
    }
    const handle = window.setTimeout(() => {
      void (async () => {
        try {
          const token = await getIdToken();
          const data = await checkDailyQuoteDuplicates(
            { quote: form.quote, exclude_quote_id: quoteId },
            token,
          );
          setDuplicates(data);
        } catch {
          setDuplicates(null);
        }
      })();
    }, DAILY_QUOTE_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [form.quote, getIdToken, quoteId]);

  const updateForm = (patch: Partial<DailyQuoteFormState>) => {
    setForm((current) => ({ ...current, ...patch }));
    setNotice(null);
  };

  const updateTranslation = (index: number, patch: Partial<DailyQuoteTranslationDraft>) => {
    const translations = form.translations.map((row, rowIndex) =>
      rowIndex === index ? { ...row, ...patch } : row,
    );
    updateForm({ translations });
  };

  const knownErrorKeys = new Set([
    'quoteRequired',
    'quoteTooLong',
    'authorRequired',
    'authorTooLong',
    'categoryRequired',
    'languageRequired',
    'sourceTooLong',
    'translationLanguageRequired',
    'translationMatchesPrimary',
    'translationDuplicate',
    'translationQuoteRequired',
    'translationsInvalid',
  ]);
  const errorText = (key: string | undefined) => {
    if (!key) return null;
    return knownErrorKeys.has(key) ? t(key as 'quoteRequired') : key;
  };

  const persistDraft = async (): Promise<DailyQuoteDetail | null> => {
    const nextErrors = validateDailyQuoteForm(form, { forPublish: false });
    setErrors(nextErrors);
    if (formHasErrors(nextErrors)) return null;
    const token = await getIdToken();
    if (isNew) {
      const created = await createDailyQuote(buildCreateBody(form), token);
      return created;
    }
    if (quoteId == null || !detail) return null;
    if (quoteHasOpenDraft(detail)) {
      const expectedRevision = draftRevisionOf(detail);
      if (expectedRevision == null) {
        throw Object.assign(new Error(t('draftConflict')), { code: 'draft_conflict' });
      }
      return saveDailyQuoteDraft(quoteId, buildDraftSaveBody(form, expectedRevision), token);
    }
    const publishedId = publishedRevisionId(detail);
    if (publishedId == null) {
      throw Object.assign(new Error(t('draftConflict')), { code: 'draft_conflict' });
    }
    return saveDailyQuoteDraft(quoteId, buildFirstSaveDraftBody(form, publishedId), token);
  };

  const saveDraft = async () => {
    if (!canEdit) return;
    if (!isNew && !dirty) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await persistDraft();
      if (!saved) return;
      const nextForm = formStateFromDetail(saved);
      setDetail(saved);
      setForm(nextForm);
      setBaseline(nextForm);
      setNotice(t('draftSaved'));
      if (isNew) router.replace(`/studio/daily-quotes/${saved.id}`);
    } catch (err) {
      const localConflict =
        err instanceof Error && 'code' in err && (err as { code?: string }).code === 'draft_conflict';
      const failure = parseDailyQuotesApiFailure(err);
      if (localConflict || failure.code === 'draft_conflict') {
        setError(t('draftConflict'));
      } else {
        setError(failure.detail);
        if (
          failure.field === 'quote' ||
          failure.field === 'author' ||
          failure.field === 'category' ||
          failure.field === 'language' ||
          failure.field === 'source'
        ) {
          setErrors((current) => ({ ...current, [failure.field as 'quote']: failure.detail }));
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    if (!canPublish || quoteId == null) return;
    const nextErrors = validateDailyQuoteForm(form, { forPublish: true });
    setErrors(nextErrors);
    if (formHasErrors(nextErrors)) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    let savedBeforePublish: DailyQuoteDetail | null = null;
    try {
      let current = detail;
      if (canEdit && dirty) {
        const saved = await persistDraft();
        if (!saved) return;
        savedBeforePublish = saved;
        current = saved;
        const savedForm = formStateFromDetail(saved);
        setDetail(saved);
        setForm(savedForm);
        setBaseline(savedForm);
      }
      const expectedRevision = draftRevisionOf(current);
      if (!quoteHasOpenDraft(current) && current?.publication_state !== 'draft') {
        setError(t('savedButNotPublished'));
        return;
      }
      if (expectedRevision == null) {
        setError(t('draftConflict'));
        return;
      }
      const token = await getIdToken();
      const published = await publishDailyQuote(
        quoteId,
        { expected_revision: expectedRevision },
        token,
      );
      const nextForm = formStateFromDetail(published);
      setDetail(published);
      setForm(nextForm);
      setBaseline(nextForm);
      setNotice(t('publishedNotice'));
    } catch (err) {
      const localConflict =
        err instanceof Error && 'code' in err && (err as { code?: string }).code === 'draft_conflict';
      const failure = parseDailyQuotesApiFailure(err);
      if (savedBeforePublish) {
        setError(t('savedButNotPublished'));
      } else if (localConflict || failure.code === 'draft_conflict') {
        setError(t('draftConflict'));
      } else {
        setError(failure.detail);
      }
    } finally {
      setSaving(false);
    }
  };

  const runActiveChange = async () => {
    if (quoteId == null || !confirmKind) return;
    if (confirmKind !== 'discard' && !canPublish) return;
    if (confirmKind === 'discard' && !canEdit) return;
    setSaving(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (confirmKind === 'discard') {
        const expectedRevision = draftRevisionOf(detail);
        if (expectedRevision == null || !canDiscardSavedDraft({ canEdit, detail })) {
          setError(t('draftConflict'));
          setConfirmKind(null);
          return;
        }
        const next = await discardDailyQuoteDraft(quoteId, { expected_revision: expectedRevision }, token);
        const nextForm = formStateFromDetail({ ...next, draft: null });
        setDetail({ ...next, draft: null, has_open_draft: false, has_unpublished_changes: false });
        setForm(nextForm);
        setBaseline(nextForm);
        setNotice(t('discardDraftNotice'));
        setConfirmKind(null);
        return;
      }
      const next =
        confirmKind === 'deactivate'
          ? await deactivateDailyQuote(quoteId, token)
          : await activateDailyQuote(quoteId, token);
      setDetail(next);
      if (!dirty) {
        const nextForm = formStateFromDetail(next);
        setForm(nextForm);
        setBaseline(nextForm);
      }
      setNotice(confirmKind === 'deactivate' ? t('deactivatedNotice') : t('activatedNotice'));
      setConfirmKind(null);
    } catch (err) {
      const failure = parseDailyQuotesApiFailure(err);
      if (confirmKind === 'discard' && failure.code === 'draft_conflict') {
        setError(t('draftConflict'));
      } else {
        setError(failure.detail);
      }
    } finally {
      setSaving(false);
    }
  };

  const refreshPlacements = async () => {
    if (quoteId == null) return;
    const token = await getIdToken();
    const next = await fetchDailyQuote(quoteId, token);
    setDetail((current) =>
      current
        ? {
            ...current,
            upcoming_placements: next.upcoming_placements,
            is_active: next.is_active,
            publication_state: next.publication_state,
          }
        : next,
    );
  };

  const requestLanguageChange = (nextLanguage: string) => {
    if (conflictingTranslationForLanguage(form, nextLanguage)) {
      setPendingLanguage(nextLanguage);
      return;
    }
    updateForm(applyPrimaryLanguageChange(form, nextLanguage));
  };

  const goBack = () => {
    if (dirty && !window.confirm(t('unsavedLeaveConfirm'))) return;
    router.push(DAILY_QUOTES_HREF);
  };

  const cancelLocalEdits = () => {
    if (dirty) {
      setForm(baseline);
      setErrors({});
      setNotice(null);
      return;
    }
    goBack();
  };

  const statusBanner =
    status === 'localUnsaved'
      ? t('localUnsavedBanner')
      : status === 'savedDraft'
        ? t('savedDraftBanner')
        : status === 'newQuote'
          ? t('newQuoteBanner')
          : null;

  const extraLanguages = useMemo(
    () =>
      (meta?.languages ?? []).filter((item) => {
        const code = primaryLanguageCode(item.code);
        return (
          code !== primaryLanguageCode(form.language) &&
          !form.translations.some((row) => primaryLanguageCode(row.language) === code)
        );
      }),
    [form.language, form.translations, meta],
  );

  const companionCodes = companionTranslationLanguages(form.language);
  const extraRows = extraTranslationLanguages(form);

  const translationLabel = (language: string, kind: 'quote' | 'author') => {
    const code = primaryLanguageCode(language);
    if (code === 'he') return kind === 'quote' ? t('hebrewTranslation') : t('hebrewAuthor');
    if (code === 'en') return kind === 'quote' ? t('englishTranslation') : t('englishAuthor');
    return kind === 'quote' ? t('translationQuote') : t('translationAuthor');
  };

  if (loading) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-dd-page">
          <p className="studio-session-list__status">{t('loadingEditor')}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page studio-dq-page">
    <DailyQuotesAssist
      canEdit={canEdit}
      editorWritable={canEdit && !saving}
      form={form}
      baseline={baseline}
      editorIdentity={assistEditorIdentityKey({
        domain: 'daily_quotes',
        recordId: quoteId == null ? 'new' : `quote:${quoteId}`,
        sourceLanguage: primaryLanguageCode(form.language),
        destinationLanguage: primaryLanguageCode(form.language) === 'he' ? 'en' : 'he',
        versionId: String(detail?.draft?.revision_id ?? detail?.published?.revision_id ?? 'none'),
        revision: String(detail?.draft?.draft_revision ?? 'none'),
      })}
      duplicateQuotes={
        duplicates
          ? [...duplicates.exact, ...duplicates.similar].map((item) => item.quote)
          : []
      }
      applyForm={(next) => {
        setForm(next);
        setNotice(null);
      }}
    >
        <button type="button" className="studio-form-page__back" onClick={goBack}>
          <span className="studio-back-arrow" aria-hidden>
            ←
          </span>{' '}
          {t('backToLibrary')}
        </button>
        <header className="studio-dd-page-header">
          <div className="studio-dd-page-header__copy">
            <h1 className="studio-dd-page-header__title">
              {isNew ? t('createTitle') : t('editTitle')}
            </h1>
            {statusBanner ? <p className="studio-dd-page-header__lede">{statusBanner}</p> : null}
            {!canEdit ? <p className="studio-dd-page-header__lede">{t('readOnlyEditor')}</p> : null}
          </div>
        </header>

        {error ? (
          <div className="studio-dd-empty">
            <p className="studio-form__error">{error}</p>
            {!detail && !isNew ? (
              <button type="button" className="studio-form__submit" onClick={() => void load()}>
                {t('retry')}
              </button>
            ) : null}
          </div>
        ) : null}
        {notice ? <p className="studio-dd-notice">{notice}</p> : null}

        <div className="studio-dq-editor">
          <form
            className="studio-dq-editor__form"
            onSubmit={(event) => {
              event.preventDefault();
              void saveDraft();
            }}
          >
            <label className="studio-form__field">
              <span>{t('fieldQuote')}</span>
              <AutoGrowTextarea
                value={form.quote}
                disabled={fieldsDisabled}
                dir={contentDir}
                lang={form.language}
                onChange={(quote) => updateForm({ quote })}
              />
              {errors.quote ? <span className="studio-form__error">{errorText(errors.quote)}</span> : null}
            </label>
            <label className="studio-form__field">
              <span>{t('fieldAuthor')}</span>
              <input
                list="daily-quote-authors"
                value={form.author}
                disabled={fieldsDisabled}
                dir={contentDir}
                onChange={(event) => updateForm({ author: event.target.value })}
              />
              <datalist id="daily-quote-authors">
                {authors.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              {errors.author ? <span className="studio-form__error">{errorText(errors.author)}</span> : null}
            </label>
            <label className="studio-form__field">
              <span>{t('fieldLanguage')}</span>
              <select
                value={form.language}
                disabled={fieldsDisabled}
                onChange={(event) => requestLanguageChange(event.target.value)}
              >
                {(meta?.languages ?? [{ code: form.language, name: form.language }]).map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.name}
                  </option>
                ))}
              </select>
              {errors.language ? (
                <span className="studio-form__error">{errorText(errors.language)}</span>
              ) : null}
            </label>

            <section className="studio-dq-translations" aria-labelledby="daily-quotes-translations-heading">
              <h2 id="daily-quotes-translations-heading" className="studio-dq-preview__title">
                {t('translationsSection')}
              </h2>
              <p className="studio-dd-day__hint">{t('translationsHint')}</p>
              {companionCodes.map((language) => {
                const index = form.translations.findIndex(
                  (item) => primaryLanguageCode(item.language) === language,
                );
                if (index < 0) return null;
                const item = form.translations[index];
                return (
                  <div key={language} className="studio-dq-translation">
                    <label className="studio-form__field">
                      <span>{translationLabel(language, 'quote')}</span>
                      <AutoGrowTextarea
                        value={item.quote}
                        disabled={fieldsDisabled}
                        dir={quoteContentDirection(language)}
                        lang={language}
                        onChange={(quote) => updateTranslation(index, { quote })}
                      />
                      {errors.translationErrors?.[index]?.quote ? (
                        <span className="studio-form__error">
                          {errorText(errors.translationErrors[index]?.quote)}
                        </span>
                      ) : null}
                    </label>
                    <label className="studio-form__field">
                      <span>{translationLabel(language, 'author')}</span>
                      <input
                        value={item.author}
                        disabled={fieldsDisabled}
                        dir={quoteContentDirection(language)}
                        onChange={(event) => updateTranslation(index, { author: event.target.value })}
                      />
                    </label>
                    {canEdit && (item.quote.trim() || item.author.trim()) ? (
                      <button
                        type="button"
                        className="studio-form-page__secondary"
                        disabled={saving}
                        onClick={() => updateTranslation(index, { quote: '', author: '' })}
                      >
                        {t('removeTranslation')}
                      </button>
                    ) : null}
                  </div>
                );
              })}
              {extraRows.map((item) => {
                const index = form.translations.findIndex((row) => row === item);
                return (
                  <div key={`${item.language}-${index}`} className="studio-dq-translation">
                    <label className="studio-form__field">
                      <span>{t('translationLanguage')}</span>
                      <select
                        value={item.language}
                        disabled={fieldsDisabled}
                        onChange={(event) => updateTranslation(index, { language: event.target.value })}
                      >
                        <option value="">{t('chooseLanguage')}</option>
                        {(meta?.languages ?? [])
                          .filter((language) => {
                            const code = primaryLanguageCode(language.code);
                            if (code === primaryLanguageCode(form.language)) return false;
                            return !form.translations.some(
                              (row, rowIndex) =>
                                rowIndex !== index && primaryLanguageCode(row.language) === code,
                            );
                          })
                          .map((language) => (
                            <option key={language.code} value={language.code}>
                              {language.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="studio-form__field">
                      <span>{t('translationQuote')}</span>
                      <AutoGrowTextarea
                        value={item.quote}
                        disabled={fieldsDisabled}
                        dir={quoteContentDirection(item.language)}
                        lang={item.language}
                        onChange={(quote) => updateTranslation(index, { quote })}
                      />
                    </label>
                    <label className="studio-form__field">
                      <span>{t('translationAuthor')}</span>
                      <input
                        value={item.author}
                        disabled={fieldsDisabled}
                        dir={quoteContentDirection(item.language)}
                        onChange={(event) => updateTranslation(index, { author: event.target.value })}
                      />
                    </label>
                    {canEdit ? (
                      <button
                        type="button"
                        className="studio-form-page__secondary"
                        disabled={saving}
                        onClick={() =>
                          updateForm({
                            translations: form.translations.filter((_, rowIndex) => rowIndex !== index),
                          })
                        }
                      >
                        {t('removeTranslation')}
                      </button>
                    ) : null}
                  </div>
                );
              })}
              {canEdit ? (
                <button
                  type="button"
                  className="studio-form-page__secondary"
                  disabled={saving || extraLanguages.length === 0}
                  onClick={() =>
                    updateForm({
                      translations: [...form.translations, { language: extraLanguages[0]?.code ?? '', quote: '', author: '' }],
                    })
                  }
                >
                  {t('addTranslation')}
                </button>
              ) : null}
            </section>

            <label className="studio-form__field">
              <span>{t('fieldCategory')}</span>
              <select
                value={form.category}
                disabled={fieldsDisabled}
                onChange={(event) => updateForm({ category: event.target.value })}
              >
                {(meta?.categories ?? []).map((item) => (
                  <option key={item.value} value={item.value}>
                    {categoryDisplayLabel(item.value, locale, item.label)}
                  </option>
                ))}
              </select>
              {errors.category ? (
                <span className="studio-form__error">{errorText(errors.category)}</span>
              ) : null}
            </label>
            <label className="studio-form__field">
              <span>{t('fieldSource')}</span>
              <input
                value={form.source}
                disabled={fieldsDisabled}
                onChange={(event) => updateForm({ source: event.target.value })}
              />
              {errors.source ? <span className="studio-form__error">{errorText(errors.source)}</span> : null}
            </label>
            <label className="studio-dd-filter">
              <input
                type="checkbox"
                checked={form.pool_eligible}
                disabled={fieldsDisabled}
                onChange={(event) => updateForm({ pool_eligible: event.target.checked })}
              />
              <span>{t('fieldPoolEligible')}</span>
            </label>
            <p className="studio-dd-day__hint">{t('poolEligibleHint')}</p>

            {duplicates && (duplicates.exact.length > 0 || duplicates.similar.length > 0) ? (
              <div className="studio-form__error">
                <p>{t('duplicateWarning')}</p>
                <ul>
                  {[...duplicates.exact, ...duplicates.similar].slice(0, 5).map((item) => (
                    <li key={item.id}>
                      <Link href={`/studio/daily-quotes/${item.id}`}>{item.quote}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="studio-dd-actions">
              <AssistEntrySlot />
              {showSave ? (
                <button type="submit" className="studio-form__submit" disabled={saving}>
                  {saving ? t('saving') : t('saveDraft')}
                </button>
              ) : null}
              {showPublish ? (
                <button
                  type="button"
                  className="studio-form__submit"
                  disabled={saving}
                  onClick={() => void publish()}
                >
                  {saving ? t('saving') : t('publish')}
                </button>
              ) : null}
              <button
                type="button"
                className="studio-form-page__secondary"
                disabled={saving}
                onClick={cancelLocalEdits}
              >
                {dirty ? t('cancelLocalEdits') : t('cancel')}
              </button>
            </div>
          </form>

          <div className="studio-dq-editor__side">
            <DailyQuotesPreview form={form} />
            {(canPublish || showDiscard) && !isNew ? (
              <section className="studio-dq-manage">
                <h2 className="studio-dq-preview__title">{t('quoteManagement')}</h2>
                {canPublish ? (
                  <>
                    {scheduleBlock === 'unpublished' ? (
                      <p className="studio-dd-day__hint">{t('scheduleAfterPublish')}</p>
                    ) : null}
                    {scheduleBlock === 'inactive' ? (
                      <p className="studio-dd-day__hint">{t('schedulePublishedOnly')}</p>
                    ) : null}
                    {detail?.has_unpublished_changes || dirty ? (
                      <p className="studio-dd-day__hint">{t('scheduleUsesPublished')}</p>
                    ) : null}
                    {scheduleBlock == null ? (
                      <button
                        type="button"
                        className="studio-form-page__secondary studio-dq-schedule-btn"
                        disabled={saving}
                        onClick={() => setScheduleOpen(true)}
                      >
                        <CalendarIcon />
                        {t('scheduleShortcut')}
                      </button>
                    ) : null}
                    {detail?.upcoming_placements?.length ? (
                      <>
                        <p className="studio-dd-day__hint">{t('upcomingPlacements')}</p>
                        <ul className="studio-dq-manage__dates">
                          {detail.upcoming_placements.map((placement) => (
                            <li key={placement.id}>{formatPlacementDate(placement.placement_date, locale)}</li>
                          ))}
                        </ul>
                      </>
                    ) : null}
                    {detail?.publication_state === 'published' && detail.is_active ? (
                      <button
                        type="button"
                        className="studio-form-page__secondary"
                        disabled={saving}
                        onClick={() => setConfirmKind('deactivate')}
                      >
                        {t('deactivate')}
                      </button>
                    ) : null}
                    {detail?.publication_state === 'published' && !detail.is_active ? (
                      <button
                        type="button"
                        className="studio-form-page__secondary"
                        disabled={saving}
                        onClick={() => setConfirmKind('activate')}
                      >
                        {t('reactivate')}
                      </button>
                    ) : null}
                  </>
                ) : null}
                {showDiscard ? (
                  <button
                    type="button"
                    className="studio-form-page__secondary"
                    disabled={saving}
                    onClick={() => setConfirmKind('discard')}
                  >
                    {t('discardDraft')}
                  </button>
                ) : null}
              </section>
            ) : null}
          </div>
        </div>

      <DailyQuotesScheduleDialog
        open={scheduleOpen}
        today={today}
        initialQuote={publishedQuote}
        lockQuote
        unpublishedHint={
          detail?.has_unpublished_changes || dirty ? t('scheduleUsesPublished') : null
        }
        onClose={() => setScheduleOpen(false)}
        onSaved={() => {
          setScheduleOpen(false);
          setNotice(t('placementScheduled'));
          void refreshPlacements();
        }}
      />

      <StudioConfirmDialog
        open={confirmKind != null}
        title={
          confirmKind === 'discard'
            ? t('discardDraftTitle')
            : confirmKind === 'deactivate'
              ? t('deactivateTitle')
              : t('activateTitle')
        }
        message={
          confirmKind === 'discard'
            ? dirty
              ? t('discardDraftWithLocalEditsMessage')
              : t('discardDraftMessage')
            : confirmKind === 'deactivate'
              ? t('deactivateMessage')
              : t('activateMessage')
        }
        cancelLabel={t('cancel')}
        confirmLabel={
          confirmKind === 'discard'
            ? t('discardDraft')
            : confirmKind === 'deactivate'
              ? t('deactivate')
              : t('reactivate')
        }
        confirmBusy={saving}
        confirmBusyLabel={t('saving')}
        onCancel={() => setConfirmKind(null)}
        onConfirm={() => void runActiveChange()}
      />
      <StudioConfirmDialog
        open={pendingLanguage != null}
        title={t('languageChangeTitle')}
        message={t('languageChangeDiscardTranslation')}
        cancelLabel={t('cancel')}
        confirmLabel={t('languageChangeConfirm')}
        onCancel={() => setPendingLanguage(null)}
        onConfirm={() => {
          if (pendingLanguage) updateForm(applyPrimaryLanguageChange(form, pendingLanguage));
          setPendingLanguage(null);
        }}
      />
    </DailyQuotesAssist>
      </div>
    </main>
  );
}
