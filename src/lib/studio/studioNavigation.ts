import {
  CHALLENGES_CAPABILITY,
  GUIDED_SESSIONS_CAPABILITY,
  RECIPES_CAPABILITY,
} from '@/lib/api/studioBootstrap';
import {
  CONTENT_REVIEW_HREF,
  CREATOR_UPDATES_NEW_HREF,
  CREATOR_UPDATES_REVIEW_HREF,
  DAILY_DISCOVERY_HREF,
  DAILY_QUOTES_HREF,
  SAFETY_PROFILES_HREF,
  resolveStudioHomeTab,
  studioHomeHref,
  studioHomeView,
  type StudioHomeTab,
} from '@/lib/studio/studioAreas';
import type { ParsedStudioAccess } from '@/lib/api/studioBootstrap';

export type StudioNavItemId =
  | 'create'
  | 'impact'
  | 'sessions'
  | 'challenges'
  | 'recipes'
  | 'updates'
  | 'updates-review'
  | 'content-review'
  | 'safety-profiles'
  | 'daily-discovery'
  | 'daily-quotes';

export type StudioNavSectionId = 'primary' | 'my-content' | 'content-management';

export type StudioNavIconId =
  | 'plus'
  | 'chart'
  | 'play'
  | 'flag'
  | 'recipe'
  | 'message'
  | 'messageCheck'
  | 'clipboard'
  | 'shield'
  | 'compass'
  | 'quote';

export type StudioNavItem = {
  id: StudioNavItemId;
  href: string;
  labelKey:
    | 'nav.create'
    | 'nav.impact'
    | 'nav.sessions'
    | 'nav.challenges'
    | 'nav.recipes'
    | 'nav.updates'
    | 'nav.communityUpdatesReview'
    | 'nav.practiceReview'
    | 'nav.safetyProfiles'
    | 'nav.dailyDiscovery'
    | 'nav.dailyQuotes';
  icon: StudioNavIconId;
};

export type StudioNavSection = {
  id: StudioNavSectionId;
  headingKey: 'nav.sectionMyContent' | 'nav.sectionManage' | null;
  items: StudioNavItem[];
};

type StudioNavAccess = Pick<
  ParsedStudioAccess,
  | 'enabled'
  | 'capabilities'
  | 'dailyDiscovery'
  | 'dailyQuotes'
  | 'contentReview'
  | 'creatorImpact'
  | 'creatorUpdates'
  | 'guidedSessionOnBehalf'
>;

/** Creator Updates editorial review destination in Content Management. */
export const CREATOR_UPDATES_REVIEW_NAV = {
  id: 'updates-review',
  href: CREATOR_UPDATES_REVIEW_HREF,
  implemented: true,
} as const;

export const STUDIO_NAV_CREATE_HREFS = {
  guidedSession: '/studio/guided-sessions/new',
  challenge: '/studio/challenges/new',
  recipe: '/studio/recipes/new',
  update: CREATOR_UPDATES_NEW_HREF,
} as const;

export const STUDIO_NAV_CAPABILITY_IDS = {
  sessions: GUIDED_SESSIONS_CAPABILITY,
  challenges: CHALLENGES_CAPABILITY,
  recipes: RECIPES_CAPABILITY,
} as const;

const CREATE_ITEM: StudioNavItem = {
  id: 'create',
  href: studioHomeHref('create'),
  labelKey: 'nav.create',
  icon: 'plus',
};

const IMPACT_ITEM: StudioNavItem = {
  id: 'impact',
  href: studioHomeHref('impact'),
  labelKey: 'nav.impact',
  icon: 'chart',
};

const SESSIONS_ITEM: StudioNavItem = {
  id: 'sessions',
  href: studioHomeHref('sessions'),
  labelKey: 'nav.sessions',
  icon: 'play',
};

const CHALLENGES_ITEM: StudioNavItem = {
  id: 'challenges',
  href: studioHomeHref('challenges'),
  labelKey: 'nav.challenges',
  icon: 'flag',
};

const RECIPES_ITEM: StudioNavItem = {
  id: 'recipes',
  href: studioHomeHref('recipes'),
  labelKey: 'nav.recipes',
  icon: 'recipe',
};

const UPDATES_ITEM: StudioNavItem = {
  id: 'updates',
  href: studioHomeHref('updates'),
  labelKey: 'nav.updates',
  icon: 'message',
};

const CONTENT_REVIEW_ITEM: StudioNavItem = {
  id: 'content-review',
  href: CONTENT_REVIEW_HREF,
  labelKey: 'nav.practiceReview',
  icon: 'clipboard',
};

const SAFETY_PROFILES_ITEM: StudioNavItem = {
  id: 'safety-profiles',
  href: SAFETY_PROFILES_HREF,
  labelKey: 'nav.safetyProfiles',
  icon: 'shield',
};

