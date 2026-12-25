import { studioFetch } from '@/lib/api/studioApiClient';
import {
  EMPTY_STUDIO_AI_ACCESS,
  parseStudioAiAccess,
  type StudioAiAccess,
} from '@/lib/api/studioAi';
import {
  EMPTY_GUIDED_SESSION_ON_BEHALF_ACCESS,
  parseGuidedSessionOnBehalfAccess,
  type GuidedSessionOnBehalfAccess,
} from '@/lib/api/studioGuidedSessionOnBehalf';

/** Django bootstrap endpoint — verifies Firebase token and reports Studio access. */
export const STUDIO_BOOTSTRAP_PATH = '/api/me/bootstrap/';

/** Studio capabilities the product implements today. */
export const GUIDED_SESSIONS_CAPABILITY = 'guided_sessions' as const;
export const CHALLENGES_CAPABILITY = 'challenges' as const;
export const RECIPES_CAPABILITY = 'recipes' as const;

export type StudioCapabilityId =
  | typeof GUIDED_SESSIONS_CAPABILITY
  | typeof CHALLENGES_CAPABILITY
  | typeof RECIPES_CAPABILITY;

export type StudioCapabilities = Record<StudioCapabilityId, boolean>;

export type StudioPublishingLimits = {
  /** Null means the server did not set a cooldown. */
  creator_publish_cooldown_hours: number | null;
  /** Null means the server did not set a live-session cap. */
  creator_max_live_guided_sessions: number | null;
};

/**
 * Daily Discovery Studio perms from Django model permissions.
 * Independent of `capabilities` / UserStudioCapability rows.
 */
export type DailyDiscoveryStudioAccess = {
  can_edit: boolean;
  can_publish: boolean;
};

/**
 * Daily Quotes Studio perms from Django model permissions.
 * Independent of `capabilities` / UserStudioCapability rows and of Daily Discovery.
 */
export type DailyQuotesStudioAccess = {
  can_edit: boolean;
  can_publish: boolean;
};

/**
 * Content Review Studio perms from Django model permissions.
 * Independent of `capabilities` / UserStudioCapability rows.
 * Session queue/detail reads require can_review or can_publish.
 * Safety-library-only accounts may have edit/approve/confirm without review.
 */
export type ContentReviewStudioAccess = {
  can_review: boolean;
  can_publish: boolean;
  can_confirm_safety: boolean;
  can_approve_safety_profiles: boolean;
  can_edit_safety_drafts: boolean;
};

export type StudioAccessContract = 'capabilities' | 'legacy' | 'invalid';

/**
 * One parsed view of `studio_access` for the whole Studio UI.
 * Only `enabled` opens the Studio. Only a capability that is boolean true
 * opens that area. Daily Discovery, Daily Quotes, and Content Review use
 * their own perm objects.
 */
export type ParsedStudioAccess = {
  contract: StudioAccessContract;
  enabled: boolean;
  capabilities: StudioCapabilities;
  publishingLimits: StudioPublishingLimits;
  dailyDiscovery: DailyDiscoveryStudioAccess;
  dailyQuotes: DailyQuotesStudioAccess;
  contentReview: ContentReviewStudioAccess;
  ai: StudioAiAccess;
  guidedSessionOnBehalf: GuidedSessionOnBehalfAccess;
};

export type StudioAccessInfo = {
  enabled?: unknown;
  is_studio_creator?: unknown;
  capabilities?: unknown;
  creator_publish_cooldown_hours?: unknown;
  creator_max_live_guided_sessions?: unknown;
  daily_discovery?: unknown;
  daily_quotes?: unknown;
  content_review?: unknown;
  ai?: unknown;
  guided_sessions?: unknown;
};

/**
 * Bootstrap returns 200 for every authenticated user. Studio access is carried
 * in `studio_access`, not by the HTTP status.
 */
export type StudioBootstrapResponse = {
  studio_access?: StudioAccessInfo;
} & Record<string, unknown>;

const EMPTY_CAPABILITIES: StudioCapabilities = {
  guided_sessions: false,
  challenges: false,
  recipes: false,
};

