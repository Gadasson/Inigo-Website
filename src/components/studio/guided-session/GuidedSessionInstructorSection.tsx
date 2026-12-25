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

function ChangeIcon() {
  return (
    <svg
      className="studio-instructor-identity__icon"
      viewBox="0 0 16 16"
      width="14"
      height="14"
      aria-hidden
    >
      <path
        d="M11.2 2.6a1.2 1.2 0 0 1 1.7 0l.5.5a1.2 1.2 0 0 1 0 1.7L6.2 12H4v-2.2l7.2-7.2Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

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
    <section className="studio-instructor-identity" aria-label={t('sectionAria')}>
      <div className="studio-instructor-identity__row">
        <GuidedSessionInstructorAvatar name={displayName} photoUrl={photoUrl} size="md" />
        <bdi className="studio-instructor-identity__name">{displayName}</bdi>
        {canChange ? (
          <button
            type="button"
            className="studio-instructor-identity__change"
            disabled={disabled}
            onClick={onChange}
          >
            <ChangeIcon />
            <span>{t('changeAction')}</span>
          </button>
        ) : null}
      </div>
      {processingNote ? (
        <p className="studio-instructor-identity__note" role="status">
          {processingNote}
        </p>
      ) : null}
    </section>
  );
}
