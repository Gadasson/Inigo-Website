import { studioFetch, StudioApiError } from '@/lib/api/studioApiClient';
import {
  parseCreatorUpdateApiFailure,
  type CreatorUpdateApiFailure,
} from '@/lib/api/studioCreatorUpdates';
import {
  creatorUpdateReviewApprovePath,
  creatorUpdateReviewDetailPath,
  creatorUpdateReviewEndPromotionPath,
  creatorUpdateReviewListRequestPath,
  creatorUpdateReviewRejectPath,
  creatorUpdateReviewRequestChangesPath,
  creatorUpdateReviewWithdrawPath,
  parseCreatorUpdateReviewListPage,
  parseCreatorUpdateReviewRecord,
  type CreatorUpdateReviewListPage,
  type CreatorUpdateReviewListQuery,
  type CreatorUpdateReviewRecord,
} from '@/lib/studio/creatorUpdateReview';

export type { CreatorUpdateApiFailure };
export { parseCreatorUpdateApiFailure };

async function withToken<T>(token: string | null, call: (authToken: string) => Promise<T>): Promise<T> {
  if (!token) throw new StudioApiError('Not authenticated', 401, null);
  return call(token);
}

function requireRecord(value: unknown): CreatorUpdateReviewRecord {
  const parsed = parseCreatorUpdateReviewRecord(value);
  if (!parsed) throw new StudioApiError('Invalid creator update review response', 500, value);
  return parsed;
}

function requireList(value: unknown): CreatorUpdateReviewListPage {
  const parsed = parseCreatorUpdateReviewListPage(value);
  if (!parsed) throw new StudioApiError('Invalid creator update review list response', 500, value);
  return parsed;
}

export async function listCreatorUpdateReviews(
  token: string | null,
  query: CreatorUpdateReviewListQuery,
  signal?: AbortSignal,
): Promise<CreatorUpdateReviewListPage> {
  return withToken(token, async (authToken) =>
    requireList(
      await studioFetch<unknown>(creatorUpdateReviewListRequestPath(query), {
        token: authToken,
        signal,
      }),
    ),
  );
}

export async function getCreatorUpdateReview(
  token: string | null,
  id: number,
  signal?: AbortSignal,
): Promise<CreatorUpdateReviewRecord> {
  return withToken(token, async (authToken) =>
    requireRecord(
      await studioFetch<unknown>(creatorUpdateReviewDetailPath(id), {
        token: authToken,
        signal,
      }),
    ),
  );
}

export async function approveCreatorUpdateReview(
  token: string | null,
  id: number,
  expectedUpdatedAt: string,
  signal?: AbortSignal,
): Promise<CreatorUpdateReviewRecord> {
  return withToken(token, async (authToken) =>
    requireRecord(
      await studioFetch<unknown>(creatorUpdateReviewApprovePath(id), {
        method: 'POST',
        body: { expected_updated_at: expectedUpdatedAt },
        token: authToken,
        signal,
      }),
    ),
  );
}

export async function requestCreatorUpdateReviewChanges(
  token: string | null,
  id: number,
  feedback: string,
  expectedUpdatedAt: string,
  signal?: AbortSignal,
): Promise<CreatorUpdateReviewRecord> {
  return withToken(token, async (authToken) =>
    requireRecord(
      await studioFetch<unknown>(creatorUpdateReviewRequestChangesPath(id), {
        method: 'POST',
        body: { feedback, expected_updated_at: expectedUpdatedAt },
        token: authToken,
        signal,
      }),
    ),
  );
}

export async function rejectCreatorUpdateReview(
  token: string | null,
  id: number,
  feedback: string,
  expectedUpdatedAt: string,
  signal?: AbortSignal,
): Promise<CreatorUpdateReviewRecord> {
  return withToken(token, async (authToken) =>
    requireRecord(
      await studioFetch<unknown>(creatorUpdateReviewRejectPath(id), {
        method: 'POST',
        body: { feedback, expected_updated_at: expectedUpdatedAt },
        token: authToken,
        signal,
      }),
    ),
  );
}

export async function withdrawCreatorUpdateReview(
  token: string | null,
  id: number,
  signal?: AbortSignal,
): Promise<CreatorUpdateReviewRecord> {
  return withToken(token, async (authToken) =>
    requireRecord(
      await studioFetch<unknown>(creatorUpdateReviewWithdrawPath(id), {
        method: 'POST',
        body: {},
        token: authToken,
        signal,
      }),
    ),
  );
}

export async function endCreatorUpdateReviewPromotion(
  token: string | null,
  id: number,
  signal?: AbortSignal,
): Promise<CreatorUpdateReviewRecord> {
  return withToken(token, async (authToken) =>
    requireRecord(
      await studioFetch<unknown>(creatorUpdateReviewEndPromotionPath(id), {
        method: 'POST',
        body: {},
        token: authToken,
        signal,
      }),
    ),
  );
}
