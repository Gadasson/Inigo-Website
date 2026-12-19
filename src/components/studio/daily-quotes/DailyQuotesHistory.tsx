'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchDailyQuoteHistory,
  parseDailyQuotesApiFailure,
  type DailyQuoteHistoryRow,
} from '@/lib/api/studioDailyQuotes';
import {
  DAILY_QUOTE_PAGE_SIZE,
  assignmentSourceLabelKey,
  historyReplacementLabel,
  quoteDirectionFromText,
  truncateQuoteText,
} from '@/lib/studio/dailyQuotesEditor';

export default function DailyQuotesHistory() {
  const t = useTranslations('dailyQuotes');
  const { getIdToken } = useAuth();
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<DailyQuoteHistoryRow[]>([]);
  const [startedOn, setStartedOn] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getIdToken();
        const data = await fetchDailyQuoteHistory({ page, page_size: DAILY_QUOTE_PAGE_SIZE }, token);
        if (cancelled) return;
        setRows(data.results);
        setTotal(data.pagination.total_count);
        setHasNext(data.pagination.has_next);
        setStartedOn(data.assignments_started_on ?? null);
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
  }, [page, getIdToken, reloadKey]);

  const sourceLabel = (source: string) => t(assignmentSourceLabelKey(source));

  return (
    <section className="studio-dq-history" aria-labelledby="daily-quotes-history-heading">
      <h2 id="daily-quotes-history-heading" className="visually-hidden">
        {t('tabHistory')}
      </h2>
      <p className="studio-dd-day__hint">
        {startedOn ? t('historyStartedOn', { date: startedOn }) : t('historyTrackingNote')}
      </p>
      {loading ? <p className="studio-session-list__status">{t('loadingHistory')}</p> : null}
      {error ? (
        <div className="studio-dd-empty">
          <p className="studio-dd-empty__title">{t('historyErrorTitle')}</p>
          <p className="studio-dd-empty__body">{error}</p>
          <button type="button" className="studio-form__submit" onClick={() => setReloadKey((value) => value + 1)}>
            {t('retry')}
          </button>
        </div>
      ) : null}
      {!loading && !error && rows.length === 0 ? (
        <div className="studio-dd-empty">
          <p className="studio-dd-empty__title">{t('historyEmptyTitle')}</p>
          <p className="studio-dd-empty__body">{t('historyEmptyBody')}</p>
        </div>
      ) : null}
      {!loading && !error && rows.length > 0 ? (
        <ul className="studio-dq-quote-list">
          {rows.map((row) => {
            const replacement = historyReplacementLabel(row);
            return (
              <li key={`${row.date}-${row.quote_id}`}>
                <article className="studio-dq-quote-row studio-dq-quote-row--static">
                  <div className="studio-dq-quote-row__main">
                    <p className="studio-dq-quote-row__date">{row.date}</p>
                    <p className="studio-dq-quote-row__quote" dir={quoteDirectionFromText(row.quote)}>
                      {truncateQuoteText(row.quote, 180) || t('untitledQuote')}
                    </p>
                    <p className="studio-dq-quote-row__meta">{row.author || t('unknownAuthor')}</p>
                    {replacement ? (
                      <p className="studio-dq-quote-row__hint">
                        {t('historyReplaced', { quote: truncateQuoteText(replacement, 80) })}
                      </p>
                    ) : row.source === 'replacement' ? (
                      <p className="studio-dq-quote-row__hint">{t('historyReplacementNoDetail')}</p>
                    ) : null}
                  </div>
                  <div className="studio-dq-quote-row__side">
                    <span className="studio-dd-badge">{sourceLabel(row.source)}</span>
                    <Link href={`/studio/daily-quotes/${row.quote_id}`}>{t('openQuote')}</Link>
                  </div>
                </article>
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
