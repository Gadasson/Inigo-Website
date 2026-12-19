'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { useStudioLocale } from '@/contexts/StudioIntlContext';
import StudioConfirmDialog from '@/components/studio/StudioConfirmDialog';
import DailyQuotesScheduleDialog from '@/components/studio/daily-quotes/DailyQuotesScheduleDialog';
import {
  cancelDailyQuotePlacement,
  fetchDailyQuote,
  fetchDailyQuotePlacements,
  fetchDailyQuotesToday,
  parseDailyQuotesApiFailure,
  type DailyQuotePlacement,
  type DailyQuoteSummary,
} from '@/lib/api/studioDailyQuotes';
import {
  canPublishDailyQuotes,
  formatPlacementDate,
  quoteDirectionFromText,
  truncateQuoteText,
} from '@/lib/studio/dailyQuotesEditor';

export default function DailyQuotesSpecialDates() {
  const t = useTranslations('dailyQuotes');
  const { locale } = useStudioLocale();
  const { getIdToken } = useAuth();
  const { dailyQuotes } = useStudioAccess();
  const canPublish = canPublishDailyQuotes(dailyQuotes);
  const [today, setToday] = useState('');
  const [rows, setRows] = useState<DailyQuotePlacement[]>([]);
  const [poolMap, setPoolMap] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [total, setTotal] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<DailyQuotePlacement | null>(null);
  const [selected, setSelected] = useState<DailyQuoteSummary | null>(null);
  const [saving, setSaving] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<DailyQuotePlacement | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getIdToken();
        const [todayPayload, placements] = await Promise.all([
          fetchDailyQuotesToday(token),
          fetchDailyQuotePlacements({ upcoming: true, page, page_size: 50 }, token),
        ]);
        if (cancelled) return;
        setToday(todayPayload.date);
        setRows(placements.results);
        setHasNext(placements.pagination.has_next);
        setTotal(placements.pagination.total_count);
        const nextPool: Record<number, boolean> = {};
        const missingQuoteIds = [
          ...new Set(
            placements.results
              .filter((row) => typeof row.pool_eligible !== 'boolean')
              .map((row) => row.quote_id),
          ),
        ];
        for (const row of placements.results) {
          if (typeof row.pool_eligible === 'boolean') nextPool[row.quote_id] = row.pool_eligible;
        }
        await Promise.all(
          missingQuoteIds.map(async (quoteId) => {
            try {
              const detail = await fetchDailyQuote(quoteId, token);
              nextPool[quoteId] = detail.pool_eligible;
            } catch {
              nextPool[quoteId] = true;
            }
          }),
        );
        if (!cancelled) setPoolMap(nextPool);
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
  }, [getIdToken, page, reloadKey]);

  const openCreate = () => {
    setEditing(null);
    setSelected(null);
    setDialogOpen(true);
  };

  const openEdit = (row: DailyQuotePlacement) => {
    setEditing(row);
    setSelected({
      id: row.quote_id,
      quote: row.quote ?? '',
      author: row.author ?? '',
      category: '',
      language: '',
      source: null,
      is_active: true,
      pool_eligible: poolMap[row.quote_id] !== false,
      publication_state: 'published',
      legacy_date: null,
      total_bless_count: 0,
      comment_count: 0,
      last_displayed_date: null,
      display_count: 0,
      has_unpublished_changes: false,
      published_at: null,
      updated_at: null,
    });
    setDialogOpen(true);
  };

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    setSaving(true);
    setError(null);
    try {
      const token = await getIdToken();
      await cancelDailyQuotePlacement(cancelTarget.id, token);
      setNotice(t('placementCancelled'));
      setCancelTarget(null);
      setReloadKey((value) => value + 1);
    } catch (err) {
      setError(parseDailyQuotesApiFailure(err).detail);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="studio-dq-special" aria-labelledby="daily-quotes-special-heading">
      <div className="studio-dq-special__header">
        <div>
          <h2 id="daily-quotes-special-heading" className="studio-dq-today__title">
            {t('specialTitle')}
          </h2>
          <p className="studio-dd-day__hint">{t('specialLede')}</p>
        </div>
        {canPublish ? (
          <button type="button" className="studio-form__submit" onClick={openCreate}>
            {t('addSpecialDate')}
          </button>
        ) : (
          <p className="studio-dd-day__hint">{t('publisherOnlyScheduling')}</p>
        )}
      </div>

      {notice ? <p className="studio-dd-notice">{notice}</p> : null}
      {error ? <p className="studio-form__error">{error}</p> : null}
      {loading ? <p className="studio-session-list__status">{t('loadingPlacements')}</p> : null}
      {!loading && rows.length === 0 && !error ? (
        <div className="studio-dq-special__empty">
          <p className="studio-dd-empty__title">{t('placementsEmptyTitle')}</p>
          <p className="studio-dd-empty__body">{t('placementsEmptyBody')}</p>
        </div>
      ) : null}
      {rows.length > 0 ? (
        <ul className="studio-dq-quote-list">
          {rows.map((row) => (
            <li key={row.id}>
              <article className="studio-dq-quote-row studio-dq-quote-row--static">
                <div className="studio-dq-quote-row__main">
                  <p className="studio-dq-quote-row__date">{formatPlacementDate(row.placement_date, locale)}</p>
                  <p
                    className="studio-dq-quote-row__quote"
                    dir={quoteDirectionFromText(row.quote)}
                  >
                    {truncateQuoteText(row.quote ?? '', 140) || t('untitledQuote')}
                  </p>
                  <p
                    className="studio-dq-quote-row__meta"
                    dir={quoteDirectionFromText(row.author)}
                  >
                    {row.author || t('unknownAuthor')}
                  </p>
                  <p className="studio-dq-quote-row__hint">
                    {poolMap[row.quote_id] === false ? t('specialDateOnly') : t('inGeneralRotation')}
                  </p>
                </div>
                {canPublish ? (
                  <div className="studio-dd-actions">
                    <button
                      type="button"
                      className="studio-form-page__secondary"
                      onClick={() => openEdit(row)}
                    >
                      {t('editPlacement')}
                    </button>
                    <button
                      type="button"
                      className="studio-form-page__secondary"
                      onClick={() => setCancelTarget(row)}
                    >
                      {t('cancelPlacement')}
                    </button>
                  </div>
                ) : null}
              </article>
            </li>
          ))}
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
          <span>{t('pageStatusPlacements', { page, total })}</span>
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

      <DailyQuotesScheduleDialog
        open={dialogOpen}
        today={today}
        initialDate={editing?.placement_date ?? ''}
        initialQuote={selected}
        editingPlacement={editing}
        onClose={() => {
          setDialogOpen(false);
          setEditing(null);
          setSelected(null);
        }}
        onSaved={({ updated }) => {
          setDialogOpen(false);
          setEditing(null);
          setSelected(null);
          setNotice(updated ? t('placementUpdated') : t('placementScheduled'));
          setReloadKey((value) => value + 1);
        }}
      />

      <StudioConfirmDialog
        open={cancelTarget != null}
        title={t('cancelPlacementTitle')}
        message={t('cancelPlacementMessage')}
        cancelLabel={t('cancel')}
        confirmLabel={t('cancelPlacement')}
        confirmBusy={saving}
        confirmBusyLabel={t('saving')}
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => void confirmCancel()}
      />
    </section>
  );
}
