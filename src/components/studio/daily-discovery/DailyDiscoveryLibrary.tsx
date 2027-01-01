'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import {
  DISCOVERY_LIBRARY_FORMATS,
  DISCOVERY_LIBRARY_PERIODS,
  fetchDiscoveryLibrary,
  type DiscoveryLibraryFilters,
  type DiscoveryLibraryListing,
} from '@/lib/api/studioDailyDiscovery';
import { LIBRARY_LANGUAGES, libraryFailure } from '@/lib/studio/dailyDiscoveryLibrary';
import { DAILY_DISCOVERY_LIBRARY_HREF } from '@/lib/studio/studioAreas';
import DailyDiscoveryNav from './DailyDiscoveryNav';

const EMPTY_FILTERS: DiscoveryLibraryFilters = {
  search: '', category: '', content_format: '', period: '', publication: '', translation_readiness: '',
};
const SEARCH_DELAY_MS = 300;
const SELECT_FILTERS = [
  { field: 'content_format', labels: 'formats', options: DISCOVERY_LIBRARY_FORMATS },
  { field: 'period', labels: 'periods', options: DISCOVERY_LIBRARY_PERIODS },
  { field: 'publication', labels: 'publicationFilters', options: ['unpublished', 'published', 'deactivate', 'withdraw'] },
  { field: 'translation_readiness', labels: 'readiness', options: ['ready', 'incomplete'] },
] as const;

