'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import DailyQuotesEditor from '@/components/studio/daily-quotes/DailyQuotesEditor';
import { canEditDailyQuotes } from '@/lib/studio/dailyQuotesEditor';
import { DAILY_QUOTES_HREF } from '@/lib/studio/studioAreas';

export default function DailyQuotesNewPage() {
  const t = useTranslations('dailyQuotes');
  const { dailyQuotes } = useStudioAccess();

  if (!canEditDailyQuotes(dailyQuotes)) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-dd-page">
          <div className="studio-session-list__empty">
            <p className="studio-session-list__empty-title">{t('editorOnlyTitle')}</p>
            <p className="studio-session-list__empty-text">{t('editorOnlyBody')}</p>
            <Link href={DAILY_QUOTES_HREF} className="studio-form-page__back">
              {t('backToLibrary')}
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return <DailyQuotesEditor />;
}
