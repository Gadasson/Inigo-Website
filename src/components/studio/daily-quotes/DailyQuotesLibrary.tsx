'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchDailyQuotes,
  parseDailyQuotesApiFailure,
  type DailyQuoteMetaResponse,
  type DailyQuoteSummary,
} from '@/lib/api/studioDailyQuotes';
import {
  DAILY_QUOTE_PAGE_SIZE,
  DAILY_QUOTE_SEARCH_DEBOUNCE_MS,
  categoryDisplayLabel,
  libraryCompanionTranslationStatus,
  libraryStatus,
  libraryTranslationLanguages,
  quoteContentDirection,
  quoteDirectionFromText,
  truncateQuoteText,
  type DailyQuoteLibraryStatus,
} from '@/lib/studio/dailyQuotesEditor';
import { useStudioLocale } from '@/contexts/StudioIntlContext';

type Filters = {
  q: string;
  category: string;
  language: string;
  publication_state: string;
  is_active: string;
  pool_eligible: string;
  never_displayed: boolean;
};

const EMPTY_FILTERS: Filters = {
  q: '',
  category: '',
  language: '',
  publication_state: '',
  is_active: '',
  pool_eligible: '',
  never_displayed: false,
};

function statusClass(status: DailyQuoteLibraryStatus): string {
  if (status === 'draft' || status === 'publishedUnpublishedChanges') {
    return 'studio-dd-badge studio-dd-badge--draft';
  }
  if (status === 'publishedActive') return 'studio-dd-badge studio-dd-badge--published';
  if (status === 'inactive') return 'studio-dd-badge studio-dd-badge--cancelled';
  return 'studio-dd-badge studio-dd-badge--empty';
}

type Props = {
  meta: DailyQuoteMetaResponse | null;
};