export default function DailyDiscoveryLibrary() {
  const t = useTranslations('dailyDiscovery.library');
  const dd = useTranslations('dailyDiscovery');
  const { getIdToken } = useAuth();
  const [text, setText] = useState({ search: '', category: '' });
  const [query, setQuery] = useState({ page: 1, filters: EMPTY_FILTERS, retry: 0 });
  const [result, setResult] = useState<{ query: typeof query; data: DiscoveryLibraryListing }>();
  const [failure, setFailure] = useState<{ query: typeof query; key: string }>();

  useEffect(() => {
    const search = text.search.trim();
    const category = text.category.trim();
    const timer = window.setTimeout(() => {
      setQuery((current) => {
        if (current.filters.search === search && current.filters.category === category) return current;
        return { ...current, page: 1, filters: { ...current.filters, search, category } };
      });
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const data = await fetchDiscoveryLibrary(query.page, query.filters, await getIdToken(), controller.signal);
        if (!controller.signal.aborted) setResult({ query, data });
      } catch (error) {
        if (!controller.signal.aborted) setFailure({ query, key: libraryFailure(error).key });
      }
    })();
    return () => controller.abort();
  }, [getIdToken, query]);

  const data = result?.query === query ? result.data : undefined;
  const error = failure?.query === query ? failure.key : undefined;
  const loading = !data && !error;
  const categories = Array.from(new Set(result?.data.results.map((row) => row.category).filter(Boolean))).sort();
  const setPage = (page: number) => setQuery((current) => ({ ...current, page }));
  const pendingText = text.search.trim() !== query.filters.search || text.category.trim() !== query.filters.category;

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page">
        <section className="studio-dd-board">
          <DailyDiscoveryNav active="navLibrary" />
          <header className="studio-dd-page-header">
            <div className="studio-dd-page-header__copy">
              <h1 className="studio-dd-page-header__title">{dd('navLibrary')}</h1>
              <p className="studio-dd-page-header__lede">{t('lede')}</p>
            </div>
            {error !== 'permissionDenied' && result?.data.access.can_edit && (
              <Link className="studio-form-page__primary" href={`${DAILY_DISCOVERY_LIBRARY_HREF}/new`}>{t('create')}</Link>
            )}
          </header>

          {error !== 'permissionDenied' && (
            <div className="studio-dq-filters">
              <label className="studio-form__field studio-dq-filters__search">
                <span>{t('search')}</span>
                <input type="search" dir="auto" value={text.search}
                  onChange={(event) => setText({ ...text, search: event.target.value })} />
              </label>
              <label className="studio-form__field">
                <span>{t('category')}</span>
                <input dir="ltr" value={text.category} list="discovery-library-categories"
                  onChange={(event) => setText({ ...text, category: event.target.value })} />
                <datalist id="discovery-library-categories">
                  {categories.map((category) => <option key={category} value={category} />)}
                </datalist>
              </label>
              {SELECT_FILTERS.map(({ field, labels, options }) => (
                <label key={field} className="studio-form__field">
                  <span>{t(field)}</span>
                  <select value={query.filters[field]} onChange={(event) => {
                    const value = event.target.value;
                    setQuery((current) => ({ ...current, page: 1, filters: {
                      ...current.filters, [field]: value, search: text.search.trim(), category: text.category.trim(),
                    } }));
                  }}>
                    <option value="">{t('any')}</option>
                    {options.map((value) => <option key={value} value={value}>{t(`${labels}.${value}`)}</option>)}
                  </select>
                </label>
              ))}
              <div>
                <button type="button" className="studio-form-page__secondary" onClick={() => {
                  setText({ search: '', category: '' });
                  setQuery((current) => ({ ...current, page: 1, filters: EMPTY_FILTERS }));
                }}>{t('clearFilters')}</button>
              </div>
            </div>
          )}

          <div aria-busy={loading}>
            {loading && <p className="studio-session-list__status" role="status">{t('loading')}</p>}
            {error && <div className="studio-dd-empty">
              <p role="alert">{t(error)}</p>
              {error !== 'permissionDenied' && <button type="button" className="studio-form-page__secondary"
                onClick={() => setQuery((current) => ({ ...current, retry: current.retry + 1 }))}>{t('retry')}</button>}
            </div>}
            {data?.results.length === 0 && <p className="studio-dd-empty" role="status">{t('empty')}</p>}
            {data && data.results.length > 0 && (
              <ul className="studio-dq-quote-list">
                {data.results.map((row) => (
                  <li key={row.discovery_id}>
                    <Link className="studio-dq-quote-row" href={`${DAILY_DISCOVERY_LIBRARY_HREF}/${encodeURIComponent(row.discovery_id)}`}>
                      <div className="studio-dq-quote-row__main">
                        <strong><bdi>{row.label || t('untitled')}</bdi></strong>
                        <div className="studio-dd-library-badges">
                          {row.category && <bdi className="studio-dd-badge studio-dd-badge--empty">{row.category}</bdi>}
                          {row.format && <span className="studio-dd-badge studio-dd-badge--empty">{t(`formats.${row.format}`)}</span>}
                          {row.eligible_periods.map((period) => <span className="studio-dd-badge studio-dd-badge--empty" key={period}>{t(`periods.${period}`)}</span>)}
                        </div>
                      </div>
                      <div className="studio-dq-quote-row__side">
                        <span>{t('latestOperation', { operation: t(`operations.${row.publication}`) })}</span>
                        <div className="studio-dd-library-badges">
                          {LIBRARY_LANGUAGES.map((language) => (
                            <span key={language} className={`studio-dd-badge studio-dd-badge--${row.translation_ready[language] ? 'published' : 'draft'}`}>
                              {t('copyReadiness', { language: dd(`language.${language}`), state: t(`readiness.${row.translation_ready[language] ? 'ready' : 'incomplete'}`) })}
                            </span>
                          ))}
                        </div>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {(data && (data.page > 1 || data.next_page !== null)) && (
            <nav className="studio-dq-pagination" aria-label={t('pagination')}>
              <button type="button" className="studio-form-page__secondary" disabled={data.page <= 1 || pendingText}
                onClick={() => setPage(data.page - 1)}>{t('previous')}</button>
              <span aria-live="polite">{t('page', { page: data.page })}</span>
              <button type="button" className="studio-form-page__secondary" disabled={data.next_page === null || pendingText}
                onClick={() => { if (data.next_page !== null) setPage(data.next_page); }}>{t('next')}</button>
            </nav>
          )}
        </section>
      </div>
    </main>
  );
}
