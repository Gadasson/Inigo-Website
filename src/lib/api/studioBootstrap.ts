import { studioFetch } from '@/lib/api/studioApiClient';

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

export type StudioAccessContract = 'capabilities' | 'legacy' | 'invalid';

/**
 * One parsed view of `studio_access` for the whole Studio UI.
 * Only `enabled` opens the Studio. Only a capability that is boolean true
 * opens that area. Daily Discovery and Daily Quotes use their own perm objects.
 */
export type ParsedStudioAccess = {
  contract: StudioAccessContract;
  enabled: boolean;
  capabilities: StudioCapabilities;
  publishingLimits: StudioPublishingLimits;
  dailyDiscovery: DailyDiscoveryStudioAccess;
  dailyQuotes: DailyQuotesStudioAccess;
};

export type StudioAccessInfo = {
  enabled?: unknown;
  is_studio_creator?: unknown;
  capabilities?: unknown;
  creator_publish_cooldown_hours?: unknown;
  creator_max_live_guided_sessions?: unknown;
  daily_discovery?: unknown;
  daily_quotes?: unknown;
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

export function emptyStudioCapabilities(): StudioCapabilities {
  return { ...EMPTY_CAPABILITIES };
}

export function emptyDailyDiscoveryAccess(): DailyDiscoveryStudioAccess {
  return { ...EMPTY_DAILY_DISCOVERY_ACCESS };
}

export function emptyDailyQuotesAccess(): DailyQuotesStudioAccess {
  return { ...EMPTY_DAILY_QUOTES_ACCESS };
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

function denied(contract: StudioAccessContract, limits: StudioPublishingLimits = EMPTY_LIMITS): ParsedStudioAccess {
  return {
    contract,
    enabled: false,
    capabilities: emptyStudioCapabilities(),
    publishingLimits: limits,
    dailyDiscovery: emptyDailyDiscoveryAccess(),
    dailyQuotes: emptyDailyQuotesAccess(),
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
 */
export function parseStudioAccess(
  bootstrap: StudioBootstrapResponse | null | undefined,
): ParsedStudioAccess {
  const access = bootstrap?.studio_access;
  if (!isRecord(access)) return denied('invalid');

  const limits = publishingLimitsFrom(access);
  const dailyDiscovery = dailyDiscoveryFrom(access.daily_discovery);
  const dailyQuotes = dailyQuotesFrom(access.daily_quotes);

  if (!Object.prototype.hasOwnProperty.call(access, 'capabilities')) {
    const legacyCreator = access.is_studio_creator === true;
    const enabled =
      legacyCreator ||
      dailyDiscovery.can_edit ||
      dailyDiscovery.can_publish ||
      dailyQuotes.can_edit ||
      dailyQuotes.can_publish;
    return {
      contract: 'legacy',
      enabled,
      capabilities: { guided_sessions: legacyCreator, challenges: false, recipes: false },
      publishingLimits: limits,
      dailyDiscovery: enabled ? dailyDiscovery : emptyDailyDiscoveryAccess(),
      dailyQuotes: enabled ? dailyQuotes : emptyDailyQuotesAccess(),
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

export async function fetchStudioBootstrap(token: string): Promise<StudioBootstrapResponse> {
  return studioFetch<StudioBootstrapResponse>(STUDIO_BOOTSTRAP_PATH, { token });
}
