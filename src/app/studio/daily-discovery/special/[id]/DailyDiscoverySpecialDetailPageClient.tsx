'use client';

import { useParams, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import DailyDiscoverySpecialEditor from '@/components/studio/daily-discovery/DailyDiscoverySpecialEditor';
import type { DailyDiscoveryLanguage } from '@/lib/api/studioDailyDiscovery';

export default function DailyDiscoverySpecialDetailPageClient() {
  const t = useTranslations('dailyDiscovery');
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const placementId = Number(params.id);
  const languageParam = searchParams.get('language');
  const language: DailyDiscoveryLanguage = languageParam === 'en' ? 'en' : 'he';

  if (!Number.isInteger(placementId) || placementId <= 0) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container">
          <p className="studio-form__error">{t('specialEmptyTitle')}</p>
        </div>
      </main>
    );
  }

  return <DailyDiscoverySpecialEditor placementId={placementId} initialLanguage={language} />;
}
