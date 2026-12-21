'use client';

import { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import SafetyGuidanceSections from '@/components/studio/content-review/SafetyGuidanceSections';
import type { SafetyVersionDetail } from '@/lib/api/studioContentReviewSafety';
import { safetyGuidanceTitle } from '@/lib/studio/safetyProfileEditor';

type Props = {
  open: boolean;
  content: SafetyVersionDetail;
  lang: 'he' | 'en';
  onLangChange: (lang: 'he' | 'en') => void;
  onClose: () => void;
};

export default function SafetyProfilePractitionerPreview({
  open,
  content,
  lang,
  onLangChange,
  onClose,
}: Props) {
  const t = useTranslations('contentReview');
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const title = safetyGuidanceTitle(content, lang) || t('unnamedProfile');

  return createPortal(
    <div className="studio-cr-dialog__backdrop" dir={lang === 'he' ? 'rtl' : 'ltr'} lang={lang} onClick={onClose}>
      <div
        className="studio-cr-dialog studio-sp-preview"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="studio-cr-dialog__header">
          <div>
            <h2 id={titleId} className="studio-cr-dialog__title">
              {t('safety.practitionerPreview')}
            </h2>
            <p className="studio-sp-preview__note">{t('safety.practitionerPreviewNote')}</p>
          </div>
          <button type="button" className="studio-cr-dialog__close" onClick={onClose}>
            {t('safety.close')}
          </button>
        </header>

        <div className="studio-cr-lang-tabs" role="tablist" aria-label={t('safety.contentLangAria')}>
          {(['he', 'en'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={lang === option}
              className={`studio-cr-steps__btn${lang === option ? ' studio-cr-steps__btn--active' : ''}`}
              onClick={() => onLangChange(option)}
            >
              {option === 'he' ? t('languageHe') : t('languageEn')}
            </button>
          ))}
        </div>

        <div className="studio-sp-preview__phone" dir={lang === 'he' ? 'rtl' : 'ltr'} lang={lang}>
          <p className="studio-sp-preview__profile">{title}</p>
          <SafetyGuidanceSections
            content={content}
            lang={lang}
            headingIdPrefix="safety-preview"
          />
          {content.requires_acknowledgement ? (
            <p className="studio-sp-preview__ack">{t('safety.practitionerPreviewAck')}</p>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
