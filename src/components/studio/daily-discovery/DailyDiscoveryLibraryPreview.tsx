'use client';

import { useTranslations } from 'next-intl';
import { LIBRARY_LANGUAGES, type LibraryDraft } from '@/lib/studio/dailyDiscoveryLibrary';

export default function DailyDiscoveryLibraryPreview({
  draft, heading, description,
}: {
  draft: LibraryDraft;
  heading: string;
  description?: string;
}) {
  const t = useTranslations('dailyDiscovery.library');
  const dd = useTranslations('dailyDiscovery');
  return (
    <section className="studio-dd-library-fields">
      <h2>{heading}</h2>
      {description && <p className="studio-dd-state-card__meta">{description}</p>}
      <div className="studio-dd-day__previews studio-dd-library-grid">
        {LIBRARY_LANGUAGES.map((language) => {
          const { headline, body, actionLabel } = draft.translations[language];
          const direction = language === 'he' ? 'rtl' : 'ltr';
          return (
            <div className="studio-dd-library-fields" key={language}>
              <h3>{dd(`language.${language}`)}</h3>
              <div className="studio-dd-preview studio-dd-library-home-card">
                <span className="studio-dd-state-card__meta">{t('homeCard')}</span>
                {headline.trim()
                  ? <strong lang={language} dir={direction}>{headline}</strong>
                  : <span className="studio-dd-state-card__meta">{t('noHeadline')}</span>}
              </div>
              <div className="studio-dd-preview">
                <span className="studio-dd-state-card__meta">{t('openedCard')}</span>
                {headline.trim() && <strong lang={language} dir={direction}>{headline}</strong>}
                {body.trim()
                  ? <p className="studio-dd-preview__message" lang={language} dir={direction}>{body}</p>
                  : <span className="studio-dd-state-card__meta">{t('noBody')}</span>}
                {draft.action !== 'none' && actionLabel.trim() && (
                  <span className="studio-dd-library-preview-cta" lang={language} dir={direction}>{actionLabel}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
