import {
  CHALLENGES_CAPABILITY,
  GUIDED_SESSIONS_CAPABILITY,
  RECIPES_CAPABILITY,
  hasContentReviewStudioAccess,
  hasCreatorImpactStudioAccess,
  hasCreatorUpdatesReviewStudioAccess,
  hasCreatorUpdatesStudioAccess,
  hasDailyDiscoveryStudioAccess,
  hasDailyQuotesStudioAccess,
  hasSafetyLibraryStudioAccess,
  hasStudioCapability,
  type ContentReviewStudioAccess,
  type CreatorImpactStudioAccess,
  type CreatorUpdatesStudioAccess,
  type DailyDiscoveryStudioAccess,
  type DailyQuotesStudioAccess,
  type ParsedStudioAccess,
  type StudioCapabilities,
  type StudioCapabilityId,
} from '@/lib/api/studioBootstrap';

/**
 * Known Studio areas. A future area is added here with its capability id.
 * Screens read this list instead of copying permission checks.
 *
 * Daily Discovery, Daily Quotes, and Content Review are listed separately:
 * they use Django model perms on `studio_access.daily_discovery`,
 * `studio_access.daily_quotes`, and `studio_access.content_review`,
 * not a `capabilities` row.
 */
export type StudioAreaDefinition = {
  capability: StudioCapabilityId;
  createHref: string;
  manageHref: string;
  titleKey: 'create.guidedSessionTitle' | 'create.challengeTitle' | 'create.recipeTitle';
  descriptionKey: 'create.guidedSessionDesc' | 'create.challengeDesc' | 'create.recipeDesc';
  actionKey: 'create.guidedSessionAction' | 'create.challengeAction' | 'create.recipeAction';
  manageLabelKey: 'home.tabSessions' | 'home.tabChallenges' | 'home.tabRecipes';
};

export const DAILY_DISCOVERY_HREF = '/studio/daily-discovery';
export const DAILY_DISCOVERY_SPECIAL_HREF = '/studio/daily-discovery/special';
export const DAILY_DISCOVERY_LIBRARY_HREF = '/studio/daily-discovery/library';
export const DAILY_QUOTES_HREF = '/studio/daily-quotes';
export const DAILY_QUOTES_NEW_HREF = '/studio/daily-quotes/new';
export const CONTENT_REVIEW_HREF = '/studio/content-review';
export const SAFETY_PROFILES_HREF = '/studio/safety-profiles';
export const SAFETY_PROFILES_NEW_HREF = '/studio/safety-profiles/new';
export const CREATOR_UPDATES_NEW_HREF = '/studio/updates/new';
export const CREATOR_UPDATES_REVIEW_HREF = '/studio/updates/review';

export function creatorUpdateHref(id: number | string): string {
  return `/studio/updates/${id}`;
}

export function contentReviewSessionHref(
  id: number | string,
  returnTo?: string | null,
): string {
  const base = `${CONTENT_REVIEW_HREF}/sessions/${id}`;
  if (!returnTo) return base;
  const params = new URLSearchParams();
  params.set('returnTo', returnTo);
  return `${base}?${params.toString()}`;
}

export function safetyProfileHref(id: number | string): string {
  return `${SAFETY_PROFILES_HREF}/${id}`;
}

export type StudioHomeTab =
  | 'create'
  | 'impact'
  | 'sessions'
  | 'challenges'
  | 'recipes'
  | 'updates'
  | 'manage'
  | 'daily-discovery';

export const STUDIO_CONTENT_MANAGEMENT_TAB = 'manage' as const;

/** Home tab in the URL. Create is the address without a tab parameter. */
export function studioHomeHref(tab: StudioHomeTab = 'create'): string {
  if (tab === 'create') return '/studio';
  return `/studio?tab=${tab}`;
}

/** Management tools return here so the Content Management tab stays selected. */
export const CONTENT_MANAGEMENT_HREF = studioHomeHref(STUDIO_CONTENT_MANAGEMENT_TAB);

export const STUDIO_AREAS: readonly StudioAreaDefinition[] = [
  {
    capability: GUIDED_SESSIONS_CAPABILITY,
    createHref: '/studio/guided-sessions/new',
    manageHref: studioHomeHref('sessions'),
    titleKey: 'create.guidedSessionTitle',
    descriptionKey: 'create.guidedSessionDesc',
    actionKey: 'create.guidedSessionAction',
    manageLabelKey: 'home.tabSessions',
  },
  {
    capability: CHALLENGES_CAPABILITY,
    createHref: '/studio/challenges/new',
    manageHref: studioHomeHref('challenges'),
    titleKey: 'create.challengeTitle',
    descriptionKey: 'create.challengeDesc',
    actionKey: 'create.challengeAction',
    manageLabelKey: 'home.tabChallenges',
  },
  {
    capability: RECIPES_CAPABILITY,
    createHref: '/studio/recipes/new',
    manageHref: studioHomeHref('recipes'),
    titleKey: 'create.recipeTitle',
    descriptionKey: 'create.recipeDesc',
    actionKey: 'create.recipeAction',
    manageLabelKey: 'home.tabRecipes',
  },
];

