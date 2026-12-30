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
import {
  DISABLED_CREATOR_UPDATE_VIDEO_CONFIG,
  creatorUpdateVideoConfigsEqual,
  parseCreatorUpdateVideoConfig,
  type CreatorUpdateVideoConfig,
} from '@/lib/studio/creatorUpdateVideo';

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

/**
 * Creator Impact tab. Open only when bootstrap sends
 * `studio_access.creator_impact.enabled === true`.
 * Missing, false, or unknown values keep the tab closed.
 */
export type CreatorImpactStudioAccess = {
  enabled: boolean;
};

/**
 * Creator Updates Studio access from `studio_access.creator_updates`.
 * Creator UI opens when `enabled` is true and either `can_create` or
 * `can_create_on_behalf` is boolean true. Official Inigo publishing requires
 * `can_publish_as_inigo === true`. On-behalf publishing requires
 * `can_create_on_behalf === true`. Staff status is never a substitute.
 */
export type CreatorUpdatesStudioAccess = {
  enabled: boolean;
  canCreate: boolean;
  canReview: boolean;
  canPublish: boolean;
  canPublishAsInigo: boolean;
  canCreateOnBehalf: boolean;
  canUploadVideo?: boolean;
  /**
   * Video authoring gate and limits from bootstrap `remote_config`. Missing
   * means image-only authoring.
   */
  video?: CreatorUpdateVideoConfig;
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
  creatorImpact: CreatorImpactStudioAccess;
  creatorUpdates: CreatorUpdatesStudioAccess;
  ai: StudioAiAccess;
  guidedSessionOnBehalf: GuidedSessionOnBehalfAccess;
  guidedMediaDirectUploadEnabled: boolean;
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
  creator_impact?: unknown;
  creator_updates?: unknown;
  ai?: unknown;
  guided_sessions?: unknown;
};

/**
 * Bootstrap returns 200 for every authenticated user. Studio access is carried
 * in `studio_access`, not by the HTTP status.
 */
export type StudioBootstrapResponse = {
  studio_access?: StudioAccessInfo;
  user?: unknown;
} & Record<string, unknown>;

/**
 * Public creator identity from the existing `/api/me/bootstrap/` user summary.
 * Email is never used as a display name.
 */
export type StudioCreatorIdentity = {
  publicDisplayName: string;
  profileImageUrl: string | null;
};

export const EMPTY_STUDIO_CREATOR_IDENTITY: StudioCreatorIdentity = {
  publicDisplayName: '',
  profileImageUrl: null,
};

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

export const EMPTY_CREATOR_IMPACT_ACCESS: CreatorImpactStudioAccess = {
  enabled: false,
};

export const EMPTY_CREATOR_UPDATES_ACCESS: CreatorUpdatesStudioAccess = {
  enabled: false,
  canCreate: false,
  canReview: false,
  canPublish: false,
  canPublishAsInigo: false,
  canCreateOnBehalf: false,
  canUploadVideo: false,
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

export function emptyCreatorImpactAccess(): CreatorImpactStudioAccess {
  return { ...EMPTY_CREATOR_IMPACT_ACCESS };
}

export function emptyCreatorUpdatesAccess(): CreatorUpdatesStudioAccess {
  return { ...EMPTY_CREATOR_UPDATES_ACCESS };
}

function sameStringList(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
}

function sameListScopes(
  left: GuidedSessionOnBehalfAccess['listScopes'],
  right: GuidedSessionOnBehalfAccess['listScopes'],
): boolean {
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if (left[key as keyof typeof left] !== right[key as keyof typeof right]) return false;
  }
  return true;
}

function studioAiAccessFieldsEqual(left: StudioAiAccess, right: StudioAiAccess): boolean {
  return (
    left.available === right.available &&
    left.enabled === right.enabled &&
    left.canUse === right.canUse &&
    sameStringList(left.permittedDomains, right.permittedDomains) &&
    sameStringList(left.availableActions.daily_discovery, right.availableActions.daily_discovery) &&
    sameStringList(left.availableActions.daily_quotes, right.availableActions.daily_quotes)
  );
}

