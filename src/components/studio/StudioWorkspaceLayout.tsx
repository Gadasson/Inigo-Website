'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { usePathname, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import StudioBackendStatus from '@/components/studio/StudioBackendStatus';
import StudioLanguageToggle from '@/components/studio/StudioLanguageToggle';
import StudioSidebar from '@/components/studio/StudioSidebar';
import { StudioNavIcon } from '@/components/studio/StudioNavIcons';
import {
  applyStudioNavCollapsedAttribute,
  readStudioNavCollapsed,
  writeStudioNavCollapsed,
} from '@/lib/studio/studioNavPreference';
import { confirmStudioNavigation } from '@/lib/studio/studioUnsavedNavigation';

export default function StudioWorkspaceLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations();
  const { user, signOut } = useAuth();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const drawerId = useId();
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const stored = readStudioNavCollapsed(window.localStorage);
    setCollapsed(stored);
    applyStudioNavCollapsedAttribute(document.documentElement, stored);
  }, []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname, searchParams]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest('a[href]');
      if (!(link instanceof HTMLAnchorElement)) return;
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey) return;
      if (link.target === '_blank' || link.hasAttribute('download')) return;
      if (!confirmStudioNavigation(t('nav.unsavedLeaveConfirm'))) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
      }
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [t]);

  useEffect(() => {
    if (!drawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const drawer = drawerRef.current;
    const focusable = drawer?.querySelector<HTMLElement>(
      'button, a[href], [tabindex]:not([tabindex="-1"])',
    );
    focusable?.focus();
    const menuButton = menuButtonRef.current;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDrawerOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !drawer) return;
      const nodes = [
        ...drawer.querySelectorAll<HTMLElement>(
          'button, a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((node) => !node.hasAttribute('disabled'));
      if (nodes.length === 0) return;
      const first = nodes[0]!;
      const last = nodes[nodes.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
      menuButton?.focus();
    };
  }, [drawerOpen]);

  const toggleCollapsed = () => {
    setCollapsed((current) => {
      const next = !current;
      writeStudioNavCollapsed(window.localStorage, next);
      applyStudioNavCollapsedAttribute(document.documentElement, next);
      return next;
    });
  };

  return (
    <div
      className={`studio-workspace-layout${collapsed ? ' studio-workspace-layout--collapsed' : ''}`}
    >
      <aside className="studio-workspace-layout__sidebar" aria-label={t('nav.aria')}>
        <StudioSidebar
          collapsed={collapsed}
          showCollapseControl
          onToggleCollapsed={toggleCollapsed}
        />
      </aside>

      <div className="studio-workspace-layout__main">
        <header className="studio-shell__header">
          <div className="studio-shell__header-inner studio-workspace-layout__header-inner">
            <button
              ref={menuButtonRef}
              type="button"
              className="studio-workspace-layout__menu"
              aria-expanded={drawerOpen}
              aria-controls={drawerId}
              aria-label={t('nav.openMenu')}
              onClick={() => setDrawerOpen(true)}
            >
              <StudioNavIcon name="menu" className="studio-nav__icon" />
            </button>
            <Link href="/studio" prefetch={false} className="studio-shell__brand studio-workspace-layout__mobile-brand" aria-label={t('nav.studioHome')}>
              <span className="studio-shell__brand-name">Inigo</span>
              <span className="studio-shell__product">{t('shell.product')}</span>
            </Link>
            <div className="studio-shell__lang">
              <StudioLanguageToggle />
            </div>
            <div className="studio-shell__user">
              {user?.email ? <span className="studio-shell__email">{user.email}</span> : null}
              <button type="button" className="studio-shell__logout" onClick={() => signOut()}>
                {t('shell.logOut')}
              </button>
            </div>
          </div>
        </header>

        {children}

        <footer className="studio-shell__dev-footer">
          <div className="studio-shell__header-inner">
            <StudioBackendStatus />
          </div>
        </footer>
      </div>

      {drawerOpen ? (
        <div className="studio-nav-drawer">
          <button
            type="button"
            className="studio-nav-drawer__overlay"
            aria-label={t('nav.closeMenu')}
            onClick={() => setDrawerOpen(false)}
          />
          <div
            ref={drawerRef}
            id={drawerId}
            className="studio-nav-drawer__panel"
            role="dialog"
            aria-modal="true"
            aria-label={t('nav.aria')}
          >
            <button
              type="button"
              className="studio-nav-drawer__close"
              aria-label={t('nav.closeMenu')}
              onClick={() => setDrawerOpen(false)}
            >
              <StudioNavIcon name="close" className="studio-nav__icon" />
            </button>
            <StudioSidebar collapsed={false} onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
