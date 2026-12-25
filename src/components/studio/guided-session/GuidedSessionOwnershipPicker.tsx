'use client';

import { useTranslations } from 'next-intl';
import type { GuidedSessionOwnershipKind } from '@/lib/api/studioGuidedSessionOnBehalf';

type Props = {
  value: GuidedSessionOwnershipKind;
  disabled?: boolean;
  allowSelf?: boolean;
  onChange: (kind: GuidedSessionOwnershipKind) => void;
};

const OPTIONS: GuidedSessionOwnershipKind[] = ['self', 'instructor', 'platform'];

export default function GuidedSessionOwnershipPicker({
  value,
  disabled = false,
  allowSelf = true,
  onChange,
}: Props) {
  const t = useTranslations('onBehalf');
  const options = allowSelf ? OPTIONS : OPTIONS.filter((kind) => kind !== 'self');

  return (
    <fieldset className="studio-on-behalf" disabled={disabled}>
      <legend className="studio-on-behalf__legend">{t('whoFor')}</legend>
      <div className="studio-on-behalf__choices" role="radiogroup" aria-label={t('whoFor')}>
        {options.map((kind) => {
          const selected = value === kind;
          return (
            <button
              key={kind}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`studio-on-behalf__choice${
                selected ? ' studio-on-behalf__choice--selected' : ''
              }`}
              disabled={disabled}
              onClick={() => onChange(kind)}
            >
              {t(`option.${kind}`)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
