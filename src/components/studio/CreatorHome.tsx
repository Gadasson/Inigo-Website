'use client';

import type { ComponentType } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { GUIDED_SESSIONS_CAPABILITY, type StudioCapabilityId } from '@/lib/api/studioBootstrap';
import {
  DAILY_DISCOVERY_HREF,
  DAILY_QUOTES_HREF,
  studioHomeView,
  resolveStudioHomeTab,
  type StudioHomeTab,
} from '@/lib/studio/studioAreas';
import MyGuidedSessions from './MyGuidedSessions';
import MyChallenges from './challenges/MyChallenges';
import MyRecipes from './recipes/MyRecipes';
import DailyDiscoveryBoard from './daily-discovery/DailyDiscoveryBoard';

type IconProps = { className?: string };

function GuidedSessionIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M10.25 8.25v7.5l6-4.5-6-3Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="0.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DailyDiscoveryIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="4.5" y="5" width="15" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.75" />
      <path d="M8 3.5v3M16 3.5v3M4.5 9.5h15" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="12" cy="14" r="1.75" fill="currentColor" />
    </svg>
  );
}

function DailyQuotesIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M7.2 8.4c0-1.7 1.5-3 3.4-3h2.8c1.9 0 3.4 1.3 3.4 3 0 1.5-1.2 2.7-2.8 3l-2.6.6c-.7.2-1.2.7-1.2 1.4v.4"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M16.8 15.6c0 1.7-1.5 3-3.4 3h-2.8c-1.9 0-3.4-1.3-3.4-3 0-1.5 1.2-2.7 2.8-3l2.6-.6c.7-.2 1.2-.7 1.2-1.4v-.4"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

const AREA_ICONS: Partial<Record<StudioCapabilityId, ComponentType<IconProps>>> = {
  [GUIDED_SESSIONS_CAPABILITY]: GuidedSessionIcon,
};