export default function DailyQuotesLibrary({ meta }: Props) {
  const t = useTranslations('dailyQuotes');
  const { locale } = useStudioLocale();
  const { getIdToken } = useAuth();
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [debouncedQ, setDebouncedQ] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<DailyQuoteSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedQ(filters.q), DAILY_QUOTE_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [filters.q]);

  useEffect(() => {
    setPage(1);
  }, [
    debouncedQ,
    filters.category,
    filters.language,
    filters.publication_state,
    filters.is_active,
    filters.pool_eligible,
    filters.never_displayed,
  ]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getIdToken();
        const data = await fetchDailyQuotes(
          {
            page,
            page_size: DAILY_QUOTE_PAGE_SIZE,
            q: debouncedQ,
            category: filters.category || undefined,
            language: filters.language || undefined,
            publication_state: filters.publication_state || undefined,
            is_active: filters.is_active === '' ? undefined : filters.is_active === 'true',
            pool_eligible: filters.pool_eligible === '' ? undefined : filters.pool_eligible === 'true',
            never_displayed: filters.never_displayed || undefined,
          },
          token,
        );
        if (cancelled) return;
        setRows(data.results);
        setTotal(data.pagination.total_count);
        setHasNext(data.pagination.has_next);
      } catch (err) {
        if (!cancelled) {
          setRows([]);
          setError(parseDailyQuotesApiFailure(err).detail);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    page,
    debouncedQ,
    filters.category,
    filters.language,
    filters.publication_state,
    filters.is_active,
    filters.pool_eligible,
    filters.never_displayed,
    getIdToken,
    reloadKey,
  ]);

  const statusLabel = useMemo(
    () => (status: DailyQuoteLibraryStatus) => {
      switch (status) {
        case 'draft':
          return t('statusDraft');
        case 'publishedUnpublishedChanges':
          return t('statusUnpublishedChanges');
        case 'inactive':
          return t('statusInactive');
        case 'specialDateOnly':
          return t('statusSpecialOnly');
        default:
          return t('statusPublishedActive');
      }
    },
    [t],
  );

  const update = (patch: Partial<Filters>) => setFilters((current) => ({ ...current, ...patch }));

  return (
    <section className="studio-dq-library" aria-labelledby="daily-quotes-library-heading">
      <h2 id="daily-quotes-library-heading" className="visually-hidden">
        {t('tabLibrary')}
      </h2>
      <div className="studio-dq-filters">
        <label className="studio-form__field studio-dq-filters__search">
          <span>{t('searchLabel')}</span>
          <input
            type="search"
            value={filters.q}
            onChange={(event) => update({ q: event.target.value })}
            placeholder={t('searchPlaceholder')}
          />
        </label>
        <label className="studio-form__field">
          <span>{t('filterCategory')}</span>
          <select value={filters.category} onChange={(event) => update({ category: event.target.value })}>
            <option value="">{t('filterAny')}</option>
            {(meta?.categories ?? []).map((item) => (
              <option key={item.value} value={item.value}>
                {categoryDisplayLabel(item.value, locale, item.label)}
              </option>
            ))}
          </select>
        </label>
        <label className="studio-form__field">
          <span>{t('filterLanguage')}</span>
          <select value={filters.language} onChange={(event) => update({ language: event.target.value })}>
            <option value="">{t('filterAny')}</option>
            {(meta?.languages ?? []).map((item) => (
              <option key={item.code} value={item.code}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="studio-form__field">
          <span>{t('filterPublication')}</span>
          <select
            value={filters.publication_state}
            onChange={(event) => update({ publication_state: event.target.value })}
          >
            <option value="">{t('filterAny')}</option>
            <option value="draft">{t('statusDraft')}</option>
            <option value="published">{t('publicationPublished')}</option>
          </select>
        </label>
        <label className="studio-form__field">
          <span>{t('filterActive')}</span>
          <select value={filters.is_active} onChange={(event) => update({ is_active: event.target.value })}>
            <option value="">{t('filterAny')}</option>
            <option value="true">{t('filterActiveYes')}</option>
            <option value="false">{t('filterActiveNo')}</option>
          </select>
        </label>
        <label className="studio-form__field">
          <span>{t('filterPool')}</span>
          <select
            value={filters.pool_eligible}
            onChange={(event) => update({ pool_eligible: event.target.value })}
          >
            <option value="">{t('filterAny')}</option>
            <option value="true">{t('filterPoolYes')}</option>
            <option value="false">{t('filterPoolNo')}</option>
          </select>
        </label>
        <label className="studio-dd-filter">
          <input
            type="checkbox"
            checked={filters.never_displayed}
            onChange={(event) => update({ never_displayed: event.target.checked })}
          />
          <span>{t('filterNeverDisplayed')}</span>
        </label>
      </div>

      {loading ? <p className="studio-session-list__status">{t('loadingLibrary')}</p> : null}
      {error ? (
        <div className="studio-dd-empty">
          <p className="studio-dd-empty__title">{t('libraryErrorTitle')}</p>
          <p className="studio-dd-empty__body">{error}</p>
          <button type="button" className="studio-form__submit" onClick={() => setReloadKey((value) => value + 1)}>
            {t('retry')}
          </button>
        </div>
      ) : null}
      {!loading && !error && rows.length === 0 ? (
        <div className="studio-dd-empty">
          <p className="studio-dd-empty__title">{t('libraryEmptyTitle')}</p>
          <p className="studio-dd-empty__body">{t('libraryEmptyBody')}</p>
        </div>
      ) : null}
      {!loading && !error && rows.length > 0 ? (
        <ul className="studio-dq-quote-list">
          {rows.map((row) => {
            const status = libraryStatus(row);
            const languages = libraryTranslationLanguages(row);
            const companion = libraryCompanionTranslationStatus(row);
            return (
              <li key={row.id}>
                <Link href={`/studio/daily-quotes/${row.id}`} className="studio-dq-quote-row">
                  <div className="studio-dq-quote-row__main">
                    <p
                      className="studio-dq-quote-row__quote"
                      dir={quoteContentDirection(row.language)}
                      lang={row.language}
                    >
                      {truncateQuoteText(row.quote) || t('untitledQuote')}
                    </p>
                    <p className="studio-dq-quote-row__meta" dir={quoteDirectionFromText(row.author)}>
                      {row.author || t('unknownAuthor')}
                      {' · '}
                      {categoryDisplayLabel(
                        row.category,
                        locale,
                        meta?.categories.find((item) => item.value === row.category)?.label,
                      )}
                      {' · '}
                      {row.language}
                    </p>
                  </div>
                  <div className="studio-dq-quote-row__side">
                    <span className={statusClass(status)}>{statusLabel(status)}</span>
                    {companion ? (
                      <span className="studio-dq-quote-row__hint">
                        {companion.present
                          ? companion.language === 'he'
                            ? t('libraryHebrewPresent')
                            : t('libraryEnglishPresent')
                          : companion.language === 'he'
                            ? t('libraryHebrewMissing')
                            : t('libraryEnglishMissing')}
                      </span>
                    ) : languages ? (
                      <span className="studio-dq-quote-row__hint">
                        {languages.length
                          ? t('translationsAvailable', { languages: languages.join(', ') })
                          : t('translationsNone')}
                      </span>
                    ) : null}
                    <span className="studio-dq-quote-row__hint">
                      {row.last_displayed_date
                        ? t('lastDisplayed', { date: row.last_displayed_date })
                        : t('neverDisplayed')}
                    </span>
                    <span className="studio-dq-quote-row__hint">
                      {t('displayCount', { count: row.display_count })}
                    </span>
                    <span className="studio-dq-quote-row__hint">
                      {t('interactionCounts', {
                        blessings: row.total_bless_count,
                        comments: row.comment_count,
                      })}
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}

      {!loading && !error && (page > 1 || hasNext) ? (
        <div className="studio-dq-pagination">
          <button
            type="button"
            className="studio-form-page__secondary"
            disabled={page <= 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
          >
            {t('previousPage')}
          </button>
          <span>{t('pageStatus', { page, total })}</span>
          <button
            type="button"
            className="studio-form-page__secondary"
            disabled={!hasNext}
            onClick={() => setPage((value) => value + 1)}
          >
            {t('nextPage')}
          </button>
        </div>
      ) : null}
    </section>
  );
}
