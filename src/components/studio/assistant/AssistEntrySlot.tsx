'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import StudioAssistantEntry from '@/components/studio/assistant/StudioAssistantEntry';

const AssistEntryContext = createContext<ReactNode>(null);

export function AssistEntryProvider({
  entry,
  children,
}: {
  entry: ReactNode;
  children: ReactNode;
}) {
  return <AssistEntryContext.Provider value={entry}>{children}</AssistEntryContext.Provider>;
}

export function AssistEntrySlot() {
  return useContext(AssistEntryContext);
}

export function VisibleAssistEntry({
  visible,
  onOpen,
  open = false,
  unavailable = false,
  onRetry,
}: {
  visible: boolean;
  onOpen: () => void;
  open?: boolean;
  unavailable?: boolean;
  onRetry?: () => void;
}) {
  const t = useTranslations('editorialAssist');
  if (visible) return <StudioAssistantEntry onOpen={onOpen} open={open} />;
  if (!unavailable || !onRetry) return null;
  return (
    <span className="studio-assist-unavailable">
      <span>{t('accessUnavailable')}</span>
      <button type="button" className="studio-form-page__secondary" onClick={onRetry}>
        {t('accessRetry')}
      </button>
    </span>
  );
}