const HOME_TAB_CAPABILITY = {
  sessions: GUIDED_SESSIONS_CAPABILITY,
  challenges: CHALLENGES_CAPABILITY,
  recipes: RECIPES_CAPABILITY,
} as const satisfies Record<
  Exclude<StudioHomeTab, 'create' | 'impact' | 'updates' | 'manage' | 'daily-discovery'>,
  StudioCapabilityId
>;

type StudioHomeAccess = Pick<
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

export function hasStudioContentManagementAccess(
  access: StudioHomeAccess | null | undefined,
): boolean {
  return (
    hasContentReviewStudioAccess(access) ||
    hasSafetyLibraryStudioAccess(access) ||
    hasDailyDiscoveryStudioAccess(access) ||
    hasDailyQuotesStudioAccess(access) ||
    hasCreatorUpdatesReviewStudioAccess(access)
  );
}

/** Landing tab when the URL does not name an authorized section. */
export function defaultStudioHomeTab(
  access: StudioHomeAccess | null | undefined,
): StudioHomeTab {
  if (!access?.enabled) return 'create';
  if (areasForStudioHome(access).length > 0) return 'create';
  if (hasCreatorUpdatesStudioAccess(access)) return 'create';
  if (hasStudioContentManagementAccess(access)) return 'manage';
  if (hasCreatorImpactStudioAccess(access)) return 'impact';
  return 'create';
}

/**
 * The requested tab opens only when that area is authorized.
 * `daily-discovery` remains a valid deep link even without a nav tab.
 * Any other value, including a missing or unknown parameter, falls back
 * to Create for creators and Content Management for management-only users.
 */
export function resolveStudioHomeTab(
  requested: string | null | undefined,
  access: StudioHomeAccess | null | undefined,
): StudioHomeTab {
  if (requested === 'manage') {
    if (hasStudioContentManagementAccess(access)) return 'manage';
    return defaultStudioHomeTab(access);
  }
  if (requested === 'daily-discovery') {
    if (hasDailyDiscoveryStudioAccess(access)) return 'daily-discovery';
    return defaultStudioHomeTab(access);
  }
  if (requested === 'impact') {
    if (hasCreatorImpactStudioAccess(access)) return 'impact';
    return defaultStudioHomeTab(access);
  }
  if (requested === 'updates') {
    if (hasCreatorUpdatesStudioAccess(access)) return 'updates';
    return defaultStudioHomeTab(access);
  }
  if (requested === 'sessions') {
    if (shouldLoadGuidedSessionsWorkspace(access)) return 'sessions';
    return defaultStudioHomeTab(access);
  }
  if (requested === 'challenges' || requested === 'recipes') {
    if (shouldLoadStudioArea(HOME_TAB_CAPABILITY[requested], access)) return requested;
  }
  return defaultStudioHomeTab(access);
}

export function studioAreaManageHref(capability: StudioCapabilityId): string {
  return STUDIO_AREAS.find((area) => area.capability === capability)?.manageHref ?? '/studio';
}

export function areasForCapabilities(capabilities: StudioCapabilities): StudioAreaDefinition[] {
  return STUDIO_AREAS.filter((area) => capabilities[area.capability] === true);
}

export function areasForStudioHome(
  access: Pick<ParsedStudioAccess, 'capabilities' | 'guidedSessionOnBehalf'> | null | undefined,
): StudioAreaDefinition[] {
  const areas = areasForCapabilities(access?.capabilities ?? {
    guided_sessions: false,
    challenges: false,
    recipes: false,
  });
  if (
    access?.guidedSessionOnBehalf?.canCreate === true &&
    !areas.some((area) => area.capability === GUIDED_SESSIONS_CAPABILITY)
  ) {
    const guided = STUDIO_AREAS.find((area) => area.capability === GUIDED_SESSIONS_CAPABILITY);
    return guided ? [guided, ...areas] : areas;
  }
  return areas;
}

export function shouldLoadStudioArea(
  capability: StudioCapabilityId,
  access: Pick<ParsedStudioAccess, 'enabled' | 'capabilities'> | null | undefined,
): boolean {
  return hasStudioCapability(access, capability);
}

export function shouldLoadGuidedSessionsWorkspace(
  access:
    | Pick<ParsedStudioAccess, 'enabled' | 'capabilities' | 'guidedSessionOnBehalf'>
    | null
    | undefined,
): boolean {
  if (!access?.enabled) return false;
  return (
    hasStudioCapability(access, GUIDED_SESSIONS_CAPABILITY) ||
    access.guidedSessionOnBehalf?.canCreate === true
  );
}

export type StudioHomeView = {
  areas: StudioAreaDefinition[];
  showSessionList: boolean;
  showChallengeList: boolean;
  showRecipeList: boolean;
  showDailyDiscovery: boolean;
  dailyDiscovery: DailyDiscoveryStudioAccess;
  showDailyQuotes: boolean;
  dailyQuotes: DailyQuotesStudioAccess;
  showContentReview: boolean;
  contentReview: ContentReviewStudioAccess;
  showSafetyProfiles: boolean;
  showContentManagement: boolean;
  showCreatorImpact: boolean;
  creatorImpact: CreatorImpactStudioAccess;
  showCreatorUpdates: boolean;
  creatorUpdates: CreatorUpdatesStudioAccess;
  showCreatorUpdatesReview: boolean;
  showNeutralEmpty: boolean;
};

