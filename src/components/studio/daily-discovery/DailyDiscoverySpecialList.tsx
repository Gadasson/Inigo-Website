'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import {
  fetchDailyDiscoverySpecials,
  parseDailyDiscoveryApiFailure,
  type DailyDiscoveryLanguage,
  type DailyDiscoverySpecialPlacement,
} from '@/lib/api/studioDailyDiscovery';
import { canEditDailyDiscovery } from '@/lib/studio/dailyDiscoveryEditor';

export default function DailyDiscoverySpecialList() {
  const t = useTranslations('dailyDiscovery');
  const { getIdToken } = useAuth();
  const { dailyDiscovery } = useStudioAccess();
  const [language, setLanguage] = useState<DailyDiscoveryLanguage>('he');
  const [status, setStatus] = useState<string>('');
  const [rows, setRows] = useState<DailyDiscoverySpecialPlacement[]>([]);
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
        const response = await fetchDailyDiscoverySpecials(
          { language, status: status || undefined },
          token,
        );
        if (!cancelled) setRows(response.results);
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
  }, [language, status, getIdToken]);

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container">
        <Link href="/studio/daily-discovery" className="studio-form-page__back">
          <span className="studio-back-arrow" aria-hidden>
            ←
          </span>{' '}
          {t('backToBoard')}
        </Link>

        <header className="studio-dd-board__header">
          <div>
            <h1 className="studio-workspace__title">{t('specialTitle')}</h1>
            <p className="studio-workspace__lede">{t('specialLede')}</p>
          </div>
          {canEdit ? (
            <Link href="/studio/daily-discovery/special/new" className="studio-form-page__primary">
              {t('createSpecial')}
            </Link>
          ) : null}
        </header>

        <div className="studio-dd-board__toolbar">
          <label className="studio-form__field">
            <span>{t('contentLanguage')}</span>
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value as DailyDiscoveryLanguage)}
            >
              <option value="he">{t('language.he')}</option>
              <option value="en">{t('language.en')}</option>
            </select>
          </label>
          <label className="studio-form__field">
            <span>{t('specialStatusFilter')}</span>
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">{t('specialStatusAll')}</option>
              <option value="draft">{t('specialStatus.draft')}</option>
              <option value="active">{t('specialStatus.active')}</option>
              <option value="cancelled">{t('specialStatus.cancelled')}</option>
            </select>
          </label>
        </div>

        {loading ? <p className="studio-session-list__status">{t('loadingSpecial')}</p> : null}
        {error ? (
          <p className="studio-form__error" role="alert">
            {error}
          </p>
        ) : null}

        {!loading && !error && rows.length === 0 ? (
          <div className="studio-session-list__empty">
            <p className="studio-session-list__empty-title">{t('specialEmptyTitle')}</p>
            <p className="studio-session-list__empty-text">{t('specialEmptyBody')}</p>
          </div>
        ) : null}

        <ul className="studio-dd-special-list">
          {rows.map((row) => {
            const contentPublished = row.published_version != null;
            const contentDraft = row.draft_version != null;
            return (
              <li key={row.id}>
                <Link
                  href={`/studio/daily-discovery/special/${row.id}?language=${language}`}
                  className="studio-dd-special-card"
                >
                  <div>
                    <strong>{row.placement_date}</strong>
                    <span className="studio-dd-special-card__label">
                      {row.label || row.discovery.label || row.discovery.discovery_id}
                    </span>
                  </div>
                  <div className="studio-dd-day-card__badges">
                    <span className={`studio-dd-badge studio-dd-badge--${row.status}`}>
                      {t(`specialStatus.${row.status}`)}
                    </span>
                    {contentPublished ? (
                      <span className="studio-dd-badge studio-dd-badge--published">
                        {t('badgePublished')}
                      </span>
                    ) : (
                      <span className="studio-dd-badge studio-dd-badge--missing">
                        {t('contentNeedsPublish')}
                      </span>
                    )}
                    {contentDraft ? (
                      <span className="studio-dd-badge studio-dd-badge--draft">{t('badgeDraft')}</span>
                    ) : null}
                    {row.status !== 'active' ? (
                      <span className="studio-dd-badge studio-dd-badge--empty">
                        {t('placementNeedsActivate')}
                      </span>
                    ) : null}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
}
