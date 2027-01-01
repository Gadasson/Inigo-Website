import type { GuidedSessionOnBehalfListScope } from '@/lib/api/studioGuidedSessionOnBehalf';

export function resolveGuidedSessionLibraryScope(
  persisted: GuidedSessionOnBehalfListScope | null,
  available: readonly GuidedSessionOnBehalfListScope[],
  fallback: GuidedSessionOnBehalfListScope,
): GuidedSessionOnBehalfListScope {
  return persisted && available.includes(persisted) ? persisted : fallback;
}

export function shouldShowGuidedSessionsForScope(
  dataScopeKey: string | null,
  activeScopeKey: string,
  scopeResolved: boolean,
): boolean {
  return scopeResolved && dataScopeKey === activeScopeKey;
}

export function isCurrentGuidedSessionListResponse(input: {
  requestId: number;
  latestRequestId: number;
  requestScopeKey: string;
  activeScopeKey: string;
}): boolean {
  return input.requestId === input.latestRequestId && input.requestScopeKey === input.activeScopeKey;
}
