import { STUDIO_BOOTSTRAP_FRESHNESS_MS } from '@/lib/studio/studioAccessSession';
import {
  creatorImpactQueriesEqual,
  creatorImpactQueryIsHistoricalCustom,
  creatorImpactQueryKey,
  reportingDateInTimeZone,
  type CreatorImpactPayload,
  type CreatorImpactQuery,
} from '@/lib/studio/creatorImpact';

export const CREATOR_IMPACT_FRESHNESS_MS = STUDIO_BOOTSTRAP_FRESHNESS_MS;

export type CreatorImpactCacheEntry = {
  userId: string;
  query: CreatorImpactQuery;
  payload: CreatorImpactPayload;
  storedAt: number;
};

type Inflight = {
  userId: string;
  query: CreatorImpactQuery;
  promise: Promise<CreatorImpactPayload>;
};

function cacheKey(userId: string, query: CreatorImpactQuery): string {
  return `${userId}:${creatorImpactQueryKey(query)}`;
}

export function creatorImpactCacheIsFresh(input: {
  entry: CreatorImpactCacheEntry;
  now: number;
  freshnessMs?: number;
}): boolean {
  const freshnessMs = input.freshnessMs ?? CREATOR_IMPACT_FRESHNESS_MS;
  const age = input.now - input.entry.storedAt;
  if (age < 0 || age >= freshnessMs) return false;

  const today = reportingDateInTimeZone(input.now, input.entry.payload.reportingTimezone);
  if (creatorImpactQueryIsHistoricalCustom(input.entry.query, today)) {
    return true;
  }

  const endDate = input.entry.payload.endDate;
  if (!endDate) return true;
  return endDate >= today;
}

export function createCreatorImpactCache(options?: {
  now?: () => number;
  freshnessMs?: number;
}) {
  const now = options?.now ?? (() => Date.now());
  const freshnessMs = options?.freshnessMs ?? CREATOR_IMPACT_FRESHNESS_MS;
  const entries = new Map<string, CreatorImpactCacheEntry>();
  const inflight = new Map<string, Inflight>();
  let activeUserId: string | null = null;

  function isolateAccount(userId: string | null) {
    if (activeUserId === userId) return;
    entries.clear();
    inflight.clear();
    activeUserId = userId;
  }

  function read(userId: string, query: CreatorImpactQuery): CreatorImpactPayload | null {
    isolateAccount(userId);
    const key = cacheKey(userId, query);
    const entry = entries.get(key);
    if (!entry || entry.userId !== userId) return null;
    if (!creatorImpactCacheIsFresh({ entry, now: now(), freshnessMs })) {
      entries.delete(key);
      return null;
    }
    return entry.payload;
  }

  function write(userId: string, query: CreatorImpactQuery, payload: CreatorImpactPayload) {
    isolateAccount(userId);
    entries.set(cacheKey(userId, query), {
      userId,
      query,
      payload,
      storedAt: now(),
    });
  }

  function clear(userId?: string | null) {
    if (userId && activeUserId && userId !== activeUserId) return;
    entries.clear();
    inflight.clear();
    if (userId === null) activeUserId = null;
  }

  async function load(input: {
    userId: string;
    query: CreatorImpactQuery;
    fetch: () => Promise<CreatorImpactPayload>;
  }): Promise<CreatorImpactPayload> {
    isolateAccount(input.userId);
    const cached = read(input.userId, input.query);
    if (cached) return cached;

    const key = cacheKey(input.userId, input.query);
    const pending = inflight.get(key);
    if (
      pending &&
      pending.userId === input.userId &&
      creatorImpactQueriesEqual(pending.query, input.query)
    ) {
      return pending.promise;
    }

    const promise = input
      .fetch()
      .then((payload) => {
        if (activeUserId === input.userId) {
          write(input.userId, input.query, payload);
        }
        return payload;
      })
      .finally(() => {
        const current = inflight.get(key);
        if (current?.promise === promise) inflight.delete(key);
      });

    inflight.set(key, { userId: input.userId, query: input.query, promise });
    return promise;
  }

  return {
    read,
    write,
    load,
    clear,
    isolateAccount,
    activeUserId: () => activeUserId,
  };
}

export const creatorImpactCache = createCreatorImpactCache();
