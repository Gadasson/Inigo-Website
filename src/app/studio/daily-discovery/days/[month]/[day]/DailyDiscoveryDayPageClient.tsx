'use client';

import { useParams, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import DailyDiscoveryDayEditor from '@/components/studio/daily-discovery/DailyDiscoveryDayEditor';
import type { DailyDiscoveryLanguage } from '@/lib/api/studioDailyDiscovery';

export default function DailyDiscoveryDayPageClient() {
  const t = useTranslations('dailyDiscovery');
  const params = useParams<{ month: string; day: string }>();
  const searchParams = useSearchParams();
  const month = Number(params.month);
  const day = Number(params.day);
  const languageParam = searchParams.get('language');
  const language: DailyDiscoveryLanguage = languageParam === 'en' ? 'en' : 'he';

  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(day) || day < 1 || day > 31) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container">
          <p className="studio-form__error">{t('dayEmptyBody')}</p>
        </div>
      </main>
    );
  }

  return <DailyDiscoveryDayEditor month={month} day={day} initialLanguage={language} />;
}
