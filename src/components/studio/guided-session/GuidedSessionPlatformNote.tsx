'use client';

import { useTranslations } from 'next-intl';

export default function GuidedSessionPlatformNote() {
  const t = useTranslations('onBehalf');
  return (
    <p className="studio-on-behalf-platform" role="status">
      {t('platformAssigned')}
    </p>
  );
}