/**
 * True when two parsed Studio access snapshots describe the same grant.
 * Used to keep the previous object when a background bootstrap returns the
 * same permissions, so list and assistant effects do not refetch on identity.
 */
export function parsedStudioAccessEqual(
  left: ParsedStudioAccess | null | undefined,
  right: ParsedStudioAccess | null | undefined,
): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  return (
    left.contract === right.contract &&
    left.enabled === right.enabled &&
    left.capabilities.guided_sessions === right.capabilities.guided_sessions &&
    left.capabilities.challenges === right.capabilities.challenges &&
    left.capabilities.recipes === right.capabilities.recipes &&
    left.publishingLimits.creator_publish_cooldown_hours ===
      right.publishingLimits.creator_publish_cooldown_hours &&
    left.publishingLimits.creator_max_live_guided_sessions ===
      right.publishingLimits.creator_max_live_guided_sessions &&
    left.dailyDiscovery.can_edit === right.dailyDiscovery.can_edit &&
    left.dailyDiscovery.can_publish === right.dailyDiscovery.can_publish &&
    left.dailyQuotes.can_edit === right.dailyQuotes.can_edit &&
    left.dailyQuotes.can_publish === right.dailyQuotes.can_publish &&
    left.contentReview.can_review === right.contentReview.can_review &&
    left.contentReview.can_publish === right.contentReview.can_publish &&
    left.contentReview.can_confirm_safety === right.contentReview.can_confirm_safety &&
    left.contentReview.can_approve_safety_profiles ===
      right.contentReview.can_approve_safety_profiles &&
    left.contentReview.can_edit_safety_drafts === right.contentReview.can_edit_safety_drafts &&
    left.creatorImpact.enabled === right.creatorImpact.enabled &&
    left.creatorUpdates.enabled === right.creatorUpdates.enabled &&
    left.creatorUpdates.canCreate === right.creatorUpdates.canCreate &&
    left.creatorUpdates.canReview === right.creatorUpdates.canReview &&
    left.creatorUpdates.canPublish === right.creatorUpdates.canPublish &&
    left.creatorUpdates.canPublishAsInigo === right.creatorUpdates.canPublishAsInigo &&
    left.creatorUpdates.canCreateOnBehalf === right.creatorUpdates.canCreateOnBehalf &&
    left.creatorUpdates.canUploadVideo === right.creatorUpdates.canUploadVideo &&
    creatorUpdateVideoConfigsEqual(left.creatorUpdates.video, right.creatorUpdates.video) &&
    studioAiAccessFieldsEqual(left.ai, right.ai) &&
    left.guidedSessionOnBehalf.canCreate === right.guidedSessionOnBehalf.canCreate &&
    left.guidedMediaDirectUploadEnabled === right.guidedMediaDirectUploadEnabled &&
    left.guidedSessionOnBehalf.canCreateSelf === right.guidedSessionOnBehalf.canCreateSelf &&
    left.guidedSessionOnBehalf.canReassignInstructor ===
      right.guidedSessionOnBehalf.canReassignInstructor &&
    left.guidedSessionOnBehalf.instructorSearchPath ===
      right.guidedSessionOnBehalf.instructorSearchPath &&
    left.guidedSessionOnBehalf.listScopeParam === right.guidedSessionOnBehalf.listScopeParam &&
    left.guidedSessionOnBehalf.platformDisplayName ===
      right.guidedSessionOnBehalf.platformDisplayName &&
    sameListScopes(left.guidedSessionOnBehalf.listScopes, right.guidedSessionOnBehalf.listScopes)
  );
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

function creatorImpactFrom(value: unknown): CreatorImpactStudioAccess {
  if (!isRecord(value)) return emptyCreatorImpactAccess();
  return { enabled: value.enabled === true };
}

function creatorUpdatesFrom(value: unknown, remoteConfig: unknown): CreatorUpdatesStudioAccess {
  if (!isRecord(value)) return emptyCreatorUpdatesAccess();
  return {
    enabled: value.enabled === true,
    canCreate: value.can_create === true,
    canReview: value.can_review === true,
    canPublish: value.can_publish === true,
    canPublishAsInigo: value.can_publish_as_inigo === true,
    canCreateOnBehalf: value.can_create_on_behalf === true,
    canUploadVideo: value.can_upload_video === true,
    video: parseCreatorUpdateVideoConfig(remoteConfig),
  };
}