const EMPTY_LIMITS: StudioPublishingLimits = {
  creator_publish_cooldown_hours: null,
  creator_max_live_guided_sessions: null,
};

export const EMPTY_DAILY_DISCOVERY_ACCESS: DailyDiscoveryStudioAccess = {
  can_edit: false,
  can_publish: false,
};

export const EMPTY_DAILY_QUOTES_ACCESS: DailyQuotesStudioAccess = {
  can_edit: false,
  can_publish: false,
};

export const EMPTY_CONTENT_REVIEW_ACCESS: ContentReviewStudioAccess = {
  can_review: false,
  can_publish: false,
  can_confirm_safety: false,
  can_approve_safety_profiles: false,
  can_edit_safety_drafts: false,
};

export function emptyStudioCapabilities(): StudioCapabilities {
  return { ...EMPTY_CAPABILITIES };
}

export function emptyDailyDiscoveryAccess(): DailyDiscoveryStudioAccess {
  return { ...EMPTY_DAILY_DISCOVERY_ACCESS };
}

export function emptyDailyQuotesAccess(): DailyQuotesStudioAccess {
  return { ...EMPTY_DAILY_QUOTES_ACCESS };
}

export function emptyContentReviewAccess(): ContentReviewStudioAccess {
  return { ...EMPTY_CONTENT_REVIEW_ACCESS };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseOptionalLimit(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

function publishingLimitsFrom(access: Record<string, unknown>): StudioPublishingLimits {
  return {
    creator_publish_cooldown_hours: parseOptionalLimit(access.creator_publish_cooldown_hours),
    creator_max_live_guided_sessions: parseOptionalLimit(access.creator_max_live_guided_sessions),
  };
}

function capabilitiesFromMap(value: unknown): StudioCapabilities {
  const source = isRecord(value) ? value : null;
  return {
    guided_sessions: source?.guided_sessions === true,
    challenges: source?.challenges === true,
    recipes: source?.recipes === true,
  };
}

function dailyDiscoveryFrom(value: unknown): DailyDiscoveryStudioAccess {
  if (!isRecord(value)) return emptyDailyDiscoveryAccess();
  return {
    can_edit: value.can_edit === true,
    can_publish: value.can_publish === true,
  };
}

function dailyQuotesFrom(value: unknown): DailyQuotesStudioAccess {
  if (!isRecord(value)) return emptyDailyQuotesAccess();
  return {
    can_edit: value.can_edit === true,
    can_publish: value.can_publish === true,
  };
}

function contentReviewFrom(value: unknown): ContentReviewStudioAccess {
  if (!isRecord(value)) return emptyContentReviewAccess();
  return {
    can_review: value.can_review === true,
    can_publish: value.can_publish === true,
    can_confirm_safety: value.can_confirm_safety === true,
    can_approve_safety_profiles: value.can_approve_safety_profiles === true,
    can_edit_safety_drafts: value.can_edit_safety_drafts === true,
  };
}

function hasAnyContentReviewPerm(access: ContentReviewStudioAccess): boolean {
  return (
    access.can_review ||
    access.can_publish ||
    access.can_confirm_safety ||
    access.can_approve_safety_profiles ||
    access.can_edit_safety_drafts
  );
}

function denied(contract: StudioAccessContract, limits: StudioPublishingLimits = EMPTY_LIMITS): ParsedStudioAccess {
  return {
    contract,
    enabled: false,
    capabilities: emptyStudioCapabilities(),
    publishingLimits: limits,
    dailyDiscovery: emptyDailyDiscoveryAccess(),
    dailyQuotes: emptyDailyQuotesAccess(),
    contentReview: emptyContentReviewAccess(),
    ai: EMPTY_STUDIO_AI_ACCESS,
    guidedSessionOnBehalf: { ...EMPTY_GUIDED_SESSION_ON_BEHALF_ACCESS },
  };
}

/**
 * Parse bootstrap `studio_access`.
 *
 * New contract (`capabilities` is present, including null or a non-object):
 * - `enabled === true` is the only general entry.
 * - `capabilities.guided_sessions === true` grants guided sessions.
 * - `capabilities.challenges === true` grants challenges. Nothing else does.
 * - `capabilities.recipes === true` grants recipes. Nothing else does.
 * - A missing capability key is false.
 * - Unknown capability keys do not open a screen.
 * - `is_studio_creator` is ignored.
 * - A malformed `capabilities` value grants nothing.
 * - A missing or non-boolean `enabled` denies entry.
 *
 * Legacy contract (`capabilities` is absent entirely):
 * - `is_studio_creator === true` grants entry and `guided_sessions` only.
 * - Challenges and recipes stay closed. The old flag never grants them.
 * - `daily_discovery.can_edit` / `can_publish` still apply when present.
 * - `daily_quotes.can_edit` / `can_publish` still apply when present.
 *
 * Daily Discovery:
 * - Read from `studio_access.daily_discovery` (not from `capabilities`).
 * - Either boolean true grants area entry when Studio `enabled` is true.
 * - Publish-only accounts may enter; edit-only accounts never get publish actions.
 *
 * Daily Quotes:
 * - Read from `studio_access.daily_quotes` (not from `capabilities`).
 * - A missing property is closed (older backends).
 * - Either boolean true grants area entry when Studio `enabled` is true.
 * - Daily Quotes perms never grant Daily Discovery or creator capabilities.
 *
 * Content Review:
 * - Read from `studio_access.content_review` (not from `capabilities`).
 * - A missing property is closed (older backends).
 * - Session queue/detail: `can_review` or `can_publish`.
 * - Safety library: any content-review / safety permission flag.
 * - Content Review perms never grant creator capabilities or other ops areas.
 */
export function parseStudioAccess(
  bootstrap: StudioBootstrapResponse | null | undefined,
): ParsedStudioAccess {
  const access = bootstrap?.studio_access;
  if (!isRecord(access)) return denied('invalid');

  const limits = publishingLimitsFrom(access);
  const dailyDiscovery = dailyDiscoveryFrom(access.daily_discovery);
  const dailyQuotes = dailyQuotesFrom(access.daily_quotes);
  const contentReview = contentReviewFrom(access.content_review);
  const ai = Object.prototype.hasOwnProperty.call(access, 'ai')
    ? parseStudioAiAccess(access.ai)
    : EMPTY_STUDIO_AI_ACCESS;
  const guidedSessionOnBehalf = parseGuidedSessionOnBehalfAccess(access.guided_sessions);

  if (!Object.prototype.hasOwnProperty.call(access, 'capabilities')) {
    const legacyCreator = access.is_studio_creator === true;
    const enabled =
      legacyCreator ||
      dailyDiscovery.can_edit ||
      dailyDiscovery.can_publish ||
      dailyQuotes.can_edit ||
      dailyQuotes.can_publish ||
      hasAnyContentReviewPerm(contentReview);
    return {
      contract: 'legacy',
      enabled,
      capabilities: { guided_sessions: legacyCreator, challenges: false, recipes: false },
      publishingLimits: limits,
      dailyDiscovery: enabled ? dailyDiscovery : emptyDailyDiscoveryAccess(),
      dailyQuotes: enabled ? dailyQuotes : emptyDailyQuotesAccess(),
      contentReview: enabled ? contentReview : emptyContentReviewAccess(),
      ai: enabled ? ai : EMPTY_STUDIO_AI_ACCESS,
      guidedSessionOnBehalf: enabled
        ? guidedSessionOnBehalf
        : { ...EMPTY_GUIDED_SESSION_ON_BEHALF_ACCESS },
    };
  }

  const capabilities = capabilitiesFromMap(access.capabilities);
  const enabled = access.enabled === true;
  return {
    contract: 'capabilities',
    enabled,
    capabilities: enabled ? capabilities : emptyStudioCapabilities(),
    publishingLimits: limits,
    dailyDiscovery: enabled ? dailyDiscovery : emptyDailyDiscoveryAccess(),
    dailyQuotes: enabled ? dailyQuotes : emptyDailyQuotesAccess(),
    contentReview: enabled ? contentReview : emptyContentReviewAccess(),
    ai: enabled ? ai : EMPTY_STUDIO_AI_ACCESS,
    guidedSessionOnBehalf: enabled
      ? guidedSessionOnBehalf
      : { ...EMPTY_GUIDED_SESSION_ON_BEHALF_ACCESS },
  };
}

/**
 * General Studio entry. Does not by itself grant guided sessions.
 * Fails closed when `studio_access` is missing or malformed.
 */
export function isApprovedStudioCreator(
  bootstrap: StudioBootstrapResponse | null | undefined,
): boolean {
  return parseStudioAccess(bootstrap).enabled;
}

/**
 * `challenge_capabilities.supported_step_kinds` on the bootstrap root.
 * A kind is available only when that value is an array of strings that
 * includes it. A missing or malformed value does not grant it.
 * Silent and guided steps do not read this field. The exposure gate is not read.
 * Studio entry still depends on `studio_access`.
 */
function supportedChallengeStepKinds(
  bootstrap: StudioBootstrapResponse | null | undefined,
): string[] | null {
  const capabilities = bootstrap?.challenge_capabilities;
  if (!isRecord(capabilities)) return null;
  const kinds = capabilities.supported_step_kinds;
  if (!Array.isArray(kinds) || kinds.some((kind) => typeof kind !== 'string')) return null;
  return kinds;
}

export function serverSupportsGratitudeChallengeStep(
  bootstrap: StudioBootstrapResponse | null | undefined,
): boolean {
  return supportedChallengeStepKinds(bootstrap)?.includes('gratitude') === true;
}

export function serverSupportsPhotoChallengeStep(
  bootstrap: StudioBootstrapResponse | null | undefined,
): boolean {
  return supportedChallengeStepKinds(bootstrap)?.includes('photo') === true;
}

export function hasStudioCapability(
  access: Pick<ParsedStudioAccess, 'enabled' | 'capabilities'> | null | undefined,
  capability: StudioCapabilityId,
): boolean {
  if (!access?.enabled) return false;
  return access.capabilities[capability] === true;
}

/**
 * Daily Discovery area entry: Studio enabled and either edit or publish.
 * Action buttons still read can_edit / can_publish separately.
 */
export function hasDailyDiscoveryStudioAccess(
  access: Pick<ParsedStudioAccess, 'enabled' | 'dailyDiscovery'> | null | undefined,
): boolean {
  if (!access?.enabled) return false;
  return access.dailyDiscovery.can_edit === true || access.dailyDiscovery.can_publish === true;
}

/**
 * Daily Quotes area entry: Studio enabled and either edit or publish.
 * Action buttons still read can_edit / can_publish separately.
 */
export function hasDailyQuotesStudioAccess(
  access: Pick<ParsedStudioAccess, 'enabled' | 'dailyQuotes'> | null | undefined,
): boolean {
  if (!access?.enabled) return false;
  return access.dailyQuotes.can_edit === true || access.dailyQuotes.can_publish === true;
}

/**
 * Guided-session Content Review queue/detail entry: Studio enabled and
 * either review or publish.
 */
export function hasContentReviewStudioAccess(
  access: Pick<ParsedStudioAccess, 'enabled' | 'contentReview'> | null | undefined,
): boolean {
  if (!access?.enabled) return false;
  return (
    access.contentReview.can_review === true || access.contentReview.can_publish === true
  );
}

/**
 * Safety profile library entry: any content-review / safety permission.
 * Safety editors/approvers may enter without session review rights.
 */
export function hasSafetyLibraryStudioAccess(
  access: Pick<ParsedStudioAccess, 'enabled' | 'contentReview'> | null | undefined,
): boolean {
  if (!access?.enabled) return false;
  return hasAnyContentReviewPerm(access.contentReview);
}

export async function fetchStudioBootstrap(
  token: string,
  signal?: AbortSignal,
): Promise<StudioBootstrapResponse> {
  return studioFetch<StudioBootstrapResponse>(STUDIO_BOOTSTRAP_PATH, { token, signal });
}
