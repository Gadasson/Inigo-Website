'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  previewForAudience,
  previewMissingTranslationKey,
  type DailyQuoteFormState,
  type DailyQuotePreviewAudience,
} from '@/lib/studio/dailyQuotesEditor';

type Props = {
  form: DailyQuoteFormState;
};

export default function DailyQuotesPreview({ form }: Props) {
  const t = useTranslations('dailyQuotes');
  const [audience, setAudience] = useState<DailyQuotePreviewAudience>('he');
  const [showingTranslation, setShowingTranslation] = useState(false);
  const view = previewForAudience(form, audience, showingTranslation);
  const missingKey = previewMissingTranslationKey(form, audience);

  const switchAudience = (next: DailyQuotePreviewAudience) => {
    setAudience(next);
    setShowingTranslation(false);
  };

  return (
    <section className="studio-dq-preview" aria-labelledby="daily-quotes-preview-heading">
      <div className="studio-dq-preview__header">
        <h2 id="daily-quotes-preview-heading" className="studio-dq-preview__title">
          {t('previewTitle')}
        </h2>
        <p className="studio-dq-preview__lang-label" id="daily-quotes-preview-lang">
          {t('previewAppLanguage')}
        </p>
        <div
          className="studio-dq-segment"
          role="tablist"
          aria-labelledby="daily-quotes-preview-lang"
        >
          <button
            type="button"
            role="tab"
            aria-selected={audience === 'he'}
            className={`studio-dq-segment__btn${audience === 'he' ? ' studio-dq-segment__btn--active' : ''}`}
            onClick={() => switchAudience('he')}
          >
            {t('previewHebrew')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={audience === 'en'}
            className={`studio-dq-segment__btn${audience === 'en' ? ' studio-dq-segment__btn--active' : ''}`}
            onClick={() => switchAudience('en')}
          >
            {t('previewEnglish')}
          </button>
        </div>
      </div>
      <blockquote
        className="studio-dq-preview__card"
        dir={view.direction}
        lang={view.language || undefined}
      >
        <p className="studio-dq-preview__quote">{view.quote.trim() || t('previewEmpty')}</p>
        {view.author.trim() ? (
          <footer className="studio-dq-preview__author" dir={view.direction}>
            {view.author}
          </footer>
        ) : null}
        {view.canToggleTranslation ? (
          <button
            type="button"
            className="studio-dq-preview__toggle"
            onClick={() => setShowingTranslation((current) => !current)}
          >
            {view.showingTranslation ? t('viewOriginal') : t('viewTranslation')}
          </button>
        ) : null}
      </blockquote>
      {missingKey ? <p className="studio-dq-preview__hint">{t(missingKey)}</p> : null}
    </section>
  );
}
