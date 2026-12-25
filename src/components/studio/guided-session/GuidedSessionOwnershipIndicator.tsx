'use client';

import { useTranslations } from 'next-intl';
import type { GuidedSessionOwnership } from '@/lib/api/studioGuidedSessionOnBehalf';
import GuidedSessionInstructorAvatar from '@/components/studio/guided-session/GuidedSessionInstructorAvatar';

type Props = {
  ownership: GuidedSessionOwnership | null | undefined;
  platformDisplayName?: string;
  fallbackInstructorName?: string | null;
};

export default function GuidedSessionOwnershipIndicator({
  ownership,
  platformDisplayName = 'Inigo',
  fallbackInstructorName,
}: Props) {
  const t = useTranslations('onBehalf');
  if (!ownership || ownership.kind === 'self') return null;

  const name =
    ownership.kind === 'platform'
      ? platformDisplayName
      : ownership.instructor?.displayName || fallbackInstructorName || t('option.instructor');
  const photoUrl = ownership.kind === 'instructor' ? ownership.instructor?.photoUrl : null;

  return (
    <p className="studio-on-behalf-indicator" role="status">
      <GuidedSessionInstructorAvatar name={name} photoUrl={photoUrl} size="sm" />
      <span>
        {ownership.kind === 'platform'
          ? t('indicatorPlatform')
          : t('indicatorInstructor', { name })}
      </span>
    </p>
  );
}
