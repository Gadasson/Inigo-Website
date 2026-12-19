'use client';

import { use } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import DailyQuotesEditor from '@/components/studio/daily-quotes/DailyQuotesEditor';
import { DAILY_QUOTES_HREF } from '@/lib/studio/studioAreas';

export default function DailyQuotesDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const t = useTranslations('dailyQuotes');
  const { id } = use(params);
  const quoteId = Number(id);

  if (!Number.isInteger(quoteId) || quoteId <= 0) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-dd-page">
          <div className="studio-session-list__empty">
            <p className="studio-session-list__empty-title">{t('invalidId')}</p>
            <Link href={DAILY_QUOTES_HREF} className="studio-form-page__back">
              {t('backToLibrary')}
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return <DailyQuotesEditor quoteId={quoteId} />;
}
