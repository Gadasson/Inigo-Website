'use client';

import type { Ref } from 'react';
import { useTranslations } from 'next-intl';

type Props = {
  onOpen: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
};

export default function StudioAssistantEntry({ onOpen, buttonRef }: Props) {
  const t = useTranslations('editorialAssist');
  return (
    <button
      ref={buttonRef}
      type="button"
      className="studio-form-page__secondary studio-assist-entry"
      data-studio-assist-entry=""
      onClick={onOpen}
    >
      {t('name')}
    </button>
  );
}
