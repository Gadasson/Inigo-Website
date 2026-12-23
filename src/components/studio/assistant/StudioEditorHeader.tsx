'use client';

import type { ReactNode } from 'react';
import { AssistEntrySlot } from '@/components/studio/assistant/AssistEntrySlot';

type Props = {
  children: ReactNode;
};

/** Sticky editor header that keeps the single assistant entry visible while editing. */
export default function StudioEditorHeader({ children }: Props) {
  return (
    <header className="studio-dd-page-header studio-dd-page-header--editor">
      <div className="studio-dd-page-header__copy">{children}</div>
      <div className="studio-dd-page-header__assist">
        <AssistEntrySlot />
      </div>
    </header>
  );
}