/** Home rendering. Unauthorized areas are omitted, not shown as active. */
export function studioHomeView(
  access:
    | Pick<
        ParsedStudioAccess,
        | 'enabled'
        | 'capabilities'
        | 'dailyDiscovery'
        | 'dailyQuotes'
        | 'contentReview'
        | 'creatorImpact'
        | 'creatorUpdates'
        | 'guidedSessionOnBehalf'
      >
    | null
    | undefined,
): StudioHomeView {
  const emptyDaily = { can_edit: false, can_publish: false };
  const emptyQuotes = { can_edit: false, can_publish: false };
  const emptyReview = {
    can_review: false,
    can_publish: false,
    can_confirm_safety: false,
    can_approve_safety_profiles: false,
    can_edit_safety_drafts: false,
  };
  const emptyImpact = { enabled: false };
  const emptyUpdates = {
    enabled: false,
    canCreate: false,
    canReview: false,
    canPublish: false,
    canPublishAsInigo: false,
    canCreateOnBehalf: false,
  };
  if (!access?.enabled) {
    return {
      areas: [],
      showSessionList: false,
      showChallengeList: false,
      showRecipeList: false,
      showDailyDiscovery: false,
      dailyDiscovery: emptyDaily,
      showDailyQuotes: false,
      dailyQuotes: emptyQuotes,
      showContentReview: false,
      contentReview: emptyReview,
      showSafetyProfiles: false,
      showContentManagement: false,
      showCreatorImpact: false,
      creatorImpact: emptyImpact,
      showCreatorUpdates: false,
      creatorUpdates: emptyUpdates,
      showCreatorUpdatesReview: false,
      showNeutralEmpty: false,
    };
  }
  const areas = areasForStudioHome(access);
  const showDailyDiscovery = hasDailyDiscoveryStudioAccess(access);
  const showDailyQuotes = hasDailyQuotesStudioAccess(access);
  const showContentReview = hasContentReviewStudioAccess(access);
  const showSafetyProfiles = hasSafetyLibraryStudioAccess(access);
  const showCreatorImpact = hasCreatorImpactStudioAccess(access);
  const showCreatorUpdates = hasCreatorUpdatesStudioAccess(access);
  const showCreatorUpdatesReview = hasCreatorUpdatesReviewStudioAccess(access);
  return {
    areas,
    showSessionList: areas.some((area) => area.capability === GUIDED_SESSIONS_CAPABILITY),
    showChallengeList: areas.some((area) => area.capability === CHALLENGES_CAPABILITY),
    showRecipeList: areas.some((area) => area.capability === RECIPES_CAPABILITY),
    showDailyDiscovery,
    dailyDiscovery: showDailyDiscovery
      ? {
          can_edit: access.dailyDiscovery.can_edit === true,
          can_publish: access.dailyDiscovery.can_publish === true,
        }
      : emptyDaily,
    showDailyQuotes,
    dailyQuotes: showDailyQuotes
      ? {
          can_edit: access.dailyQuotes.can_edit === true,
          can_publish: access.dailyQuotes.can_publish === true,
        }
      : emptyQuotes,
    showContentReview,
    contentReview: showSafetyProfiles
      ? {
          can_review: access.contentReview.can_review === true,
          can_publish: access.contentReview.can_publish === true,
          can_confirm_safety: access.contentReview.can_confirm_safety === true,
          can_approve_safety_profiles:
            access.contentReview.can_approve_safety_profiles === true,
          can_edit_safety_drafts: access.contentReview.can_edit_safety_drafts === true,
        }
      : emptyReview,
    showSafetyProfiles,
    showContentManagement:
      showDailyDiscovery ||
      showDailyQuotes ||
      showContentReview ||
      showSafetyProfiles ||
      showCreatorUpdatesReview,
    showCreatorImpact,
    creatorImpact: showCreatorImpact ? { enabled: true } : emptyImpact,
    showCreatorUpdates,
    creatorUpdates: showCreatorUpdates
      ? {
          enabled: true,
          canCreate: access.creatorUpdates.canCreate === true,
          canReview: access.creatorUpdates.canReview === true,
          canPublish: access.creatorUpdates.canPublish === true,
          canPublishAsInigo: access.creatorUpdates.canPublishAsInigo === true,
          canCreateOnBehalf: access.creatorUpdates.canCreateOnBehalf === true,
          canUploadVideo: access.creatorUpdates.canUploadVideo === true,
          video: access.creatorUpdates.video,
        }
      : emptyUpdates,
    showCreatorUpdatesReview,
    showNeutralEmpty:
      areas.length === 0 &&
      !showDailyDiscovery &&
      !showDailyQuotes &&
      !showContentReview &&
      !showSafetyProfiles &&
      !showCreatorImpact &&
      !showCreatorUpdates &&
      !showCreatorUpdatesReview,
  };
}
