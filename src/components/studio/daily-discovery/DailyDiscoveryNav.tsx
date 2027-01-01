'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  DAILY_DISCOVERY_HREF,
  DAILY_DISCOVERY_LIBRARY_HREF,
  DAILY_DISCOVERY_SPECIAL_HREF,
} from '@/lib/studio/studioAreas';

const tabs = [
  { key: 'navAnnual', href: DAILY_DISCOVERY_HREF },
  { key: 'navSpecial', href: DAILY_DISCOVERY_SPECIAL_HREF },
  { key: 'navLibrary', href: DAILY_DISCOVERY_LIBRARY_HREF },
] as const;

export default function DailyDiscoveryNav({ active }: { active: (typeof tabs)[number]['key'] }) {
  const t = useTranslations('dailyDiscovery');
  return (
    <nav className="studio-dd-nav" aria-label={t('areaNavLabel')}>
      {tabs.map(({ key, href }) => (
        <Link
          key={key}
          href={href}
          className={key === active ? 'studio-dd-nav__link studio-dd-nav__link--active' : 'studio-dd-nav__link'}
          aria-current={key === active ? 'page' : undefined}
        >
          {t(key)}
        </Link>
      ))}
    </nav>
  );
}
