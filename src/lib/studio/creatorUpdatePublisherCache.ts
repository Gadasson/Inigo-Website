import { STUDIO_BOOTSTRAP_FRESHNESS_MS } from '@/lib/studio/studioAccessSession';
import {
  creatorUpdatePublisherSearchQueryKey,
  type CreatorUpdatePublisherSearchPage,
  type CreatorUpdatePublisherSearchQuery,
} from '@/lib/studio/creatorUpdate';

export const CREATOR_UPDATE_PUBLISHER_FRESHNESS_MS = STUDIO_BOOTSTRAP_FRESHNESS_MS;

type SearchEntry = {
  userId: string;
  query: CreatorUpdatePublisherSearchQuery;
  payload: CreatorUpdatePublisherSearchPage;
  storedAt: number;
};

type Inflight = {
  userId: string;
  queryKey: string;
  promise: Promise<CreatorUpdatePublisherSearchPage>;
};

function cacheKey(userId: string, query: CreatorUpdatePublisherSearchQuery): string {
  return `${userId}:${creatorUpdatePublisherSearchQueryKey(query)}`;
}

export function createCreatorUpdatePublisherCache(options?: {
  now?: () => number;
  freshnessMs?: number;
}) {
  const now = options?.now ?? (() => Date.now());
  const freshnessMs = options?.freshnessMs ?? CREATOR_UPDATE_PUBLISHER_FRESHNESS_MS;
  const entries = new Map<string, SearchEntry>();
  const inflight = new Map<string, Inflight>();
  let activeUserId: string | null = null;

  function isolateAccount(userId: string | null) {
    if (activeUserId === userId) return;
    entries.clear();
    inflight.clear();
    activeUserId = userId;
  }

  function read(
    userId: string,
    query: CreatorUpdatePublisherSearchQuery,
  ): CreatorUpdatePublisherSearchPage | null {
    isolateAccount(userId);
    const key = cacheKey(userId, query);
    const entry = entries.get(key);
    if (!entry || entry.userId !== userId) return null;
    const age = now() - entry.storedAt;
    if (age < 0 || age >= freshnessMs) {
      entries.delete(key);
      return null;
    }
    return entry.payload;
  }

  function write(
    userId: string,
    query: CreatorUpdatePublisherSearchQuery,
    payload: CreatorUpdatePublisherSearchPage,
  ) {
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

  function invalidateAccount(userId: string) {
    isolateAccount(userId);
    for (const [key, entry] of entries) {
      if (entry.userId === userId) entries.delete(key);
    }
    for (const [key, pending] of inflight) {
      if (pending.userId === userId) inflight.delete(key);
    }
  }

  async function load(input: {
    userId: string;
    query: CreatorUpdatePublisherSearchQuery;
    fetch: () => Promise<CreatorUpdatePublisherSearchPage>;
  }): Promise<CreatorUpdatePublisherSearchPage> {
    isolateAccount(input.userId);
    const cached = read(input.userId, input.query);
    if (cached) return cached;
    const key = cacheKey(input.userId, input.query);
    const queryKey = creatorUpdatePublisherSearchQueryKey(input.query);
    const pending = inflight.get(key);
    if (pending && pending.userId === input.userId && pending.queryKey === queryKey) {
      return pending.promise;
    }
    const promise = input
      .fetch()
      .then((payload) => {
        if (activeUserId === input.userId) write(input.userId, input.query, payload);
        return payload;
      })
      .finally(() => {
        const current = inflight.get(key);
        if (current?.promise === promise) inflight.delete(key);
      });
    inflight.set(key, { userId: input.userId, queryKey, promise });
    return promise;
  }

  return {
    read,
    write,
    load,
    clear,
    invalidateAccount,
    isolateAccount,
    activeUserId: () => activeUserId,
  };
}

export const creatorUpdatePublisherCache = createCreatorUpdatePublisherCache();
