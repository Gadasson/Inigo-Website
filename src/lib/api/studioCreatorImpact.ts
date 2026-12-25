import { studioFetch, StudioApiError } from '@/lib/api/studioApiClient';
import {
  creatorImpactRequestPath,
  parseCreatorImpactPayload,
  type CreatorImpactPayload,
  type CreatorImpactQuery,
} from '@/lib/studio/creatorImpact';

export async function fetchCreatorImpact(
  token: string | null,
  query: CreatorImpactQuery,
  signal?: AbortSignal,
  options?: { sessionCursor?: string | null },
): Promise<CreatorImpactPayload> {
  if (!token) {
    throw new StudioApiError('Your session expired. Please sign in again.', 401, null);
  }

  const data = await studioFetch<unknown>(
    creatorImpactRequestPath(query, {
      includeSessions: true,
      sessionCursor: options?.sessionCursor,
    }),
    {
      method: 'GET',
      token,
      signal,
    },
  );
  const parsed = parseCreatorImpactPayload(data, query);
  if (!parsed) {
    throw new StudioApiError('Invalid creator impact payload.', 500, data);
  }
  return parsed;
}
