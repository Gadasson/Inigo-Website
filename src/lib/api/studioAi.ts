import { StudioApiError, studioFetch } from '@/lib/api/studioApiClient';

/**
 * Studio AI endpoints. Response parsing follows docs/STUDIO_AI_API.md.
 * Missing or malformed payloads fail closed.
 */
export const STUDIO_AI_ACCESS_PATH = '/api/studio/ai/access/';
export const STUDIO_AI_SUGGESTIONS_PATH = '/api/studio/ai/suggestions/';
export const STUDIO_AI_USAGE_PATH = '/api/studio/ai/usage/';

export type StudioAiDomain = 'daily_discovery' | 'daily_quotes';

export const DAILY_DISCOVERY_AI_ACTIONS = [
  'generate',
  'improve_message',
  'simplify',
  'deepen',
  'generate_question_and_choices',
  'translate',
  'review_content',
] as const;

export const DAILY_QUOTES_AI_ACTIONS = [
  'generate_original',
  'improve_wording',
  'translate',
  'suggest_themes',
  'review_content',
] as const;

export type StudioAiAccess = {
  available: boolean;
  enabled: boolean;
  canUse: boolean;
  permittedDomains: StudioAiDomain[];
  availableActions: Record<StudioAiDomain, string[]>;
};

export const EMPTY_STUDIO_AI_ACCESS: StudioAiAccess = {
  available: false,
  enabled: false,
  canUse: false,
  permittedDomains: [],
  availableActions: {
    daily_discovery: [],
    daily_quotes: [],
  },
};

export type StudioAiSuggestionRequest = {
  domain: StudioAiDomain;
  action: string;
  language: 'he' | 'en';
  instruction: string;
  context: Record<string, unknown>;
  request_id: string;
};

export type StudioAiPersonalUsage = {
  dailyUsed: number;
  dailyLimit: number;
  dailyRemaining: number;
};

export type StudioAiBudgetWarning = 'budget_50' | 'budget_80' | null;

export type StudioAiBudget = {
  monthlyBudgetUsd: number;
  spentUsd: number;
  reservedUsd: number;
  remainingUsd: number;
  warning: StudioAiBudgetWarning;
};

export type StudioAiOrganizationUsage = {
  monthRequestCount: number | null;
  monthSuccessfulGenerations: number | null;
  monthEstimatedCostUsd: number | null;
};

export type StudioAiUsage = {
  available: boolean;
  personal: StudioAiPersonalUsage | null;
  budget: StudioAiBudget | null;
  monthlyBudgetReached: boolean;
  dailyLimitReached: boolean;
  organizationVisible: boolean;
  organization: StudioAiOrganizationUsage | null;
};

export const EMPTY_STUDIO_AI_USAGE: StudioAiUsage = {
  available: false,
  personal: null,
  budget: null,
  monthlyBudgetReached: false,
  dailyLimitReached: false,
  organizationVisible: false,
  organization: null,
};

export const STUDIO_AI_ERROR_CODES = [
  'ai_disabled',
  'ai_not_configured',
  'permission_denied',
  'domain_not_allowed',
  'action_not_allowed',
  'invalid_context',
  'daily_limit_reached',
  'monthly_budget_reached',
  'provider_timeout',
  'provider_rate_limited',
  'provider_unavailable',
  'provider_authentication_failed',
  'provider_permission_denied',
  'provider_invalid_project',
  'provider_invalid_request',
  'provider_quota_exhausted',
  'invalid_provider_response',
  'duplicate_request',
  'request_in_progress',
] as const;

export type StudioAiErrorCode = (typeof STUDIO_AI_ERROR_CODES)[number];

