'use client';

import type { ComponentType } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import {
  CHALLENGES_CAPABILITY,
  GUIDED_SESSIONS_CAPABILITY,
  RECIPES_CAPABILITY,
  type StudioCapabilityId,
} from '@/lib/api/studioBootstrap';
import {
  CONTENT_REVIEW_HREF,
  DAILY_DISCOVERY_HREF,
  DAILY_QUOTES_HREF,
  SAFETY_PROFILES_HREF,
  studioHomeView,
  resolveStudioHomeTab,
  type StudioHomeTab,
} from '@/lib/studio/studioAreas';
import MyGuidedSessions from './MyGuidedSessions';
import MyChallenges from './challenges/MyChallenges';
import MyRecipes from './recipes/MyRecipes';
import DailyDiscoveryBoard from './daily-discovery/DailyDiscoveryBoard';
import CreatorImpactDashboard from './impact/CreatorImpactDashboard';

type HomeCardProps = {
  href: string;
  icon: ComponentType<IconProps>;
  title: string;
  description: string;
  action: string;
};

function StudioHomeCard({ href, icon: Icon, title, description, action }: HomeCardProps) {
  return (
    <li>
      <Link href={href} className="studio-card-link">
        <article className="studio-card studio-card--active">
          <div className="studio-card__icon-wrap" aria-hidden>
            <Icon className="studio-card__icon" />
          </div>
          <div className="studio-card__body">
            <div className="studio-card__heading-row">
              <h3 className="studio-card__title">{title}</h3>
            </div>
            <p className="studio-card__desc">{description}</p>
            <span className="studio-card__cta">
              {action}
              <span className="studio-card__cta-arrow" aria-hidden>
                →
              </span>
            </span>
          </div>
        </article>
      </Link>
    </li>
  );
}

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

function ContentReviewIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="5" y="4" width="14" height="16" rx="2.5" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M8.5 9.5h7M8.5 13h5M9.2 17.2l1.5 1.4 3.6-3.8"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ChallengeIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M7 20.5V5.25M7 5.25h8.4c.7 0 1.1.8.7 1.35L14.4 9l1.7 2.4c.4.55 0 1.35-.7 1.35H7"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function RecipeIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M8 4.5h8.2A1.8 1.8 0 0 1 18 6.3V19a1.5 1.5 0 0 1-1.5 1.5H8A2.5 2.5 0 0 1 5.5 18V7A2.5 2.5 0 0 1 8 4.5Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M9 9h6.5M9 12.25h6.5M9 15.5h4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

