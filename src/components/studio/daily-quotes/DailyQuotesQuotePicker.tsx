'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioLocale } from '@/contexts/StudioIntlContext';
import {
  fetchDailyQuotes,
  parseDailyQuotesApiFailure,
  type DailyQuoteSummary,
} from '@/lib/api/studioDailyQuotes';
import {
  DAILY_QUOTE_SEARCH_DEBOUNCE_MS,
  nextPickerIndex,
  publishedQuotesForScheduling,
  quoteContentDirection,
  quoteDirectionFromText,
  truncateQuoteText,
} from '@/lib/studio/dailyQuotesEditor';

type Props = {
  selected: DailyQuoteSummary | null;
  onSelect: (quote: DailyQuoteSummary | null) => void;
  excludeQuoteId?: number | null;
  locked?: boolean;
};

export default function DailyQuotesQuotePicker({
  selected,
  onSelect,
  excludeQuoteId,
  locked = false,
}: Props) {
  const t = useTranslations('dailyQuotes');
  const { locale } = useStudioLocale();
  const { getIdToken } = useAuth();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [rows, setRows] = useState<DailyQuoteSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [reloadKey, setReloadKey] = useState(0);
  const uiDir = locale === 'he' ? 'rtl' : 'ltr';

  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(query), DAILY_QUOTE_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [query]);

  useEffect(() => {
    if (locked) return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getIdToken();
        const data = await fetchDailyQuotes(
          {
            q: debounced,
            publication_state: 'published',
            is_active: true,
            page_size: 20,
          },
          token,
        );
        if (!cancelled) {
          const nextRows = publishedQuotesForScheduling(data.results, excludeQuoteId);
          setRows(nextRows);
          setActiveIndex(nextRows.length ? 0 : -1);
        }
      } catch (err) {
        if (!cancelled) {
          setRows([]);
          setError(parseDailyQuotesApiFailure(err).detail);
          setActiveIndex(-1);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [debounced, excludeQuoteId, getIdToken, locked, reloadKey]);

  useEffect(() => {
    if (activeIndex < 0) return;
    const optionId = rows[activeIndex] ? `${listId}-option-${rows[activeIndex].id}` : null;
    if (!optionId) return;
    document.getElementById(optionId)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, listId, rows]);

  const selectRow = (row: DailyQuoteSummary) => {
    onSelect(row);
    setQuery('');
    inputRef.current?.focus();
  };

  const onSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((current) => nextPickerIndex(current, rows.length, 1));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((current) => nextPickerIndex(current, rows.length, -1));
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(rows.length ? 0 : -1);
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(rows.length ? rows.length - 1 : -1);
      return;
    }
    if (event.key === 'Enter' && activeIndex >= 0 && rows[activeIndex]) {
      event.preventDefault();
      selectRow(rows[activeIndex]);
      return;
    }
    if (event.key === 'Escape') {
      if (query) {
        event.preventDefault();
        event.stopPropagation();
        setQuery('');
      }
    }
  };

  const selectedQuoteDir = selected
    ? quoteDirectionFromText(selected.quote, selected.language)
    : uiDir;
  const selectedAuthorDir = selected ? quoteDirectionFromText(selected.author) : uiDir;

  return (
    <div className="studio-dq-picker">
      {selected ? (
        <div className="studio-dq-picker__selected" aria-live="polite">
          <p className="studio-dq-picker__selected-label">{t('selectedQuote')}</p>
          <p
            className="studio-dq-quote-row__quote"
            dir={selectedQuoteDir}
            lang={selected.language || undefined}
          >
            {selected.quote || t('untitledQuote')}
          </p>
          <p className="studio-dq-quote-row__meta" dir={selectedAuthorDir}>
            {selected.author || t('unknownAuthor')}
          </p>
          <p className="studio-dq-quote-row__hint" dir={uiDir}>
            {selected.pool_eligible ? t('inGeneralRotation') : t('specialDateOnly')}
          </p>
          {locked ? null : (
            <button
              type="button"
              className="studio-form-page__secondary studio-dq-picker__change"
              onClick={() => {
                onSelect(null);
                inputRef.current?.focus();
              }}
            >
              {t('changeSelectedQuote')}
            </button>
          )}
        </div>
      ) : null}

      {locked ? null : (
        <>
          <label className="studio-form__field">
            <span>{t('searchPublishedQuotes')}</span>
            <input
              ref={inputRef}
              type="search"
              role="combobox"
              aria-expanded={!loading && !error && rows.length > 0}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={
                activeIndex >= 0 ? `${listId}-option-${rows[activeIndex]?.id}` : undefined
              }
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onSearchKeyDown}
              placeholder={t('searchPlaceholder')}
            />
          </label>
          {error ? (
            <div className="studio-dq-picker__status">
              <p className="studio-form__error" role="alert">
                {error}
              </p>
              <button
                type="button"
                className="studio-form-page__secondary"
                onClick={() => setReloadKey((value) => value + 1)}
              >
                {t('retry')}
              </button>
            </div>
          ) : null}
          {loading ? (
            <p className="studio-session-list__status" role="status">
              {t('loadingQuotes')}
            </p>
          ) : null}
          {!loading && !error && rows.length === 0 ? (
            <p className="studio-dd-empty__body">{t('pickerEmpty')}</p>
          ) : null}
          {!error && rows.length > 0 ? (
            <ul
              id={listId}
              className="studio-dq-picker__list"
              role="listbox"
              aria-label={t('searchPublishedQuotes')}
              aria-busy={loading}
            >
              {rows.map((row, index) => {
                const quoteDir =
                  quoteContentDirection(row.language) || quoteDirectionFromText(row.quote, row.language);
                const authorDir = quoteDirectionFromText(row.author);
                const selectedRow = selected?.id === row.id;
                return (
                  <li key={row.id} role="presentation">
                    <button
                      type="button"
                      id={`${listId}-option-${row.id}`}
                      role="option"
                      aria-selected={selectedRow}
                      className={`studio-dq-picker__item${selectedRow ? ' studio-dq-picker__item--selected' : ''}${
                        index === activeIndex ? ' studio-dq-picker__item--active' : ''
                      }`}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => selectRow(row)}
                    >
                      <span dir={quoteDir} lang={row.language || undefined}>
                        {truncateQuoteText(row.quote, 110) || t('untitledQuote')}
                      </span>
                      <span className="studio-dq-picker__meta" dir={authorDir}>
                        {row.author || t('unknownAuthor')}
                      </span>
                      <span className="studio-dq-picker__meta" dir={uiDir}>
                        {row.pool_eligible ? t('inGeneralRotation') : t('specialDateOnly')}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </>
      )}
    </div>
  );
}
