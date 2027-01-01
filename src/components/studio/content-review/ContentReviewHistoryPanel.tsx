'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchContentReviewHistory,
  parseContentReviewApiFailure,
  type ContentReviewHistoryEvent,
  type ContentReviewHistoryResponse,
} from '@/lib/api/studioContentReview';
import { formatSessionDate } from '@/lib/studio/formatSessionDate';
import {
  dedupeEditorialHistory,
  historyActorLabel,
  historyEventLabelKey,
  lifecycleErrorMessageKey,
} from '@/lib/studio/contentReviewLifecycle';

type Props = {
  sessionId: number;
  reloadKey?: number;
};

export default function ContentReviewHistoryPanel({ sessionId, reloadKey = 0 }: Props) {
  const t = useTranslations('contentReview');
  const locale = useLocale();
  const { getIdToken } = useAuth();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<ContentReviewHistoryEvent[]>([]);
  const [mediaReplacements, setMediaReplacements] = useState<ContentReviewHistoryResponse['media_replacements']>([]);

  useEffect(() => {
    setLoaded(false);
    setEvents([]);
    setMediaReplacements([]);
    setError(null);
    setOpen(false);
  }, [sessionId]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getIdToken();
        const payload = await fetchContentReviewHistory(sessionId, token);
        if (cancelled) return;
        setEvents(dedupeEditorialHistory(payload.history));
        setMediaReplacements(payload.media_replacements);
        setLoaded(true);
      } catch (err) {
        if (cancelled) return;
        const failure = parseContentReviewApiFailure(err);
        setError(
          failure.code
            ? t(lifecycleErrorMessageKey(failure.code) as never)
            : failure.detail,
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getIdToken, open, reloadKey, sessionId, t]);

  return (
    <section className="studio-cr-panel studio-cr-panel--history" aria-labelledby="cr-history-heading">
      <button
        type="button"
        className="studio-cr-panel__toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span id="cr-history-heading">{t('history.title')}</span>
        <span aria-hidden>{open ? '−' : '+'}</span>
      </button>
      {open ? (
        <div className="studio-cr-panel__body">
          {loading ? <p role="status">{t('history.loading')}</p> : null}
          {error ? (
            <p className="studio-form__error" role="alert">
              {error}
            </p>
          ) : null}
          {loaded && events.length === 0 && mediaReplacements.length === 0 ? (
            <p className="studio-cr-empty-inline">{t('history.empty')}</p>
          ) : null}
          <ol className="studio-cr-timeline">
            {events.map((event, index) => {
              const when = formatSessionDate(event.created_at ?? undefined, locale);
              const actor = historyActorLabel(event, t('actors.teamFallback'));
              return (
                <li
                  key={`${event.source ?? 'event'}-${event.kind}-${event.created_at ?? index}`}
                  className="studio-cr-timeline__item"
                >
                  <p className="studio-cr-timeline__title">
                    {t(historyEventLabelKey(event.kind) as never)}
                  </p>
                  {event.message.trim() ? (
                    <p className="studio-cr-timeline__body">{event.message.trim()}</p>
                  ) : null}
                  <p className="studio-cr-timeline__meta">
                    {[
                      actor,
                      when,
                      event.review_round
                        ? t('lifecycle.round', { round: event.review_round })
                        : null,
                      event.kind === 'internal_note' ? t('notes.teamOnly') : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </li>
              );
            })}
          </ol>
          {mediaReplacements.length ? <ol className="studio-cr-timeline">{mediaReplacements.map((item) => { const roleKey = `mediaReview.roles.${item.media_role}`; const statusKey = `mediaReview.history.${item.status}`; return <li key={`media-${item.revision_id}-${item.generation}`} className="studio-cr-timeline__item"><p className="studio-cr-timeline__title">{t.has(roleKey) ? t(roleKey as never) : item.media_role} · {t.has(statusKey) ? t(statusKey as never) : item.status}</p><p className="studio-cr-timeline__meta">{[item.submitted_by?.display_name ? t('uploadedBy', { name: item.submitted_by.display_name }) : null, item.submitted_at ? formatSessionDate(item.submitted_at, locale) : null].filter(Boolean).join(' · ')}{item.self_approval ? ` · ${t('mediaReview.selfApprovalHistory')}` : ''}</p>{item.reviewed_at || item.reviewed_by?.display_name ? <p className="studio-cr-timeline__meta">{[item.reviewed_by?.display_name, item.reviewed_at ? formatSessionDate(item.reviewed_at, locale) : null].filter(Boolean).join(' · ')}</p> : null}{item.rejection_reason ? <p className="studio-cr-timeline__body">{item.rejection_reason}</p> : null}</li>; })}</ol> : null}
        </div>
      ) : null}
    </section>
  );
}
