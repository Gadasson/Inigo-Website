'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import DailyQuotesHistory from '@/components/studio/daily-quotes/DailyQuotesHistory';
import DailyQuotesLibrary from '@/components/studio/daily-quotes/DailyQuotesLibrary';
import DailyQuotesQuotePicker from '@/components/studio/daily-quotes/DailyQuotesQuotePicker';
import DailyQuotesSpecialDates from '@/components/studio/daily-quotes/DailyQuotesSpecialDates';
import {
  fetchDailyQuote,
  fetchDailyQuotesMeta,
  fetchDailyQuotesToday,
  parseDailyQuotesApiFailure,
  replaceDailyQuoteToday,
  type DailyQuoteDetail,
  type DailyQuoteMetaResponse,
  type DailyQuoteSummary,
  type DailyQuoteTodayResponse,
} from '@/lib/api/studioDailyQuotes';
import {
  assignmentSourceLabelKey,
  canEditDailyQuotes,
  canPublishDailyQuotes,
  quoteContentDirection,
  translationLanguages,
} from '@/lib/studio/dailyQuotesEditor';
import { DAILY_QUOTES_NEW_HREF } from '@/lib/studio/studioAreas';

type Tab = 'library' | 'special' | 'history';

function parseTab(value: string | null): Tab {
  if (value === 'special' || value === 'history') return value;
  return 'library';
}

