'use client';

import { useTranslations } from 'next-intl';

type Props = {
  allowSelf?: boolean;
  onUseMyself: () => void;
};

export default function GuidedSessionOnBehalfRecovery({
  allowSelf = true,
  onUseMyself,
}: Props) {
  const t = useTranslations('onBehalf');
  return (
    <div className="studio-on-behalf-recovery" role="alert">
      <p className="studio-on-behalf-recovery__title">{t('recoveryTitle')}</p>
      <p className="studio-on-behalf-recovery__body">
        {allowSelf ? t('recoveryBody') : t('recoveryBodyNoSelf')}
      </p>
      {allowSelf ? (
        <button type="button" className="studio-form__submit" onClick={onUseMyself}>
          {t('recoveryContinueSelf')}
        </button>
      ) : null}
    </div>
  );
}