/**
 * Creator Update video authoring config. Requires the Creator Updates area
 * and `remote_config.creator_update_video_enabled === true`.
 */
export function creatorUpdateVideoConfigFrom(
  access: Pick<ParsedStudioAccess, 'enabled' | 'creatorUpdates'> | null | undefined,
): CreatorUpdateVideoConfig {
  if (!access?.enabled || access.creatorUpdates?.enabled !== true) {
    return DISABLED_CREATOR_UPDATE_VIDEO_CONFIG;
  }
  const config = access.creatorUpdates.video ?? DISABLED_CREATOR_UPDATE_VIDEO_CONFIG;
  return { ...config, enabled: config.enabled && access.creatorUpdates.canUploadVideo === true };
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
    creatorImpact: emptyCreatorImpactAccess(),
    creatorUpdates: emptyCreatorUpdatesAccess(),
    ai: EMPTY_STUDIO_AI_ACCESS,
    guidedSessionOnBehalf: { ...EMPTY_GUIDED_SESSION_ON_BEHALF_ACCESS },
    guidedMediaDirectUploadEnabled: false,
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
 *
 * Creator Impact:
 * - Read from `studio_access.creator_impact.enabled`.
 * - Only boolean true opens the tab when Studio `enabled` is true.
 * - Missing, false, or unknown values keep the tab closed.
 * - Guided sessions, staff perms, and on-behalf access never grant Impact.
 *
 * Creator Updates:
 * - Read from `studio_access.creator_updates`.
 * - Creator UI opens only when `enabled` and `can_create` are boolean true.
 * - Missing, false, or unknown values keep the feature closed.
 * - Staff status, review perms, and other content capabilities never grant it.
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
  const creatorImpact = creatorImpactFrom(access.creator_impact);
  const creatorUpdates = creatorUpdatesFrom(access.creator_updates, bootstrap?.remote_config);
  const ai = Object.prototype.hasOwnProperty.call(access, 'ai')
    ? parseStudioAiAccess(access.ai)
    : EMPTY_STUDIO_AI_ACCESS;
  const guidedSessionOnBehalf = parseGuidedSessionOnBehalfAccess(access.guided_sessions);
  const remoteConfig = bootstrap?.remote_config;
  const gates = typeof remoteConfig === 'object' && remoteConfig !== null && 'feature_gates' in remoteConfig
    ? (remoteConfig as { feature_gates?: unknown }).feature_gates : null;
  const directUploadGate = typeof gates === 'object' && gates !== null && 'guided_media_direct_upload_enabled' in gates
    ? (gates as Record<string, unknown>).guided_media_direct_upload_enabled : null;
  const guidedMediaDirectUploadEnabled = typeof directUploadGate === 'object' && directUploadGate !== null &&
    'enabled' in directUploadGate && (directUploadGate as { enabled?: unknown }).enabled === true;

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
      creatorImpact: enabled ? creatorImpact : emptyCreatorImpactAccess(),
      creatorUpdates: enabled ? creatorUpdates : emptyCreatorUpdatesAccess(),
      ai: enabled ? ai : EMPTY_STUDIO_AI_ACCESS,
      guidedSessionOnBehalf: enabled
        ? guidedSessionOnBehalf
        : { ...EMPTY_GUIDED_SESSION_ON_BEHALF_ACCESS },
      guidedMediaDirectUploadEnabled: enabled && guidedMediaDirectUploadEnabled,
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
    creatorImpact: enabled ? creatorImpact : emptyCreatorImpactAccess(),
    creatorUpdates: enabled ? creatorUpdates : emptyCreatorUpdatesAccess(),
    ai: enabled ? ai : EMPTY_STUDIO_AI_ACCESS,
    guidedSessionOnBehalf: enabled
      ? guidedSessionOnBehalf
      : { ...EMPTY_GUIDED_SESSION_ON_BEHALF_ACCESS },
    guidedMediaDirectUploadEnabled: enabled && guidedMediaDirectUploadEnabled,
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

/** Creator Impact tab: Studio enabled and `creator_impact.enabled === true`. */
export function hasCreatorImpactStudioAccess(
  access: Pick<ParsedStudioAccess, 'enabled' | 'creatorImpact'> | null | undefined,
): boolean {
  if (!access?.enabled) return false;
  return access.creatorImpact.enabled === true;
}

/**
 * Creator Updates creator UI: Studio enabled, `creator_updates.enabled === true`,
 * and either `can_create` or `can_create_on_behalf`. Review/publish perms, staff
 * status, and other content capabilities never grant this surface.
 */
export function hasCreatorUpdatesStudioAccess(
  access: Pick<ParsedStudioAccess, 'enabled' | 'creatorUpdates'> | null | undefined,
): boolean {
  if (!access?.enabled || !access.creatorUpdates) return false;
  if (access.creatorUpdates.enabled !== true) return false;
  return (
    access.creatorUpdates.canCreate === true || access.creatorUpdates.canCreateOnBehalf === true
  );
}

/**
 * On-behalf Creator Updates publishing. A missing or non-true
 * `can_create_on_behalf` grants nothing. Staff status is ignored.
 */
export function canCreateCreatorUpdatesOnBehalf(
  access: Pick<ParsedStudioAccess, 'enabled' | 'creatorUpdates'> | null | undefined,
): boolean {
  if (!access?.enabled || !access.creatorUpdates) return false;
  if (access.creatorUpdates.enabled !== true) return false;
  return access.creatorUpdates.canCreateOnBehalf === true;
}

/**
 * Creator Updates editorial review: Studio enabled,
 * `creator_updates.enabled === true`, and review or publish.
 * `can_create` is not required.
 */
export function hasCreatorUpdatesReviewStudioAccess(
  access: Pick<ParsedStudioAccess, 'enabled' | 'creatorUpdates'> | null | undefined,
): boolean {
  if (!access?.enabled || !access.creatorUpdates) return false;
  if (access.creatorUpdates.enabled !== true) return false;
  return access.creatorUpdates.canReview === true || access.creatorUpdates.canPublish === true;
}

/** Official Inigo publishing is available only from an explicit true flag. */
export function canPublishCreatorUpdatesAsInigo(
  access: Pick<ParsedStudioAccess, 'enabled' | 'creatorUpdates'> | null | undefined,
): boolean {
  if (!hasCreatorUpdatesStudioAccess(access)) return false;
  return access?.creatorUpdates.canPublishAsInigo === true;
}

function looksLikeEmail(value: string): boolean {
  return value.includes('@');
}

function usefulPublicDisplayName(value: unknown, email?: string | null): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || looksLikeEmail(trimmed)) return '';
  if (email && trimmed.toLowerCase() === email.trim().toLowerCase()) return '';
  return trimmed;
}

function httpsProfileImageUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.startsWith('https://') ? trimmed : null;
}

/** Read public name and photo from the bootstrap user summary already fetched for Studio. */
export function parseStudioCreatorIdentity(
  bootstrap: StudioBootstrapResponse | null | undefined,
): StudioCreatorIdentity {
  const user = isRecord(bootstrap?.user) ? bootstrap.user : null;
  if (!user) return { ...EMPTY_STUDIO_CREATOR_IDENTITY };
  const email = typeof user.email === 'string' ? user.email : null;
  const combined = [user.first_name, user.last_name]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .map((part) => part.trim())
    .join(' ');
  return {
    publicDisplayName:
      usefulPublicDisplayName(user.public_display_name, email) ||
      usefulPublicDisplayName(combined, email),
    profileImageUrl: httpsProfileImageUrl(user.profile_image),
  };
}

export function studioCreatorIdentitiesEqual(
  left: StudioCreatorIdentity | null | undefined,
  right: StudioCreatorIdentity | null | undefined,
): boolean {
  return (
    (left?.publicDisplayName ?? '') === (right?.publicDisplayName ?? '') &&
    (left?.profileImageUrl ?? null) === (right?.profileImageUrl ?? null)
  );
}

export async function fetchStudioBootstrap(
  token: string,
  signal?: AbortSignal,
): Promise<StudioBootstrapResponse> {
  return studioFetch<StudioBootstrapResponse>(STUDIO_BOOTSTRAP_PATH, { token, signal });
}
