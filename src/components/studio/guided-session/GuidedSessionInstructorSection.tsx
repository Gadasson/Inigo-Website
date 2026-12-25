'use client';

import { useTranslations } from 'next-intl';
import GuidedSessionInstructorAvatar from '@/components/studio/guided-session/GuidedSessionInstructorAvatar';

type Props = {
  name: string;
  photoUrl?: string | null;
  canChange: boolean;
  disabled?: boolean;
  processingNote?: string | null;
  onChange?: () => void;
};

export default function GuidedSessionInstructorSection({
  name,
  photoUrl,
  canChange,
  disabled = false,
  processingNote = null,
  onChange,
}: Props) {
  const t = useTranslations('reassign');
  const displayName = name.trim() || t('unknownInstructor');

  return (
    <section className="studio-instructor-section" aria-label={t('sectionAria')}>
      <p className="studio-instructor-section__label">{t('label')}</p>
      <div className="studio-instructor-section__row">
        <GuidedSessionInstructorAvatar name={displayName} photoUrl={photoUrl} size="sm" />
        <p className="studio-instructor-section__name">{displayName}</p>
        {canChange ? (
          <button
            type="button"
            className="studio-instructor-section__change"
            disabled={disabled}
            onClick={onChange}
          >
            {t('changeAction')}
          </button>
        ) : null}
      </div>
      {processingNote ? (
        <p className="studio-instructor-section__note" role="status">
          {processingNote}
        </p>
      ) : null}
    </section>
  );
}