function SafetyProfilesIcon({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 3.5 19 7v5.5c0 4.2-2.8 7.2-7 8.5-4.2-1.3-7-4.3-7-8.5V7l7-3.5Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M9.5 12.2 11.2 14l3.5-4"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const AREA_ICONS: Partial<Record<StudioCapabilityId, ComponentType<IconProps>>> = {
  [GUIDED_SESSIONS_CAPABILITY]: GuidedSessionIcon,
  [CHALLENGES_CAPABILITY]: ChallengeIcon,
  [RECIPES_CAPABILITY]: RecipeIcon,
};

export default function CreatorHome() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const t = useTranslations();
  const {
    enabled,
    capabilities,
    dailyDiscovery,
    dailyQuotes,
    contentReview,
    creatorImpact,
    guidedSessionOnBehalf,
  } = useStudioAccess();
  const home = studioHomeView({
    enabled,
    capabilities,
    dailyDiscovery,
    dailyQuotes,
    contentReview,
    creatorImpact,
    guidedSessionOnBehalf,
  });
  const visibleTab: StudioHomeTab = resolveStudioHomeTab(searchParams.get('tab'), {
    enabled,
    capabilities,
    dailyDiscovery,
    dailyQuotes,
    contentReview,
    creatorImpact,
    guidedSessionOnBehalf,
  });
  const createTabVisible = home.areas.length > 0;
  const impactTabVisible = home.showCreatorImpact;
  const sessionsTabVisible = home.showSessionList;
  const challengesTabVisible = home.showChallengeList;
  const recipesTabVisible = home.showRecipeList;
  const contentManagementTabVisible = home.showContentManagement;
  const contentManagementActive =
    visibleTab === 'manage' || visibleTab === 'daily-discovery';
  const createIntroActive = visibleTab === 'create' || visibleTab === 'manage';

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
            createIntroActive ? '' : ' studio-workspace__intro--compact'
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
          ) : visibleTab === 'manage' ? (
            <>
              <h1 className="studio-workspace__title">{t('home.manageTitle')}</h1>
              <p className="studio-workspace__lede">{t('home.manageLede')}</p>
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
          ) : visibleTab === 'impact' ? (
            <>
              <h1 className="studio-workspace__title">{t('home.impactTitle')}</h1>
              <p className="studio-workspace__lede">{t('home.impactLede')}</p>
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
            {createTabVisible ? (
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
            ) : null}
            {impactTabVisible ? (
              <button
                type="button"
                className={`studio-workspace__tab${
                  visibleTab === 'impact' ? ' studio-workspace__tab--active' : ''
                }`}
                aria-current={visibleTab === 'impact' ? 'page' : undefined}
                onClick={() => setActiveTab('impact')}
              >
                {t('home.tabImpact')}
              </button>
            ) : null}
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
            {contentManagementTabVisible ? (
              <button
                type="button"
                className={`studio-workspace__tab${
                  contentManagementActive ? ' studio-workspace__tab--active' : ''
                }`}
                aria-current={contentManagementActive ? 'page' : undefined}
                onClick={() => setActiveTab('manage')}
              >
                {t('home.tabManage')}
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
                if (!Icon) return null;
                return (
                  <StudioHomeCard
                    key={area.capability}
                    href={area.createHref}
                    icon={Icon}
                    title={t(area.titleKey)}
                    description={t(area.descriptionKey)}
                    action={t(area.actionKey)}
                  />
                );
              })}
            </ul>
          </section>
        ) : visibleTab === 'manage' ? (
          <section className="studio-workspace__create" aria-labelledby="studio-manage-heading">
            <h2 id="studio-manage-heading" className="visually-hidden">
              {t('home.tabManage')}
            </h2>
            <ul className="studio-workspace__cards studio-workspace__cards--manage">
              {home.showContentReview ? (
                <StudioHomeCard
                  key="content-review"
                  href={CONTENT_REVIEW_HREF}
                  icon={ContentReviewIcon}
                  title={t('create.contentReviewTitle')}
                  description={t('create.contentReviewDesc')}
                  action={t('create.contentReviewAction')}
                />
              ) : null}
              {home.showSafetyProfiles ? (
                <StudioHomeCard
                  key="safety-profiles"
                  href={SAFETY_PROFILES_HREF}
                  icon={SafetyProfilesIcon}
                  title={t('create.safetyProfilesTitle')}
                  description={t('create.safetyProfilesDesc')}
                  action={t('create.safetyProfilesAction')}
                />
              ) : null}
              {home.showDailyDiscovery ? (
                <StudioHomeCard
                  key="daily-discovery"
                  href={DAILY_DISCOVERY_HREF}
                  icon={DailyDiscoveryIcon}
                  title={t('create.dailyDiscoveryTitle')}
                  description={t('create.dailyDiscoveryDesc')}
                  action={t('create.dailyDiscoveryAction')}
                />
              ) : null}
              {home.showDailyQuotes ? (
                <StudioHomeCard
                  key="daily-quotes"
                  href={DAILY_QUOTES_HREF}
                  icon={DailyQuotesIcon}
                  title={t('create.dailyQuotesTitle')}
                  description={t('create.dailyQuotesDesc')}
                  action={t('create.dailyQuotesAction')}
                />
              ) : null}
            </ul>
          </section>
        ) : visibleTab === 'impact' ? (
          <CreatorImpactDashboard active />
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
