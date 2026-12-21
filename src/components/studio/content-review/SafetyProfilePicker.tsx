'use client';

import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioLocale } from '@/contexts/StudioIntlContext';
import {
  fetchSafetyProfiles,
  type SafetyProfileSummary,
} from '@/lib/api/studioContentReviewSafety';
import { parseContentReviewApiFailure } from '@/lib/api/studioContentReview';
import {
  SAFETY_PROFILE_PAGE_SIZE,
  SAFETY_SEARCH_DEBOUNCE_MS,
  profileTitle,
} from '@/lib/studio/safetyProfileEditor';

type Props = {
  open: boolean;
  assignedIds: number[];
  onClose: () => void;
  onSelect: (profile: SafetyProfileSummary) => void;
  onPreview: (profile: SafetyProfileSummary) => void;
  onClone: (profile: SafetyProfileSummary) => void;
  onCreateNew: () => void;
  canEditDrafts: boolean;
  canPreviewDrafts: boolean;
};

export default function SafetyProfilePicker({
  open,
  assignedIds,
  onClose,
  onSelect,
  onPreview,
  onClone,
  onCreateNew,
  canEditDrafts,
  canPreviewDrafts,
}: Props) {
  const t = useTranslations('contentReview');
  const locale = useLocale() === 'he' ? 'he' : 'en';
  const { locale: uiLocale } = useStudioLocale();
  const dir = uiLocale === 'he' ? 'rtl' : 'ltr';
  const { getIdToken } = useAuth();
  const titleId = useId();
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [lifecycle, setLifecycle] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<SafetyProfileSummary[]>([]);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedQ(q), SAFETY_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [q]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQ, lifecycle]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getIdToken();
        const data = await fetchSafetyProfiles(
          {
            q: debouncedQ || undefined,
            lifecycle: lifecycle || undefined,
            page,
            page_size: SAFETY_PROFILE_PAGE_SIZE,
          },
          token,
        );
        if (cancelled) return;
        setRows(data.results);
        setHasNext(data.pagination.has_next);
      } catch (err) {
        if (!cancelled) setError(parseContentReviewApiFailure(err).detail);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, debouncedQ, lifecycle, page, getIdToken]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className="studio-cr-dialog__backdrop" dir={dir} lang={uiLocale} onClick={onClose}>
      <div
        className="studio-cr-dialog studio-cr-dialog--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="studio-cr-dialog__header">
          <h2 id={titleId} className="studio-cr-dialog__title">
            {t('safety.pickerTitle')}
          </h2>
          <button type="button" className="studio-cr-dialog__close" onClick={onClose}>
            {t('safety.close')}
          </button>
        </header>

        <div className="studio-cr-dialog__toolbar studio-cr-filters--library">
          <label className="studio-form__field studio-cr-filters__search">
            <span>{t('filterSearch')}</span>
            <input
              type="search"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder={t('safety.pickerSearchPlaceholder')}
            />
          </label>
          <label className="studio-form__field">
            <span>{t('safety.lifecycleFilter')}</span>
            <select value={lifecycle} onChange={(event) => setLifecycle(event.target.value)}>
              <option value="">{t('safety.lifecycleAll')}</option>
              <option value="has_approved">{t('safety.lifecycleHasApproved')}</option>
              <option value="has_draft">{t('safety.lifecycleHasDraft')}</option>
              <option value="approved_only">{t('safety.lifecycleApprovedOnly')}</option>
              <option value="draft_only">{t('safety.lifecycleDraftOnly')}</option>
            </select>
          </label>
          {canEditDrafts ? (
            <button type="button" className="studio-form__submit" onClick={onCreateNew}>
              {t('safety.createNew')}
            </button>
          ) : null}
        </div>

        {loading ? <p role="status">{t('safety.loadingProfiles')}</p> : null}
        {error ? (
          <p className="studio-form__error" role="alert">
            {error}
          </p>
        ) : null}

        <ul className="studio-cr-picker-list">
          {rows.map((profile) => {
            const assigned = assignedIds.includes(profile.id);
            const selectable = profile.has_approved_version;
            return (
              <li key={profile.id} className="studio-cr-picker-row">
                <div className="studio-cr-picker-row__main">
                  <p className="studio-cr-picker-row__title">{profileTitle(profile, locale)}</p>
                  <p className="studio-cr-picker-row__meta">
                    {[
                      profile.has_approved_version ? t('safety.hasApproved') : t('safety.noApproved'),
                      profile.has_open_draft && canPreviewDrafts ? t('safety.hasDraft') : null,
                      assigned ? t('safety.alreadyAssigned') : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="studio-cr-picker-row__actions">
                  {selectable && !assigned ? (
                    <button type="button" className="studio-form__submit" onClick={() => onSelect(profile)}>
                      {t('safety.selectProfile')}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="studio-confirm-dialog__btn--secondary"
                    onClick={() => onPreview(profile)}
                  >
                    {t('safety.preview')}
                  </button>
                  {canEditDrafts ? (
                    <button
                      type="button"
                      className="studio-confirm-dialog__btn--secondary"
                      onClick={() => onClone(profile)}
                    >
                      {t('safety.cloneAndAdapt')}
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>

        {!loading && rows.length === 0 ? (
          <p className="studio-cr-empty-inline">{t('safety.noProfilesFound')}</p>
        ) : null}

        <div className="studio-cr-pagination">
          <button
            type="button"
            className="studio-confirm-dialog__btn--secondary"
            disabled={page <= 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
          >
            {t('prevPage')}
          </button>
          <span>{t('pageLabel', { page })}</span>
          <button
            type="button"
            className="studio-confirm-dialog__btn--secondary"
            disabled={!hasNext}
            onClick={() => setPage((value) => value + 1)}
          >
            {t('nextPage')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
