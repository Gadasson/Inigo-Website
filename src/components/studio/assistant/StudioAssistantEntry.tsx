'use client';

import type { Ref } from 'react';
import { useTranslations } from 'next-intl';

type Props = {
  onOpen: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
  open?: boolean;
};

export default function StudioAssistantEntry({ onOpen, buttonRef, open = false }: Props) {
  const t = useTranslations('editorialAssist');
  return (
    <button
      ref={buttonRef}
      type="button"
      className={`studio-assist-entry${open ? ' studio-assist-entry--active' : ''}`}
      data-studio-assist-entry=""
      aria-pressed={open}
      onClick={onOpen}
    >
      <svg
        className="studio-assist-entry__icon"
        viewBox="0 0 20 20"
        width="16"
        height="16"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M10 1.6 11.15 6.55 16.2 7.7 11.15 8.85 10 13.8 8.85 8.85 3.8 7.7 8.85 6.55Z"
          fill="currentColor"
        />
        <path
          d="M15.35 11.15 15.85 13.2 17.95 13.7 15.85 14.2 15.35 16.25 14.85 14.2 12.75 13.7 14.85 13.2Z"
          fill="currentColor"
        />
        <path
          d="M5.15 12.05 5.5 13.45 6.95 13.8 5.5 14.15 5.15 15.55 4.8 14.15 3.35 13.8 4.8 13.45Z"
          fill="currentColor"
        />
      </svg>
      <span>{t('name')}</span>
    </button>
  );
}