export type StudioAiFailureKind = StudioAiErrorCode | 'unsupported' | 'unknown';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDomain(value: unknown): value is StudioAiDomain {
  return value === 'daily_discovery' || value === 'daily_quotes';
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Fail closed. A usable access contract requires enabled and can_use to be true
 * and at least one permitted domain. Missing bootstrap AI blocks stay hidden.
 */
export function parseStudioAiAccess(payload: unknown): StudioAiAccess {
  if (!isRecord(payload) || payload.enabled !== true || payload.can_use !== true) {
    return EMPTY_STUDIO_AI_ACCESS;
  }
  const permittedDomains = stringList(payload.permitted_domains).filter(isDomain);
  const actionsSource = isRecord(payload.available_actions) ? payload.available_actions : {};
  const availableActions = {
    daily_discovery: stringList(actionsSource.daily_discovery),
    daily_quotes: stringList(actionsSource.daily_quotes),
  };
  if (permittedDomains.length === 0) {
    return EMPTY_STUDIO_AI_ACCESS;
  }
  return {
    available: true,
    enabled: true,
    canUse: true,
    permittedDomains,
    availableActions,
  };
}

export function studioAiAccessKey(access: StudioAiAccess): string {
  return [
    access.available ? '1' : '0',
    access.enabled ? '1' : '0',
    access.canUse ? '1' : '0',
    access.permittedDomains.join(','),
    access.availableActions.daily_discovery.join(','),
    access.availableActions.daily_quotes.join(','),
  ].join('|');
}

export function studioAiAccessEqual(
  left: StudioAiAccess | null | undefined,
  right: StudioAiAccess | null | undefined,
): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  return (
    left.available === right.available &&
    left.enabled === right.enabled &&
    left.canUse === right.canUse &&
    sameStringList(left.permittedDomains, right.permittedDomains) &&
    sameStringList(left.availableActions.daily_discovery, right.availableActions.daily_discovery) &&
    sameStringList(left.availableActions.daily_quotes, right.availableActions.daily_quotes)
  );
}

function sameStringList(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
}

export function studioAiAccessAllowsDomain(
  access: StudioAiAccess | null | undefined,
  domain: StudioAiDomain,
): boolean {
  if (!access?.available || access.enabled !== true || access.canUse !== true) return false;
  if (!access.permittedDomains.includes(domain)) return false;
  return access.availableActions[domain].length > 0;
}

export function studioAiAvailableActions(
  access: StudioAiAccess | null | undefined,
  domain: StudioAiDomain,
): string[] {
  if (!studioAiAccessAllowsDomain(access, domain) || !access) return [];
  return access.availableActions[domain];
}

