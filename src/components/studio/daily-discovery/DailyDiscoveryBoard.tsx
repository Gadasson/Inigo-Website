'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import {
  fetchDailyDiscoveryCalendar,
  parseDailyDiscoveryApiFailure,
  type DailyDiscoveryCalendarDay,
  type DailyDiscoveryLanguage,
} from '@/lib/api/studioDailyDiscovery';
import { dayStatusFlags } from '@/lib/studio/dailyDiscoveryEditor';
import { DAILY_DISCOVERY_SPECIAL_HREF } from '@/lib/studio/studioAreas';

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

type Props = {
  embedded?: boolean;
};

function dayHref(month: number, day: number, language: DailyDiscoveryLanguage) {
  return `/studio/daily-discovery/days/${month}/${day}?language=${language}`;
}

export default function DailyDiscoveryBoard({ embedded = false }: Props) {
  const t = useTranslations('dailyDiscovery');
  const { getIdToken } = useAuth();
  const { dailyDiscovery } = useStudioAccess();
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  const [language, setLanguage] = useState<DailyDiscoveryLanguage>('he');
  const [days, setDays] = useState<DailyDiscoveryCalendarDay[]>([]);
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
    return { draft, published, missing, empty };
  }, [days]);

  return (
    <section className={`studio-dd-board${embedded ? ' studio-dd-board--embedded' : ''}`}>
      {!embedded ? (
        <header className="studio-dd-board__header">
          <div>
            <h1 className="studio-workspace__title">{t('boardTitle')}</h1>
            <p className="studio-workspace__lede">{t('boardLede')}</p>
          </div>
          <Link href={DAILY_DISCOVERY_SPECIAL_HREF} className="studio-form-page__secondary">
            {t('specialDaysLink')}
          </Link>
        </header>
      ) : (
        <div className="studio-dd-board__embedded-actions">
          <Link href={DAILY_DISCOVERY_SPECIAL_HREF} className="studio-form-page__secondary">
            {t('specialDaysLink')}
          </Link>
          <Link href="/studio/daily-discovery" className="studio-form-page__secondary">
            {t('openFullBoard')}
          </Link>
        </div>
      )}

      <div className="studio-dd-board__toolbar">
        <label className="studio-form__field studio-dd-board__month">
          <span>{t('monthLabel')}</span>
          <select value={month} onChange={(event) => setMonth(Number(event.target.value))}>
            {MONTHS.map((value) => (
              <option key={value} value={value}>
                {t(`month.${value}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="studio-form__field studio-dd-board__language">
          <span>{t('contentLanguage')}</span>
          <select
            value={language}
            onChange={(event) => setLanguage(event.target.value as DailyDiscoveryLanguage)}
          >
            <option value="he">{t('language.he')}</option>
            <option value="en">{t('language.en')}</option>
          </select>
        </label>
        <p className="studio-dd-board__perms">
          {dailyDiscovery.can_edit ? t('permEdit') : null}
          {dailyDiscovery.can_edit && dailyDiscovery.can_publish ? ' · ' : null}
          {dailyDiscovery.can_publish ? t('permPublish') : null}
          {!dailyDiscovery.can_edit && !dailyDiscovery.can_publish ? t('permNone') : null}
        </p>
      </div>

      <div className="studio-dd-board__legend" aria-hidden>
        <span className="studio-dd-badge studio-dd-badge--published">{t('badgePublished')}</span>
        <span className="studio-dd-badge studio-dd-badge--draft">{t('badgeDraft')}</span>
        <span className="studio-dd-badge studio-dd-badge--missing">{t('badgeMissingTargets')}</span>
        <span className="studio-dd-badge studio-dd-badge--empty">{t('badgeEmpty')}</span>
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

      {!loading && !error ? (
        <ul className="studio-dd-board__days">
          {days.map((day) => {
            const flags = dayStatusFlags(day);
            const label = day.discovery?.label || day.date_key;
            return (
              <li key={day.date_key}>
                <Link
                  href={dayHref(day.month, day.day, language)}
                  className={`studio-dd-day-card${flags.empty ? ' studio-dd-day-card--empty' : ''}`}
                >
                  <span className="studio-dd-day-card__date">{day.date_key}</span>
                  <span className="studio-dd-day-card__label">{label}</span>
                  <span className="studio-dd-day-card__badges">
                    {flags.hasPublished ? (
                      <span className="studio-dd-badge studio-dd-badge--published">
                        {t('badgePublished')}
                      </span>
                    ) : null}
                    {flags.hasDraft ? (
                      <span className="studio-dd-badge studio-dd-badge--draft">{t('badgeDraft')}</span>
                    ) : null}
                    {flags.missingTargets ? (
                      <span className="studio-dd-badge studio-dd-badge--missing">
                        {t('badgeMissingTargets')}
                      </span>
                    ) : null}
                    {flags.empty ? (
                      <span className="studio-dd-badge studio-dd-badge--empty">{t('badgeEmpty')}</span>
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