export default function DailyQuotesBoard() {
  const t = useTranslations('dailyQuotes');
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { getIdToken } = useAuth();
  const { dailyQuotes } = useStudioAccess();
  const canEdit = canEditDailyQuotes(dailyQuotes);
  const canPublish = canPublishDailyQuotes(dailyQuotes);
  const tab = parseTab(searchParams.get('tab'));
  const [meta, setMeta] = useState<DailyQuoteMetaResponse | null>(null);
  const [today, setToday] = useState<DailyQuoteTodayResponse | null>(null);
  const [todayDetail, setTodayDetail] = useState<DailyQuoteDetail | null>(null);
  const [tomorrowDetail, setTomorrowDetail] = useState<DailyQuoteDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [replacement, setReplacement] = useState<DailyQuoteSummary | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [replaceError, setReplaceError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getIdToken();
        const [metaPayload, todayPayload] = await Promise.all([
          fetchDailyQuotesMeta(token),
          fetchDailyQuotesToday(token),
        ]);
        if (cancelled) return;
        setMeta(metaPayload);
        setToday(todayPayload);
        if (todayPayload.assignment?.quote_id) {
          const detail = await fetchDailyQuote(todayPayload.assignment.quote_id, token);
          if (!cancelled) setTodayDetail(detail);
        } else if (!cancelled) {
          setTodayDetail(null);
        }
        if (todayPayload.tomorrow_preview?.quote_id) {
          const preview = await fetchDailyQuote(todayPayload.tomorrow_preview.quote_id, token);
          if (!cancelled) setTomorrowDetail(preview);
        } else if (!cancelled) {
          setTomorrowDetail(null);
        }
      } catch (err) {
        if (!cancelled) setError(parseDailyQuotesApiFailure(err).detail);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getIdToken, reloadKey]);

  const setTab = (next: Tab) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === 'library') params.delete('tab');
    else params.set('tab', next);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const todayQuote = today?.assignment?.quote ?? null;
  const todayLanguages = useMemo(
    () => translationLanguages(todayDetail?.published?.translations),
    [todayDetail],
  );

  const confirmReplace = async () => {
    if (!canPublish || !replacement || !todayQuote) return;
    setReplacing(true);
    setReplaceError(null);
    try {
      const token = await getIdToken();
      const payload = await replaceDailyQuoteToday(
        {
          quote_id: replacement.id,
          confirm: true,
          expected_quote_id: todayQuote.id,
        },
        token,
      );
      setToday(payload);
      setReplaceOpen(false);
      setReplacement(null);
      setReloadKey((value) => value + 1);
    } catch (err) {
      const failure = parseDailyQuotesApiFailure(err);
      setReplaceError(
        failure.code === 'draft_conflict' ? t('todayChangedConflict') : failure.detail,
      );
    } finally {
      setReplacing(false);
    }
  };

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page studio-dq-page">
        <header className="studio-dd-page-header">
          <div className="studio-dd-page-header__copy">
            <h1 className="studio-dd-page-header__title">{t('boardTitle')}</h1>
            <p className="studio-dd-page-header__lede">{t('boardLede')}</p>
          </div>
          <div className="studio-dd-actions">
            {canEdit ? (
              <Link href={DAILY_QUOTES_NEW_HREF} className="studio-form__submit">
                {t('addQuote')}
              </Link>
            ) : null}
            {canPublish ? (
              <button
                type="button"
                className="studio-form-page__secondary"
                onClick={() => {
                  setReplaceOpen(true);
                  setReplaceError(null);
                  setReplacement(null);
                }}
              >
                {t('replaceToday')}
              </button>
            ) : null}
          </div>
        </header>

        <p className="studio-dd-board__perms">
          {canEdit ? t('permEdit') : null}
          {canEdit && canPublish ? ' · ' : null}
          {canPublish ? t('permPublish') : null}
        </p>

        {loading ? <p className="studio-session-list__status">{t('loadingToday')}</p> : null}
        {error ? (
          <div className="studio-dd-empty">
            <p className="studio-dd-empty__title">{t('todayErrorTitle')}</p>
            <p className="studio-dd-empty__body">{error}</p>
            <button type="button" className="studio-form__submit" onClick={() => setReloadKey((value) => value + 1)}>
              {t('retry')}
            </button>
          </div>
        ) : null}

        {!loading && !error ? (
          <section className="studio-dq-today" aria-labelledby="daily-quotes-today-heading">
            <h2 id="daily-quotes-today-heading" className="studio-dq-today__title">
              {t('todayTitle')}
            </h2>
            {todayQuote ? (
              <div className="studio-dq-today__card">
                <p className="studio-dq-today__date">{today?.date}</p>
                <p
                  className="studio-dq-today__quote"
                  dir={quoteContentDirection(todayQuote.language)}
                  lang={todayQuote.language}
                >
                  {todayQuote.quote}
                </p>
                <p className="studio-dq-today__author">{todayQuote.author}</p>
                <dl className="studio-dq-today__meta">
                  <div>
                    <dt>{t('primaryLanguage')}</dt>
                    <dd>{todayQuote.language}</dd>
                  </div>
                  <div>
                    <dt>{t('selectionSource')}</dt>
                    <dd>{t(assignmentSourceLabelKey(today?.assignment?.source))}</dd>
                  </div>
                  <div>
                    <dt>{t('translationsLabel')}</dt>
                    <dd>
                      {todayLanguages.length
                        ? t('translationsAvailable', { languages: todayLanguages.join(', ') })
                        : t('translationsNone')}
                    </dd>
                  </div>
                </dl>
                <div className="studio-dd-actions">
                  <Link href={`/studio/daily-quotes/${todayQuote.id}`} className="studio-form-page__secondary">
                    {t('openQuote')}
                  </Link>
                </div>
              </div>
            ) : (
              <div className="studio-dd-empty">
                <p className="studio-dd-empty__title">{t('todayEmptyTitle')}</p>
                <p className="studio-dd-empty__body">{t('todayEmptyBody')}</p>
              </div>
            )}
            {today?.tomorrow_preview ? (
              <details className="studio-dq-tomorrow">
                <summary>{t('tomorrowPreviewTitle')}</summary>
                <p className="studio-dd-day__hint">{t('tomorrowPreviewNote')}</p>
                <p className="studio-dq-today__date">{today.tomorrow_preview.date}</p>
                {tomorrowDetail ? (
                  <>
                    <p
                      className="studio-dq-today__quote"
                      dir={quoteContentDirection(tomorrowDetail.language)}
                      lang={tomorrowDetail.language}
                    >
                      {tomorrowDetail.quote}
                    </p>
                    <p className="studio-dq-today__author">{tomorrowDetail.author}</p>
                  </>
                ) : (
                  <p className="studio-dq-today__author">{t('tomorrowPreviewUnavailable')}</p>
                )}
                <p className="studio-dq-quote-row__hint">
                  {t(assignmentSourceLabelKey(today.tomorrow_preview.source))}
                </p>
              </details>
            ) : null}
          </section>
        ) : null}

        <nav className="studio-dd-nav" aria-label={t('tabsLabel')}>
          <button
            type="button"
            className={`studio-dd-nav__link${tab === 'library' ? ' studio-dd-nav__link--active' : ''}`}
            onClick={() => setTab('library')}
          >
            {t('tabLibrary')}
          </button>
          <button
            type="button"
            className={`studio-dd-nav__link${tab === 'special' ? ' studio-dd-nav__link--active' : ''}`}
            onClick={() => setTab('special')}
          >
            {t('tabSpecial')}
          </button>
          <button
            type="button"
            className={`studio-dd-nav__link${tab === 'history' ? ' studio-dd-nav__link--active' : ''}`}
            onClick={() => setTab('history')}
          >
            {t('tabHistory')}
          </button>
        </nav>

        {tab === 'library' ? <DailyQuotesLibrary meta={meta} /> : null}
        {tab === 'special' ? <DailyQuotesSpecialDates /> : null}
        {tab === 'history' ? <DailyQuotesHistory /> : null}

        {replaceOpen ? (
          <div className="studio-dq-replace">
            <h2 className="studio-dq-today__title">{t('replaceToday')}</h2>
            <p className="studio-form__error studio-dq-replace__warning">{t('replaceWarning')}</p>
            <div className="studio-dd-state-cards">
              <article className="studio-dd-state-card">
                <p className="studio-dd-state-card__label">{t('currentQuote')}</p>
                <p className="studio-dd-state-card__value">{todayQuote?.quote || t('todayEmptyTitle')}</p>
                <p className="studio-dd-state-card__meta">{todayQuote?.author}</p>
              </article>
              <article className="studio-dd-state-card">
                <p className="studio-dd-state-card__label">{t('replacementQuote')}</p>
                <p className="studio-dd-state-card__value">
                  {replacement?.quote || t('chooseReplacement')}
                </p>
                <p className="studio-dd-state-card__meta">{replacement?.author}</p>
              </article>
            </div>
            <DailyQuotesQuotePicker
              selected={replacement}
              onSelect={(quote) => setReplacement(quote)}
              excludeQuoteId={todayQuote?.id}
            />
            {replaceError ? <p className="studio-form__error">{replaceError}</p> : null}
            <div className="studio-dd-actions">
              <button
                type="button"
                className="studio-form__submit"
                disabled={!replacement || replacing || !todayQuote}
                onClick={() => void confirmReplace()}
              >
                {replacing ? t('saving') : t('confirmReplace')}
              </button>
              <button
                type="button"
                className="studio-form-page__secondary"
                disabled={replacing}
                onClick={() => setReplaceOpen(false)}
              >
                {t('cancel')}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </main>
  );
}
