'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { usePathname, useSearchParams } from 'next/navigation';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { StudioNavIcon } from '@/components/studio/StudioNavIcons';
import {
  resolveStudioNavActiveId,
  studioNavigationSections,
  type StudioNavItem,
} from '@/lib/studio/studioNavigation';

type Props = {
  collapsed: boolean;
  onNavigate?: () => void;
  showCollapseControl?: boolean;
  onToggleCollapsed?: () => void;
};

function NavLink({
  item,
  active,
  collapsed,
  onNavigate,
}: {
  item: StudioNavItem;
  active: boolean;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const t = useTranslations();
  const label = t(item.labelKey);
  return (
    <Link
      href={item.href}
      prefetch={false}
      className={`studio-nav__link${active ? ' studio-nav__link--active' : ''}`}
      aria-current={active ? 'page' : undefined}
      onClick={onNavigate}
    >
      <StudioNavIcon name={item.icon} className="studio-nav__icon" />
      <span className="studio-nav__label">{label}</span>
      {collapsed ? (
        <span className="studio-nav__tooltip" aria-hidden>
          {label}
        </span>
      ) : null}
    </Link>
  );
}

export default function StudioSidebar({
  collapsed,
  onNavigate,
  showCollapseControl = false,
  onToggleCollapsed,
}: Props) {
  const t = useTranslations();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const {
    enabled,
    capabilities,
    dailyDiscovery,
    dailyQuotes,
    contentReview,
    creatorImpact,
    creatorUpdates,
    guidedSessionOnBehalf,
  } = useStudioAccess();
  const access = {
    enabled,
    capabilities,
    dailyDiscovery,
    dailyQuotes,
    contentReview,
    creatorImpact,
    creatorUpdates,
    guidedSessionOnBehalf,
  };
  const sections = studioNavigationSections(access);
  const activeId = resolveStudioNavActiveId(pathname, searchParams.get('tab'), access);

  return (
    <div className={`studio-nav${collapsed ? ' studio-nav--collapsed' : ''}`}>
      <div className="studio-nav__brand">
        <Link href="/studio" prefetch={false} className="studio-nav__brand-link" aria-label={t('nav.studioHome')} onClick={onNavigate}>
          <Image src="/images/heart_logo_last.svg" alt="" width={28} height={28} />
          <span className="studio-nav__brand-text">
            <span className="studio-nav__brand-name">Inigo</span>
            <span className="studio-nav__brand-product">{t('shell.product')}</span>
          </span>
        </Link>
        {showCollapseControl ? (
          <button
            type="button"
            className="studio-nav__collapse"
            aria-pressed={collapsed}
            aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
            onClick={onToggleCollapsed}
          >
            <StudioNavIcon name={collapsed ? 'expand' : 'collapse'} className="studio-nav__icon" />
          </button>
        ) : null}
      </div>

      <nav className="studio-nav__sections" aria-label={t('nav.aria')}>
        {sections.map((section, index) => (
          <div key={section.id} className="studio-nav__section">
            {index > 0 ? <div className="studio-nav__separator" aria-hidden /> : null}
            {section.headingKey ? (
              <p className="studio-nav__heading">{t(section.headingKey)}</p>
            ) : null}
            <ul className="studio-nav__list">
              {section.items.map((item) => (
                <li key={item.id}>
                  <NavLink
                    item={item}
                    active={activeId === item.id}
                    collapsed={collapsed}
                    onNavigate={onNavigate}
                  />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}
