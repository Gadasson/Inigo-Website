'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import {
  fetchDailyDiscoverySpecials,
  parseDailyDiscoveryApiFailure,
} from '@/lib/api/studioDailyDiscovery';
import {
  canEditDailyDiscovery,
  mergeBilingualSpecials,
  specialLanguageContentStatus,
  type BilingualSpecialRow,
  type LanguageContentStatus,
} from '@/lib/studio/dailyDiscoveryEditor';
import { DAILY_DISCOVERY_HREF, DAILY_DISCOVERY_SPECIAL_HREF } from '@/lib/studio/studioAreas';

function contentStatusBadgeClass(status: LanguageContentStatus): string {
  if (status === 'published' || status === 'publishedAndDraft') {
    return 'studio-dd-badge studio-dd-badge--published';
  }
  if (status === 'draft') return 'studio-dd-badge studio-dd-badge--draft';
  return 'studio-dd-badge studio-dd-badge--empty';
}

export default function DailyDiscoverySpecialList() {
  const t = useTranslations('dailyDiscovery');
  const { getIdToken } = useAuth();
  const { dailyDiscovery } = useStudioAccess();
  const [status, setStatus] = useState<string>('');
  const [rows, setRows] = useState<BilingualSpecialRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const canEdit = canEditDailyDiscovery(dailyDiscovery);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getIdToken();
        const [heResponse, enResponse] = await Promise.all([
          fetchDailyDiscoverySpecials({ language: 'he', status: status || undefined }, token),
          fetchDailyDiscoverySpecials({ language: 'en', status: status || undefined }, token),
        ]);
        if (!cancelled) {
          setRows(mergeBilingualSpecials(heResponse.results, enResponse.results));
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
  }, [status, getIdToken]);

  const statusLabel = useMemo(
    () => (value: LanguageContentStatus) => {
      switch (value) {
        case 'noVersion':
          return t('langStatusNoVersion');
        case 'draft':
          return t('badgeDraft');
        case 'published':
          return t('badgePublished');
        case 'publishedAndDraft':
          return t('langStatusPublishedAndDraft');
        default:
          return t('rowUnassigned');
      }
    },
    [t],
  );

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page">
        <nav className="studio-dd-nav" aria-label={t('areaNavLabel')}>
          <Link href={DAILY_DISCOVERY_HREF} className="studio-dd-nav__link">
            {t('navAnnual')}
          </Link>
          <Link
            href={DAILY_DISCOVERY_SPECIAL_HREF}
            className="studio-dd-nav__link studio-dd-nav__link--active"
            aria-current="page"
          >
            {t('navSpecial')}
          </Link>
        </nav>

        <header className="studio-dd-page-header">
          <div className="studio-dd-page-header__copy">
            <h1 className="studio-dd-page-header__title">{t('specialTitle')}</h1>
            <p className="studio-dd-page-header__lede">{t('specialLede')}</p>
          </div>
          {canEdit ? (
            <Link href="/studio/daily-discovery/special/new" className="studio-form-page__primary">
              {t('createSpecial')}
            </Link>
          ) : null}
        </header>

        <div className="studio-dd-toolbar">
          <div className="studio-dd-toolbar__group">
            <label className="studio-form__field studio-dd-toolbar__field">
              <span>{t('specialStatusFilter')}</span>
              <select value={status} onChange={(event) => setStatus(event.target.value)}>
                <option value="">{t('specialStatusAll')}</option>
                <option value="draft">{t('specialStatus.draft')}</option>
                <option value="active">{t('specialStatus.active')}</option>
                <option value="cancelled">{t('specialStatus.cancelled')}</option>
              </select>
            </label>
          </div>
        </div>

        {loading ? <p className="studio-session-list__status">{t('loadingSpecial')}</p> : null}
        {error ? (
          <p className="studio-form__error" role="alert">
            {error}
          </p>
        ) : null}

        {!loading && !error && rows.length === 0 ? (
          <div className="studio-dd-empty">
            <p className="studio-dd-empty__title">{t('specialEmptyTitle')}</p>
            <p className="studio-dd-empty__body">{t('specialEmptyBody')}</p>
          </div>
        ) : null}

        {!loading && !error && rows.length > 0 ? (
          <ul className="studio-dd-day-list">
            {rows.map((row) => {
              const heStatus = specialLanguageContentStatus(row.he);
              const enStatus = specialLanguageContentStatus(row.en);
              return (
                <li key={row.id}>
                  <Link
                    href={`/studio/daily-discovery/special/${row.id}?language=he`}
                    className="studio-dd-day-row"
                  >
                    <span className="studio-dd-day-row__date">{row.placement_date}</span>
                    <span className="studio-dd-day-row__message">
                      {row.label || t('editSpecial')}
                    </span>
                    <span className="studio-dd-day-row__states">
                      <span className={`studio-dd-badge studio-dd-badge--${row.status}`}>
                        {t(`specialStatus.${row.status}`)}
                      </span>
                      <span className={contentStatusBadgeClass(heStatus)}>
                        {t('language.he')} · {statusLabel(heStatus)}
                      </span>
                      <span className={contentStatusBadgeClass(enStatus)}>
                        {t('language.en')} · {statusLabel(enStatus)}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </main>
  );
}
