'use client';

import { useEffect, type ReactNode } from 'react';

type Props = {
  open: boolean;
  panel: ReactNode;
  children: ReactNode;
};

export default function StudioAssistantLayout({ open, panel, children }: Props) {
  useEffect(() => {
    if (!open) return;
    const media = window.matchMedia('(max-width: 64rem)');
    const previous = document.body.style.overflow;
    const apply = () => {
      document.body.style.overflow = media.matches ? 'hidden' : previous;
    };
    apply();
    media.addEventListener('change', apply);
    return () => {
      media.removeEventListener('change', apply);
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <div className={`studio-assist-layout${open ? ' studio-assist-layout--open' : ''}`}>
      <div className="studio-assist-layout__editor">{children}</div>
      {open ? <div className="studio-assist-layout__panel">{panel}</div> : null}
    </div>
  );
}
