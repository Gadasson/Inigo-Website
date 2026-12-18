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
  type DailyDiscoveryLanguage,
} from '@/lib/api/studioDailyDiscovery';
import {
  bilingualDayIsUnassigned,
  bilingualDayNeedsPractice,
  bilingualMessagePreview,
  formatDiscoveryDayHeading,
  languageContentStatus,
  mergeBilingualCalendarDays,
  type BilingualCalendarDay,
  type LanguageContentStatus,
} from '@/lib/studio/dailyDiscoveryEditor';
import { DAILY_DISCOVERY_HREF, DAILY_DISCOVERY_SPECIAL_HREF } from '@/lib/studio/studioAreas';

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

type Props = {
  embedded?: boolean;
};

function dayHref(month: number, day: number, language: DailyDiscoveryLanguage = 'he') {
  return `/studio/daily-discovery/days/${month}/${day}?language=${language}`;
}

function contentStatusBadgeClass(status: LanguageContentStatus): string {
  if (status === 'published' || status === 'publishedAndDraft') {
    return 'studio-dd-badge studio-dd-badge--published';
  }
  if (status === 'draft') return 'studio-dd-badge studio-dd-badge--draft';
  return 'studio-dd-badge studio-dd-badge--empty';
}

export default function DailyDiscoveryBoard({ embedded = false }: Props) {
  const t = useTranslations('dailyDiscovery');
  const { locale } = useStudioLocale();
  const { getIdToken } = useAuth();
  const { dailyDiscovery } = useStudioAccess();
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  const [rows, setRows] = useState<BilingualCalendarDay[]>([]);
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
        const [heResponse, enResponse] = await Promise.all([
          fetchDailyDiscoveryCalendar({ month, language: 'he' }, token),
          fetchDailyDiscoveryCalendar({ month, language: 'en' }, token),
        ]);
        if (!cancelled) {
          setRows(mergeBilingualCalendarDays(heResponse.days, enResponse.days));
        }
      } catch (err) {
        if (!cancelled) {
          setRows([]);
          setError(parseDailyDiscoveryApiFailure(err).detail);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [month, getIdToken]);

  const summary = useMemo(() => {
    let draft = 0;
    let published = 0;
    let missing = 0;
    let empty = 0;
    for (const row of rows) {
      if (bilingualDayIsUnassigned(row)) empty += 1;
      for (const langDay of [row.he, row.en]) {
        if (!langDay) continue;
        const status = languageContentStatus(langDay);
        if (status === 'draft' || status === 'publishedAndDraft') draft += 1;
        if (status === 'published' || status === 'publishedAndDraft') published += 1;
        if (langDay.missing_targets) missing += 1;
      }
    }
    return { draft, published, missing, empty, total: rows.length };
  }, [rows]);

  const visibleRows = useMemo(() => {
    if (!onlyNeedsPractice) return rows;
    return rows.filter((row) => bilingualDayNeedsPractice(row));
  }, [rows, onlyNeedsPractice]);

  const monthFullyEmpty = summary.total > 0 && summary.empty === summary.total;
  const uiLocale = locale === 'en' ? 'en' : 'he';
  const preferPreview: DailyDiscoveryLanguage = uiLocale === 'en' ? 'en' : 'he';

  const statusLabel = (status: LanguageContentStatus) => {
    switch (status) {
      case 'unassigned':
        return t('rowUnassigned');
      case 'noVersion':
        return t('langStatusNoVersion');
      case 'draft':
        return t('badgeDraft');
      case 'published':
        return t('badgePublished');
      case 'publishedAndDraft':
        return t('langStatusPublishedAndDraft');
      default:
        return status;
    }
  };

  const languageStatusText = (
    language: DailyDiscoveryLanguage,
    status: LanguageContentStatus,
  ) => `${t(`language.${language}`)} · ${statusLabel(status)}`;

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
          <Link href={dayHref(month, 1)} className="studio-form-page__primary">
            {t('monthEmptyAction', { day: formatDiscoveryDayHeading(month, 1, uiLocale) })}
          </Link>
        </div>
      ) : null}

      {!loading && !error && !monthFullyEmpty && visibleRows.length === 0 ? (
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

      {!loading && !error && visibleRows.length > 0 ? (
        <ul className="studio-dd-day-list">
          {visibleRows.map((row) => {
            const unassigned = bilingualDayIsUnassigned(row);
            const heStatus = languageContentStatus(row.he);
            const enStatus = languageContentStatus(row.en);
            const heNeedsPractice = row.he?.missing_targets === true;
            const enNeedsPractice = row.en?.missing_targets === true;
            const preview = bilingualMessagePreview(row, preferPreview);
            const heading = formatDiscoveryDayHeading(row.month, row.day, uiLocale);
            const openLanguage: DailyDiscoveryLanguage =
              heNeedsPractice && !enNeedsPractice
                ? 'he'
                : enNeedsPractice && !heNeedsPractice
                  ? 'en'
                  : preferPreview;

            return (
              <li key={row.date_key}>
                <Link
                  href={dayHref(row.month, row.day, openLanguage)}
                  className={`studio-dd-day-row${unassigned ? ' studio-dd-day-row--empty' : ''}`}
                >
                  <span className="studio-dd-day-row__date">{heading}</span>
                  <span className="studio-dd-day-row__message">
                    {unassigned ? t('rowUnassigned') : preview || t('rowNoMessage')}
                  </span>
                  <span className="studio-dd-day-row__states">
                    {unassigned ? (
                      <span className="studio-dd-badge studio-dd-badge--empty">
                        {t('rowUnassigned')}
                      </span>
                    ) : (
                      <>
                        <span className={contentStatusBadgeClass(heStatus)}>
                          {languageStatusText('he', heStatus)}
                        </span>
                        {heNeedsPractice ? (
                          <span className="studio-dd-badge studio-dd-badge--missing">
                            {t('langNeedsPractice', { language: t('language.he') })}
                          </span>
                        ) : null}
                        <span className={contentStatusBadgeClass(enStatus)}>
                          {languageStatusText('en', enStatus)}
                        </span>
                        {enNeedsPractice ? (
                          <span className="studio-dd-badge studio-dd-badge--missing">
                            {t('langNeedsPractice', { language: t('language.en') })}
                          </span>
                        ) : null}
                      </>
                    )}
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
