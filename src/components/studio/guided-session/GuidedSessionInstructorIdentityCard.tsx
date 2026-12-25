'use client';

import { useTranslations } from 'next-intl';
import {
  instructorIsUnlinkedGuide,
  type PublicInstructorIdentity,
} from '@/lib/api/studioGuidedSessionOnBehalf';
import GuidedSessionInstructorAvatar from '@/components/studio/guided-session/GuidedSessionInstructorAvatar';

type Props = {
  instructor: PublicInstructorIdentity;
  locked?: boolean;
  onChange?: () => void;
};

export default function GuidedSessionInstructorIdentityCard({
  instructor,
  locked = false,
  onChange,
}: Props) {
  const t = useTranslations('onBehalf');
  const unlinked = instructorIsUnlinkedGuide(instructor);

  return (
    <div className="studio-on-behalf-card">
      <GuidedSessionInstructorAvatar name={instructor.displayName} photoUrl={instructor.photoUrl} />
      <div className="studio-on-behalf-card__copy">
        <p className="studio-on-behalf-card__name">{instructor.displayName}</p>
        {instructor.slug ? (
          <p className="studio-on-behalf-card__note">{instructor.slug}</p>
        ) : null}
        <p className="studio-on-behalf-card__support">
          {unlinked
            ? t('instructorAssignedUnlinked', { name: instructor.displayName })
            : t('instructorAssigned', { name: instructor.displayName })}
        </p>
        {unlinked ? null : (
          <p className="studio-on-behalf-card__note">{t('visibilityAfterPublish')}</p>
        )}
      </div>
      {!locked && onChange ? (
        <button type="button" className="studio-on-behalf-card__change" onClick={onChange}>
          {t('changeSelection')}
        </button>
      ) : null}
    </div>
  );
}