function asMoney(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function parseBudget(value: unknown): StudioAiBudget | null {
  if (!isRecord(value)) return null;
  const monthlyBudgetUsd = asMoney(value.monthly_budget_usd);
  const spentUsd = asMoney(value.spent_usd);
  const reservedUsd = asMoney(value.reserved_usd);
  const remainingUsd = asMoney(value.remaining_usd);
  if (monthlyBudgetUsd == null || spentUsd == null || reservedUsd == null || remainingUsd == null) {
    return null;
  }
  const warning =
    value.warning === 'budget_50' || value.warning === 'budget_80' ? value.warning : null;
  return { monthlyBudgetUsd, spentUsd, reservedUsd, remainingUsd, warning };
}

function parseOrganization(value: unknown): StudioAiOrganizationUsage | null {
  if (!isRecord(value)) return null;
  return {
    monthRequestCount: asFiniteNumber(value.month_request_count),
    monthSuccessfulGenerations: asFiniteNumber(value.month_successful_generations),
    monthEstimatedCostUsd: asMoney(value.month_estimated_cost_usd),
  };
}

function parsePersonalUsage(value: unknown): StudioAiPersonalUsage | null {
  if (!isRecord(value)) return null;
  const dailyUsed = asFiniteNumber(value.daily_used);
  const dailyLimit = asFiniteNumber(value.daily_limit);
  const dailyRemaining = asFiniteNumber(value.daily_remaining);
  if (dailyUsed == null || dailyLimit == null || dailyRemaining == null) return null;
  return { dailyUsed, dailyLimit, dailyRemaining };
}

export function parseStudioAiUsage(payload: unknown): StudioAiUsage {
  if (!isRecord(payload)) return EMPTY_STUDIO_AI_USAGE;
  const personal = parsePersonalUsage(payload.personal);
  const budget = parseBudget(payload.budget);
  const organization = parseOrganization(payload.organization);
  return {
    available: personal != null || budget != null,
    personal,
    budget,
    monthlyBudgetReached: budget != null && budget.remainingUsd <= 0,
    dailyLimitReached: personal != null && personal.dailyRemaining <= 0,
    organizationVisible: organization != null,
    organization,
  };
}

export function studioAiUsageBlocksGeneration(usage: StudioAiUsage | null | undefined): boolean {
  if (!usage) return false;
  return usage.dailyLimitReached || usage.monthlyBudgetReached;
}

export type StudioAiAccessRefresh =
  | { kind: 'granted'; access: StudioAiAccess }
  | { kind: 'revoked' }
  | { kind: 'unavailable' };

/** A dedicated access refresh. Failures never keep a previous grant. */
export function resolveStudioAiAccessRefresh(
  refreshed: StudioAiAccess | null,
  domain: StudioAiDomain,
): StudioAiAccessRefresh {
  if (refreshed == null) return { kind: 'unavailable' };
  if (!studioAiAccessAllowsDomain(refreshed, domain)) return { kind: 'revoked' };
  return { kind: 'granted', access: refreshed };
}

export function studioAiFailureRevokesAccess(kind: StudioAiFailureKind): boolean {
  return (
    kind === 'ai_disabled' ||
    kind === 'ai_not_configured' ||
    kind === 'permission_denied' ||
    kind === 'domain_not_allowed'
  );
}

export function studioAiErrorCode(error: unknown): string {
  if (!(error instanceof StudioApiError) || !isRecord(error.body)) return '';
  return typeof error.body.code === 'string' ? error.body.code : '';
}

export function classifyStudioAiFailure(error: unknown): StudioAiFailureKind {
  if (error instanceof StudioApiError) {
    const code = studioAiErrorCode(error);
    if ((STUDIO_AI_ERROR_CODES as readonly string[]).includes(code)) {
      return code as StudioAiErrorCode;
    }
    if (error.status === 404 || error.status === 405 || error.status === 501) return 'unsupported';
    if (error.status === 403) return 'permission_denied';
    if (error.status === 429) return 'daily_limit_reached';
    if (error.status === 504) return 'provider_timeout';
    if (error.status === 503) return 'provider_unavailable';
    if (error.status === 502 || error.status === 422) return 'invalid_provider_response';
    if (error.status === 409) return 'duplicate_request';
    return 'unknown';
  }
  return 'unsupported';
}

export function studioAiErrorMessageKey(kind: StudioAiFailureKind | null): string {
  switch (kind) {
    case 'ai_disabled':
      return 'errorAiDisabled';
    case 'ai_not_configured':
      return 'errorAiNotConfigured';
    case 'permission_denied':
      return 'errorPermissionDenied';
    case 'domain_not_allowed':
      return 'errorDomainNotAllowed';
    case 'action_not_allowed':
      return 'errorActionNotAllowed';
    case 'invalid_context':
      return 'errorInvalidContext';
    case 'daily_limit_reached':
      return 'errorDailyLimit';
    case 'monthly_budget_reached':
      return 'errorMonthlyBudget';
    case 'provider_timeout':
      return 'errorProviderTimeout';
    case 'provider_rate_limited':
      return 'errorProviderRateLimited';
    case 'provider_unavailable':
    case 'unsupported':
      return 'errorProviderUnavailable';
    case 'provider_authentication_failed':
      return 'errorProviderAuthentication';
    case 'provider_permission_denied':
      return 'errorProviderPermission';
    case 'provider_invalid_project':
      return 'errorProviderInvalidProject';
    case 'provider_invalid_request':
      return 'errorProviderInvalidRequest';
    case 'provider_quota_exhausted':
      return 'errorProviderQuota';
    case 'invalid_provider_response':
      return 'errorInvalidResponse';
    case 'duplicate_request':
      return 'errorDuplicateRequest';
    case 'request_in_progress':
      return 'errorRequestInProgress';
    default:
      return 'errorUnknown';
  }
}

export function createStudioAiRequestId(): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `web-${random}`.slice(0, 80);
}

export function isStudioAiRequestId(value: string): boolean {
  return /^[A-Za-z0-9._:-]{8,80}$/.test(value);
}

export async function fetchStudioAiAccess(token: string): Promise<StudioAiAccess | null> {
  try {
    const payload = await studioFetch<unknown>(STUDIO_AI_ACCESS_PATH, { token });
    return parseStudioAiAccess(payload);
  } catch {
    return null;
  }
}

export async function fetchStudioAiUsage(token: string): Promise<StudioAiUsage> {
  const payload = await studioFetch<unknown>(STUDIO_AI_USAGE_PATH, { token });
  return parseStudioAiUsage(payload);
}

export async function postStudioAiSuggestion(
  body: StudioAiSuggestionRequest,
  token: string,
  signal?: AbortSignal,
): Promise<unknown> {
  return studioFetch<unknown>(STUDIO_AI_SUGGESTIONS_PATH, {
    method: 'POST',
    token,
    body,
    signal,
  });
}
