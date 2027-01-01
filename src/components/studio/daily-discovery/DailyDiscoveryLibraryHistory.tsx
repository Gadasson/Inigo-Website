'use client';

import { useEffect, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchDiscoveryLibraryHistory,
  type DiscoveryLibraryChange,
  type DiscoveryLibraryHistory,
  type DiscoveryLibraryPublication,
} from '@/lib/api/studioDailyDiscovery';
import { effectivePeriodStart, libraryFailure, libraryPublicationState } from '@/lib/studio/dailyDiscoveryLibrary';

type Props = {
  id: string;
  canPublish: boolean;
  disabled: boolean;
  onRestore: (change: DiscoveryLibraryChange, source: DiscoveryLibraryPublication) => void;
};

export default function DailyDiscoveryLibraryHistory({ id, canPublish, disabled, onRestore }: Props) {
  const t = useTranslations('dailyDiscovery.library');
  const format = useFormatter();
  const { getIdToken } = useAuth();
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [history, setHistory] = useState<DiscoveryLibraryHistory>();
  const [failure, setFailure] = useState<{ page: number; retry: number; key: string }>();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const data = await fetchDiscoveryLibraryHistory(id, page, await getIdToken(), controller.signal);
        if (controller.signal.aborted) return;
        setHistory((current) => ({
          ...data,
          results: page === 1 ? data.results : [...(current?.results ?? []),
            ...data.results.filter((row) => !current?.results.some((item) => item.publication_id === row.publication_id))],
        }));
        setNow(Date.now());
      } catch (error) {
        if (!controller.signal.aborted) setFailure({ page, retry, key: libraryFailure(error).key });
      }
    })();
    return () => controller.abort();
  }, [getIdToken, id, page, retry]);

  useEffect(() => {
    const next = Math.min(...(history?.results ?? []).map((row) => row.effective_period_key
      ? effectivePeriodStart(row.effective_period_key) : 0).filter((start) => start > now));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, next - Date.now()));
    return () => window.clearTimeout(timer);
  }, [history, now]);

  const error = failure?.page === page && failure.retry === retry ? failure.key : null;
  const loading = history?.page !== page && !error;
  const { latest, effective, withdrawalId } = libraryPublicationState(history?.results ?? [], now);

  function periodText(key: string) {
    const [date, period] = key.split(':');
    return t('periodOnDate', {
      date: format.dateTime(new Date(`${date}T12:00:00Z`), { dateStyle: 'medium', timeZone: 'UTC' }),
      period: t(`periods.${period}`),
    });
  }

  return (
    <section className="studio-dd-library-fields" aria-labelledby="discovery-history-heading">
      <h2 id="discovery-history-heading">{t('history')}</h2>
      {loading && <p role="status">{t('loadingHistory')}</p>}
      {error && <div className="studio-dd-actions">
        <p className="studio-form__error" role="alert">{t(error)}</p>
        <button type="button" className="studio-form-page__secondary" onClick={() => setRetry(retry + 1)}>{t('retry')}</button>
      </div>}
      {history && (
        <>
          <div className="studio-dd-state-cards">
            <div className="studio-dd-state-card">
              <strong>{t('latestOperation', { operation: t(`operations.${latest?.kind ?? 'unpublished'}`) })}</strong>
              {latest?.effective_period_key && <span>{periodText(latest.effective_period_key)}</span>}
            </div>
            <div className="studio-dd-state-card">
              <strong>{t('effectiveOperation', {
                operation: effective ? t(`operations.${effective.kind}`)
                  : history.next_page === null ? t('operations.unpublished') : t('historyUnknown'),
              })}</strong>
              {effective?.effective_period_key && <span>{periodText(effective.effective_period_key)}</span>}
            </div>
          </div>
          {history.results.length === 0 ? <p>{t('historyEmpty')}</p> : (
            <ol className="studio-dq-quote-list">
              {history.results.map((row) => {
                const activation = row.kind === 'publish' || row.kind === 'restore';
                const withdrawn = activation && row.publication_id <= withdrawalId;
                const scheduled = row.effective_period_key && effectivePeriodStart(row.effective_period_key) > now;
                return (
                  <li className="studio-dq-quote-row studio-dq-quote-row--static" key={row.publication_id}>
                    <div className="studio-dq-quote-row__main">
                      <strong>{t(`operations.${row.kind}`)}</strong>
                      <time dateTime={row.created_at}>{format.dateTime(new Date(row.created_at), { dateStyle: 'medium', timeStyle: 'short' })}</time>
                      {row.metadata.reason && <p dir="auto">{row.metadata.reason}</p>}
                    </div>
                    <div className="studio-dq-quote-row__side">
                      <span>{withdrawn ? t('operations.withdraw') : row.kind === 'withdraw' ? t('immediate')
                        : row.effective_period_key ? t(scheduled ? 'scheduledFor' : 'effectiveFrom', { period: periodText(row.effective_period_key) }) : null}</span>
                      {canPublish && activation && !withdrawn && (
                        <button type="button" className="studio-form-page__secondary" disabled={disabled}
                          onClick={() => onRestore({ kind: 'restore', publication_id: row.publication_id }, row)}>{t('operations.restoreAction')}</button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          {history.next_page !== null && !error && (
            <div><button type="button" className="studio-form-page__secondary" disabled={loading}
              onClick={() => { if (history.next_page !== null) setPage(history.next_page); }}>{t('historyMore')}</button></div>
          )}
        </>
      )}
    </section>
  );
}