const DAILY_DISCOVERY_ITEM: StudioNavItem = {
  id: 'daily-discovery',
  href: DAILY_DISCOVERY_HREF,
  labelKey: 'nav.dailyDiscovery',
  icon: 'compass',
};

const DAILY_QUOTES_ITEM: StudioNavItem = {
  id: 'daily-quotes',
  href: DAILY_QUOTES_HREF,
  labelKey: 'nav.dailyQuotes',
  icon: 'quote',
};

const UPDATES_REVIEW_ITEM: StudioNavItem = {
  id: CREATOR_UPDATES_REVIEW_NAV.id,
  href: CREATOR_UPDATES_REVIEW_NAV.href,
  labelKey: 'nav.communityUpdatesReview',
  icon: 'messageCheck',
};

function pathStartsWith(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Visible sidebar sections. Empty sections are omitted. */
export function studioNavigationSections(
  access: StudioNavAccess | null | undefined,
): StudioNavSection[] {
  const home = studioHomeView(access);
  const sections: StudioNavSection[] = [];
  const primary: StudioNavItem[] = [];
  if (home.areas.length > 0 || home.showCreatorUpdates) primary.push(CREATE_ITEM);
  if (home.showCreatorImpact) primary.push(IMPACT_ITEM);
  if (primary.length > 0) {
    sections.push({ id: 'primary', headingKey: null, items: primary });
  }

  const mine: StudioNavItem[] = [];
  if (home.showSessionList) mine.push(SESSIONS_ITEM);
  if (home.showChallengeList) mine.push(CHALLENGES_ITEM);
  if (home.showRecipeList) mine.push(RECIPES_ITEM);
  if (home.showCreatorUpdates) mine.push(UPDATES_ITEM);
  if (mine.length > 0) {
    sections.push({ id: 'my-content', headingKey: 'nav.sectionMyContent', items: mine });
  }

  const manage: StudioNavItem[] = [];
  if (home.showContentReview) manage.push(CONTENT_REVIEW_ITEM);
  if (home.showSafetyProfiles) manage.push(SAFETY_PROFILES_ITEM);
  if (home.showDailyDiscovery) manage.push(DAILY_DISCOVERY_ITEM);
  if (home.showDailyQuotes) manage.push(DAILY_QUOTES_ITEM);
  if (CREATOR_UPDATES_REVIEW_NAV.implemented && home.showCreatorUpdatesReview) {
    manage.push(UPDATES_REVIEW_ITEM);
  }
  if (manage.length > 0) {
    sections.push({
      id: 'content-management',
      headingKey: 'nav.sectionManage',
      items: manage,
    });
  }
  return sections;
}

export function studioNavigationItemIds(
  access: StudioNavAccess | null | undefined,
): StudioNavItemId[] {
  return studioNavigationSections(access).flatMap((section) =>
    section.items.map((item) => item.id),
  );
}

/**
 * Active destination from the current URL. Unauthorized home tabs resolve
 * through the existing home-tab fallback and do not highlight a hidden item.
 */
export function resolveStudioNavActiveId(
  pathname: string,
  tab: string | null | undefined,
  access: StudioNavAccess | null | undefined,
): StudioNavItemId | 'manage' | null {
  if (pathStartsWith(pathname, CONTENT_REVIEW_HREF)) return 'content-review';
  if (pathStartsWith(pathname, SAFETY_PROFILES_HREF)) return 'safety-profiles';
  if (pathStartsWith(pathname, DAILY_DISCOVERY_HREF)) return 'daily-discovery';
  if (pathStartsWith(pathname, DAILY_QUOTES_HREF)) return 'daily-quotes';
  if (pathStartsWith(pathname, CREATOR_UPDATES_REVIEW_HREF)) return 'updates-review';
  if (
    pathname === STUDIO_NAV_CREATE_HREFS.guidedSession ||
    pathname === STUDIO_NAV_CREATE_HREFS.challenge ||
    pathname === STUDIO_NAV_CREATE_HREFS.recipe ||
    pathname === CREATOR_UPDATES_NEW_HREF
  ) {
    return 'create';
  }
  if (pathStartsWith(pathname, '/studio/guided-sessions')) return 'sessions';
  if (pathStartsWith(pathname, '/studio/challenges')) return 'challenges';
  if (pathStartsWith(pathname, '/studio/recipes')) return 'recipes';
  if (pathStartsWith(pathname, '/studio/updates')) return 'updates';

  if (pathname !== '/studio') return null;
  const resolved: StudioHomeTab = resolveStudioHomeTab(tab, access);
  if (resolved === 'daily-discovery') return 'daily-discovery';
  if (resolved === 'manage') return 'manage';
  return resolved;
}

export function studioNavLogicalSide(dir: 'rtl' | 'ltr'): 'right' | 'left' {
  return dir === 'rtl' ? 'right' : 'left';
}
