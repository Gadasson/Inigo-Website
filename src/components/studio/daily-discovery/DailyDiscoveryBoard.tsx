'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { useStudioLocale } from '@/contexts/StudioIntlContext';
import {
  fetchDailyDiscoveryCalendar,
  parseDailyDiscoveryApiFailure,
  type DailyDiscoveryCalendarDay,
  type DailyDiscoveryLanguage,
} from '@/lib/api/studioDailyDiscovery';
import {
  dayStatusFlags,
  formatDiscoveryDayHeading,
  messagePreviewFromDay,
} from '@/lib/studio/dailyDiscoveryEditor';
import { DAILY_DISCOVERY_HREF, DAILY_DISCOVERY_SPECIAL_HREF } from '@/lib/studio/studioAreas';

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

type Props = {
  embedded?: boolean;
};

function dayHref(month: number, day: number, language: DailyDiscoveryLanguage) {
  return `/studio/daily-discovery/days/${month}/${day}?language=${language}`;
}

export default function DailyDiscoveryBoard({ embedded = false }: Props) {
  const t = useTranslations('dailyDiscovery');
  const { locale } = useStudioLocale();
  const { getIdToken } = useAuth();
  const { dailyDiscovery } = useStudioAccess();
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  const [language, setLanguage] = useState<DailyDiscoveryLanguage>('he');
  const [days, setDays] = useState<DailyDiscoveryCalendarDay[]>([]);
  const [onlyNeedsPractice, setOnlyNeedsPractice] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getIdToken();
        const response = await fetchDailyDiscoveryCalendar({ month, language }, token);
        if (!cancelled) setDays(response.days);
      } catch (err) {
        if (!cancelled) {
          setDays([]);
          setError(parseDailyDiscoveryApiFailure(err).detail);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [month, language, getIdToken]);

  const summary = useMemo(() => {
    let draft = 0;
    let published = 0;
    let missing = 0;
    let empty = 0;
    for (const day of days) {
      const flags = dayStatusFlags(day);
      if (flags.empty) empty += 1;
      if (flags.hasDraft) draft += 1;
      if (flags.hasPublished) published += 1;
      if (flags.missingTargets) missing += 1;
    }
    return { draft, published, missing, empty, total: days.length };
  }, [days]);

  const visibleDays = useMemo(() => {
    if (!onlyNeedsPractice) return days;
    return days.filter((day) => dayStatusFlags(day).missingTargets);
  }, [days, onlyNeedsPractice]);

  const monthFullyEmpty = summary.total > 0 && summary.empty === summary.total;
  const uiLocale = locale === 'en' ? 'en' : 'he';

  return (
    <section className={`studio-dd-board${embedded ? ' studio-dd-board--embedded' : ''}`}>
      <nav className="studio-dd-nav" aria-label={t('areaNavLabel')}>
        <Link
          href={DAILY_DISCOVERY_HREF}
          className="studio-dd-nav__link studio-dd-nav__link--active"
          aria-current="page"
        >
          {t('navAnnual')}
        </Link>
        <Link href={DAILY_DISCOVERY_SPECIAL_HREF} className="studio-dd-nav__link">
          {t('navSpecial')}
        </Link>
      </nav>

      <header className="studio-dd-page-header">
        <div className="studio-dd-page-header__copy">
          <h1 className="studio-dd-page-header__title">{t('boardTitle')}</h1>
          <p className="studio-dd-page-header__lede">{t('boardLede')}</p>
        </div>
        <p className="studio-dd-board__perms">
          {dailyDiscovery.can_edit ? t('permEdit') : null}
          {dailyDiscovery.can_edit && dailyDiscovery.can_publish ? ' · ' : null}
          {dailyDiscovery.can_publish ? t('permPublish') : null}
          {!dailyDiscovery.can_edit && !dailyDiscovery.can_publish ? t('permNone') : null}
        </p>
      </header>

      <div className="studio-dd-toolbar">
        <div className="studio-dd-toolbar__group">
          <label className="studio-form__field studio-dd-toolbar__field">
            <span>{t('monthLabel')}</span>
            <select value={month} onChange={(event) => setMonth(Number(event.target.value))}>
              {MONTHS.map((value) => (
                <option key={value} value={value}>
                  {t(`month.${value}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="studio-form__field studio-dd-toolbar__field">
            <span>{t('contentLanguage')}</span>
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value as DailyDiscoveryLanguage)}
            >
              <option value="he">{t('language.he')}</option>
              <option value="en">{t('language.en')}</option>
            </select>
          </label>
        </div>
        <label className="studio-dd-filter">
          <input
            type="checkbox"
            checked={onlyNeedsPractice}
            onChange={(event) => setOnlyNeedsPractice(event.target.checked)}
          />
          <span>{t('filterNeedsPractice')}</span>
        </label>
      </div>

      <p className="studio-dd-board__summary">
        {t('monthSummary', {
          published: summary.published,
          draft: summary.draft,
          missing: summary.missing,
          empty: summary.empty,
        })}
      </p>

      {loading ? <p className="studio-session-list__status">{t('loadingCalendar')}</p> : null}
      {error ? (
        <p className="studio-form__error" role="alert">
          {error}
        </p>
      ) : null}

      {!loading && !error && monthFullyEmpty ? (
        <div className="studio-dd-empty">
          <p className="studio-dd-empty__title">{t('monthEmptyTitle')}</p>
          <p className="studio-dd-empty__body">{t('monthEmptyBody')}</p>
          <Link
            href={dayHref(month, 1, language)}
            className="studio-form-page__primary"
          >
            {t('monthEmptyAction', { day: formatDiscoveryDayHeading(month, 1, uiLocale) })}
          </Link>
        </div>
      ) : null}

      {!loading && !error && !monthFullyEmpty && visibleDays.length === 0 ? (
        <div className="studio-dd-empty">
          <p className="studio-dd-empty__title">{t('filterEmptyTitle')}</p>
          <p className="studio-dd-empty__body">{t('filterEmptyBody')}</p>
          <button
            type="button"
            className="studio-form-page__secondary"
            onClick={() => setOnlyNeedsPractice(false)}
          >
            {t('filterClear')}
          </button>
        </div>
      ) : null}

      {!loading && !error && visibleDays.length > 0 ? (
        <ul className="studio-dd-day-list">
          {visibleDays.map((day) => {
            const flags = dayStatusFlags(day);
            const preview = messagePreviewFromDay(day);
            const heading = formatDiscoveryDayHeading(day.month, day.day, uiLocale);
            return (
              <li key={day.date_key}>
                <Link
                  href={dayHref(day.month, day.day, language)}
                  className={`studio-dd-day-row${flags.empty ? ' studio-dd-day-row--empty' : ''}`}
                >
                  <span className="studio-dd-day-row__date">{heading}</span>
                  <span className="studio-dd-day-row__message">
                    {flags.empty
                      ? t('rowUnassigned')
                      : preview || t('rowNoMessage')}
                  </span>
                  <span className="studio-dd-day-row__states">
                    {flags.hasPublished ? (
                      <span className="studio-dd-badge studio-dd-badge--published">
                        {t('badgePublished')}
                      </span>
                    ) : null}
                    {flags.hasDraft ? (
                      <span className="studio-dd-badge studio-dd-badge--draft">{t('badgeDraft')}</span>
                    ) : null}
                    {!flags.hasPublished && !flags.hasDraft && !flags.empty ? (
                      <span className="studio-dd-badge studio-dd-badge--empty">
                        {t('badgeNoLive')}
                      </span>
                    ) : null}
                    {flags.missingTargets ? (
                      <span className="studio-dd-badge studio-dd-badge--missing">
                        {t('rowNeedsPractice')}
                      </span>
                    ) : null}
                    {flags.empty ? (
                      <span className="studio-dd-badge studio-dd-badge--empty">
                        {t('rowUnassigned')}
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
