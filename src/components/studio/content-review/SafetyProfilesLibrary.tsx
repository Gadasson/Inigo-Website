'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import SafetyProfileEditorDialog from '@/components/studio/content-review/SafetyProfileEditorDialog';
import StudioOverflowMenu from '@/components/studio/StudioOverflowMenu';
import {
  fetchSafetyProfiles,
  type SafetyProfileSummary,
} from '@/lib/api/studioContentReviewSafety';
import { parseContentReviewApiFailure } from '@/lib/api/studioContentReview';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import {
  SAFETY_PROFILE_PAGE_SIZE,
  SAFETY_SEARCH_DEBOUNCE_MS,
  profileTitle,
  safetyUsageMessageKey,
} from '@/lib/studio/safetyProfileEditor';
import {
  canApproveSafetyProfiles,
  canEditSafetyDrafts,
} from '@/lib/studio/contentReviewEditor';
import { CONTENT_MANAGEMENT_HREF, safetyProfileHref } from '@/lib/studio/studioAreas';

export default function SafetyProfilesLibrary() {
  const t = useTranslations('contentReview');
  const locale = useLocale() === 'he' ? 'he' : 'en';
  const { getIdToken } = useAuth();
  const { contentReview } = useStudioAccess();
  const canEdit = canEditSafetyDrafts(contentReview);
  const canApprove = canApproveSafetyProfiles(contentReview);
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [lifecycle, setLifecycle] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<SafetyProfileSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<'create' | 'clone' | 'edit-draft' | 'new-version'>(
    'create',
  );
  const [editorProfileId, setEditorProfileId] = useState<number | null>(null);

  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedQ(q), SAFETY_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [q]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQ, lifecycle]);

  useEffect(() => {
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
        setTotal(data.pagination.total_count);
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
  }, [debouncedQ, lifecycle, page, getIdToken, reloadKey]);

  function openEditor(
    mode: 'create' | 'clone' | 'edit-draft' | 'new-version',
    profileId: number | null,
  ) {
    setEditorMode(mode);
    setEditorProfileId(profileId);
    setEditorOpen(true);
  }

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page studio-cr-page">
        <header className="studio-dd-page-header">
          <div className="studio-dd-page-header__copy">
            <div className="studio-dd-page-header__title-row">
              <h1 className="studio-dd-page-header__title">{t('safety.libraryTitle')}</h1>
            </div>
            <p className="studio-dd-page-header__lede">{t('safety.libraryLede')}</p>
          </div>
          <Link href={CONTENT_MANAGEMENT_HREF} className="studio-form-page__back">
            <span className="studio-back-arrow" aria-hidden>
              ←
            </span>{' '}
            {t('backToStudio')}
          </Link>
        </header>

        <section className="studio-cr-filters studio-cr-filters--library" aria-label={t('filtersAria')}>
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
          {canEdit ? (
            <button
              type="button"
              className="studio-form__submit studio-cr-filters__cta"
              onClick={() => openEditor('create', null)}
            >
              {t('safety.createNew')}
            </button>
          ) : null}
        </section>

        {loading ? <p role="status">{t('safety.loadingProfiles')}</p> : null}
        {error ? (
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

        {!loading && !error ? (
          <>
            <p className="studio-cr-queue__count">{t('safety.profileCount', { count: total })}</p>
            <ul className="studio-sp-list">
              {rows.map((profile) => {
                const usageKey = safetyUsageMessageKey(profile.usage.total_active_assignments);
                const menuItems = [
                  canEdit
                    ? {
                        id: 'clone',
                        label: t('safety.cloneAndAdapt'),
                        onSelect: () => openEditor('clone', profile.id),
                      }
                    : null,
                  canEdit && profile.has_open_draft
                    ? {
                        id: 'continue-draft',
                        label: t('safety.continueDraft'),
                        onSelect: () => openEditor('edit-draft', profile.id),
                      }
                    : null,
                  canEdit && profile.has_approved_version && !profile.has_open_draft
                    ? {
                        id: 'new-version',
                        label: t('safety.createNewVersion'),
                        onSelect: () => openEditor('new-version', profile.id),
                      }
                    : null,
                ].filter((item): item is NonNullable<typeof item> => item != null);

                return (
                  <li key={profile.id}>
                    <article className="studio-sp-row">
                      <div className="studio-sp-row__main">
                        <div className="studio-sp-row__title-row">
                          <h2 className="studio-sp-row__title">{profileTitle(profile, locale)}</h2>
                          {profile.has_approved_version ? (
                            <span className="studio-dd-badge studio-dd-badge--published">
                              {t('safety.hasApproved')}
                            </span>
                          ) : (
                            <span className="studio-dd-badge studio-dd-badge--draft">
                              {t('safety.noApproved')}
                            </span>
                          )}
                          {profile.has_open_draft ? (
                            <span className="studio-dd-badge studio-dd-badge--draft">
                              {t('safety.hasDraft')}
                            </span>
                          ) : null}
                        </div>
                        <p className="studio-sp-row__meta">
                          {usageKey === 'usageNone'
                            ? t('safety.usageNone')
                            : t('safety.usageCount', {
                                count: profile.usage.total_active_assignments,
                              })}
                        </p>
                      </div>
                      <div className="studio-sp-row__actions">
                        <Link href={safetyProfileHref(profile.id)} className="studio-form__submit">
                          {t('safety.openProfile')}
                        </Link>
                        <StudioOverflowMenu
                          label={t('safety.moreActions', { title: profileTitle(profile, locale) })}
                          items={menuItems}
                        />
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>
            {rows.length === 0 ? (
              <div className="studio-session-list__empty">
                <p className="studio-session-list__empty-title">{t('safety.noProfilesFound')}</p>
              </div>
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
          </>
        ) : null}
      </div>

      <SafetyProfileEditorDialog
        open={editorOpen}
        mode={editorMode}
        profileId={editorProfileId}
        canApprove={canApprove}
        canAttachToSession={false}
        onClose={() => setEditorOpen(false)}
        onSaved={() => {
          setEditorOpen(false);
          setReloadKey((value) => value + 1);
        }}
      />
    </main>
  );
}