export default function CreatorHome() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const t = useTranslations();
  const { enabled, capabilities, dailyDiscovery, dailyQuotes } = useStudioAccess();
  const home = studioHomeView({ enabled, capabilities, dailyDiscovery, dailyQuotes });
  const visibleTab: StudioHomeTab = resolveStudioHomeTab(searchParams.get('tab'), {
    enabled,
    capabilities,
    dailyDiscovery,
    dailyQuotes,
  });
  const sessionsTabVisible = home.showSessionList;
  const challengesTabVisible = home.showChallengeList;
  const recipesTabVisible = home.showRecipeList;
  const dailyDiscoveryTabVisible = home.showDailyDiscovery;

  const setActiveTab = (tab: StudioHomeTab) => {
    const params = new URLSearchParams(searchParams.toString());
    if (tab === 'create') {
      params.delete('tab');
    } else {
      params.set('tab', tab);
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container">
        <header
          className={`studio-workspace__intro${
            visibleTab === 'create' ? '' : ' studio-workspace__intro--compact'
          }`}
        >
          {home.showNeutralEmpty ? (
            <>
              <h1 className="studio-workspace__title">{t('home.noAreasTitle')}</h1>
              <p className="studio-workspace__lede">{t('home.noAreasBody')}</p>
            </>
          ) : visibleTab === 'create' ? (
            <>
              <p className="studio-workspace__greeting">{t('home.greeting')}</p>
              <h1 className="studio-workspace__title">{t('home.createTitle')}</h1>
              <p className="studio-workspace__lede">{t('home.createLede')}</p>
            </>
          ) : visibleTab === 'challenges' ? (
            <>
              <h1 className="studio-workspace__title">{t('home.challengesTitle')}</h1>
              <p className="studio-workspace__lede">{t('home.challengesLede')}</p>
            </>
          ) : visibleTab === 'recipes' ? (
            <>
              <h1 className="studio-workspace__title">{t('home.recipesTitle')}</h1>
              <p className="studio-workspace__lede">{t('home.recipesLede')}</p>
            </>
          ) : visibleTab === 'daily-discovery' ? (
            <>
              <h1 className="studio-workspace__title">{t('home.dailyDiscoveryTitle')}</h1>
              <p className="studio-workspace__lede">{t('home.dailyDiscoveryLede')}</p>
            </>
          ) : (
            <>
              <h1 className="studio-workspace__title">{t('home.sessionsTitle')}</h1>
              <p className="studio-workspace__lede">{t('home.sessionsLede')}</p>
            </>
          )}
        </header>

        {home.showNeutralEmpty ? null : (
          <nav className="studio-workspace__tabs" aria-label="Studio sections">
            <button
              type="button"
              className={`studio-workspace__tab${
                visibleTab === 'create' ? ' studio-workspace__tab--active' : ''
              }`}
              aria-current={visibleTab === 'create' ? 'page' : undefined}
              onClick={() => setActiveTab('create')}
            >
              {t('home.tabCreate')}
            </button>
            {sessionsTabVisible ? (
              <button
                type="button"
                className={`studio-workspace__tab${
                  visibleTab === 'sessions' ? ' studio-workspace__tab--active' : ''
                }`}
                aria-current={visibleTab === 'sessions' ? 'page' : undefined}
                onClick={() => setActiveTab('sessions')}
              >
                {t('home.tabSessions')}
              </button>
            ) : null}
            {challengesTabVisible ? (
              <button
                type="button"
                className={`studio-workspace__tab${
                  visibleTab === 'challenges' ? ' studio-workspace__tab--active' : ''
                }`}
                aria-current={visibleTab === 'challenges' ? 'page' : undefined}
                onClick={() => setActiveTab('challenges')}
              >
                {t('home.tabChallenges')}
              </button>
            ) : null}
            {recipesTabVisible ? (
              <button
                type="button"
                className={`studio-workspace__tab${
                  visibleTab === 'recipes' ? ' studio-workspace__tab--active' : ''
                }`}
                aria-current={visibleTab === 'recipes' ? 'page' : undefined}
                onClick={() => setActiveTab('recipes')}
              >
                {t('home.tabRecipes')}
              </button>
            ) : null}
            {dailyDiscoveryTabVisible ? (
              <button
                type="button"
                className={`studio-workspace__tab${
                  visibleTab === 'daily-discovery' ? ' studio-workspace__tab--active' : ''
                }`}
                aria-current={visibleTab === 'daily-discovery' ? 'page' : undefined}
                onClick={() => setActiveTab('daily-discovery')}
              >
                {t('home.tabDailyDiscovery')}
              </button>
            ) : null}
          </nav>
        )}

        {home.showNeutralEmpty ? null : visibleTab === 'create' ? (
          <section className="studio-workspace__create" aria-labelledby="studio-create-heading">
            <h2 id="studio-create-heading" className="visually-hidden">
              Create
            </h2>
            <ul className="studio-workspace__cards">
              {home.areas.map((area) => {
                const Icon = AREA_ICONS[area.capability];
                return (
                  <li key={area.capability}>
                    <Link href={area.createHref} className="studio-card-link">
                      <article className="studio-card studio-card--active">
                        {Icon ? (
                          <div className="studio-card__icon-wrap" aria-hidden>
                            <Icon className="studio-card__icon" />
                          </div>
                        ) : null}
                        <div className="studio-card__body">
                          <div className="studio-card__heading-row">
                            <h3 className="studio-card__title">{t(area.titleKey)}</h3>
                          </div>
                          <p className="studio-card__desc">{t(area.descriptionKey)}</p>
                          <span className="studio-card__cta">
                            {t(area.actionKey)}
                            <span className="studio-card__cta-arrow" aria-hidden>
                              →
                            </span>
                          </span>
                        </div>
                      </article>
                    </Link>
                  </li>
                );
              })}
              {home.showDailyDiscovery ? (
                <li key="daily-discovery">
                  <Link href={DAILY_DISCOVERY_HREF} className="studio-card-link">
                    <article className="studio-card studio-card--active">
                      <div className="studio-card__icon-wrap" aria-hidden>
                        <DailyDiscoveryIcon className="studio-card__icon" />
                      </div>
                      <div className="studio-card__body">
                        <div className="studio-card__heading-row">
                          <h3 className="studio-card__title">{t('create.dailyDiscoveryTitle')}</h3>
                        </div>
                        <p className="studio-card__desc">{t('create.dailyDiscoveryDesc')}</p>
                        <span className="studio-card__cta">
                          {t('create.dailyDiscoveryAction')}
                          <span className="studio-card__cta-arrow" aria-hidden>
                            →
                          </span>
                        </span>
                      </div>
                    </article>
                  </Link>
                </li>
              ) : null}
              {home.showDailyQuotes ? (
                <li key="daily-quotes">
                  <Link href={DAILY_QUOTES_HREF} className="studio-card-link">
                    <article className="studio-card studio-card--active">
                      <div className="studio-card__icon-wrap" aria-hidden>
                        <DailyQuotesIcon className="studio-card__icon" />
                      </div>
                      <div className="studio-card__body">
                        <div className="studio-card__heading-row">
                          <h3 className="studio-card__title">{t('create.dailyQuotesTitle')}</h3>
                        </div>
                        <p className="studio-card__desc">{t('create.dailyQuotesDesc')}</p>
                        <span className="studio-card__cta">
                          {t('create.dailyQuotesAction')}
                          <span className="studio-card__cta-arrow" aria-hidden>
                            →
                          </span>
                        </span>
                      </div>
                    </article>
                  </Link>
                </li>
              ) : null}
            </ul>
          </section>
        ) : visibleTab === 'sessions' ? (
          <MyGuidedSessions active />
        ) : visibleTab === 'challenges' ? (
          <MyChallenges active embedded />
        ) : visibleTab === 'recipes' ? (
          <MyRecipes active embedded />
        ) : (
          <DailyDiscoveryBoard embedded />
        )}
      </div>
    </main>
  );
}
