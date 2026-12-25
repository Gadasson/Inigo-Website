import { studioFetch, studioFetchForm, StudioApiError } from '@/lib/api/studioApiClient';
import {
  creatorUpdateDetailPath,
  creatorUpdateEndPromotionPath,
  creatorUpdateImagePath,
  creatorUpdateListRequestPath,
  creatorUpdatePublisherSearchRequestPath,
  creatorUpdateSubmitPath,
  creatorUpdateWithdrawPath,
  parseCreatorUpdateListPage,
  parseCreatorUpdatePublisherSearchPage,
  creatorUpdatePatchPayload,
  parseCreatorUpdateRecord,
  type CreatorUpdateListPage,
  type CreatorUpdateListQuery,
  type CreatorUpdatePublisherSearchPage,
  type CreatorUpdatePublisherSearchQuery,
  type CreatorUpdateRecord,
  type CreatorUpdateWritePayload,
} from '@/lib/studio/creatorUpdate';

export type CreatorUpdateApiFailure = {
  reasonCode: string | null;
  detail: string;
  field: string | null;
  status: number | null;
};

async function withToken<T>(token: string | null, call: (authToken: string) => Promise<T>): Promise<T> {
  if (!token) throw new StudioApiError('Not authenticated', 401, null);
  return call(token);
}

export function parseCreatorUpdateApiFailure(error: unknown): CreatorUpdateApiFailure {
  if (error instanceof StudioApiError && error.body && typeof error.body === 'object' && !Array.isArray(error.body)) {
    const body = error.body as { reason_code?: unknown; detail?: unknown; details?: unknown };
    const reasonCode = typeof body.reason_code === 'string' ? body.reason_code : null;
    const details =
      body.details && typeof body.details === 'object' && !Array.isArray(body.details)
        ? (body.details as { field?: unknown })
        : null;
    const field = details && typeof details.field === 'string' ? details.field : null;
    return {
      reasonCode,
      detail:
        typeof body.detail === 'string' && body.detail.trim()
          ? body.detail
          : reasonCode || error.message,
      field,
      status: error.status,
    };
  }
  if (error instanceof StudioApiError) {
    return { reasonCode: null, detail: error.message, field: null, status: error.status };
  }
  if (error instanceof Error && error.message.trim()) {
    return { reasonCode: null, detail: error.message, field: null, status: null };
  }
  return { reasonCode: null, detail: 'Something went wrong. Please try again.', field: null, status: null };
}

function requireRecord(value: unknown): CreatorUpdateRecord {
  const parsed = parseCreatorUpdateRecord(value);
  if (!parsed) throw new StudioApiError('Invalid creator update response', 500, value);
  return parsed;
}

function requireList(value: unknown): CreatorUpdateListPage {
  const parsed = parseCreatorUpdateListPage(value);
  if (!parsed) throw new StudioApiError('Invalid creator update list response', 500, value);
  return parsed;
}

export async function listCreatorUpdates(
  token: string | null,
  query: CreatorUpdateListQuery,
  signal?: AbortSignal,
): Promise<CreatorUpdateListPage> {
  return withToken(token, async (authToken) =>
    requireList(
      await studioFetch<unknown>(creatorUpdateListRequestPath(query), {
        token: authToken,
        signal,
      }),
    ),
  );
}

export async function getCreatorUpdate(
  token: string | null,
  id: number,
  signal?: AbortSignal,
): Promise<CreatorUpdateRecord> {
  return withToken(token, async (authToken) =>
    requireRecord(
      await studioFetch<unknown>(creatorUpdateDetailPath(id), {
        token: authToken,
        signal,
      }),
    ),
  );
}

export async function searchCreatorUpdatePublishers(
  token: string | null,
  query: CreatorUpdatePublisherSearchQuery,
  signal?: AbortSignal,
): Promise<CreatorUpdatePublisherSearchPage> {
  return withToken(token, async (authToken) => {
    const parsed = parseCreatorUpdatePublisherSearchPage(
      await studioFetch<unknown>(creatorUpdatePublisherSearchRequestPath(query), {
        token: authToken,
        signal,
      }),
    );
    if (!parsed) throw new StudioApiError('Invalid creator update publisher response', 500, null);
    return parsed;
  });
}

export async function createCreatorUpdate(
  token: string | null,
  payload: CreatorUpdateWritePayload,
  signal?: AbortSignal,
): Promise<CreatorUpdateRecord> {
  return withToken(token, async (authToken) =>
    requireRecord(
      await studioFetch<unknown>('/api/studio/creator-updates/', {
        method: 'POST',
        body: payload,
        token: authToken,
        signal,
      }),
    ),
  );
}

export async function patchCreatorUpdate(
  token: string | null,
  id: number,
  payload: CreatorUpdateWritePayload | { image: null; expected_updated_at: string },
  signal?: AbortSignal,
): Promise<CreatorUpdateRecord> {
  return withToken(token, async (authToken) =>
    requireRecord(
      await studioFetch<unknown>(creatorUpdateDetailPath(id), {
        method: 'PATCH',
        body: creatorUpdatePatchPayload(payload),
        token: authToken,
        signal,
      }),
    ),
  );
}

export async function deleteCreatorUpdate(
  token: string | null,
  id: number,
  signal?: AbortSignal,
): Promise<void> {
  return withToken(token, async (authToken) => {
    await studioFetch<unknown>(creatorUpdateDetailPath(id), {
      method: 'DELETE',
      token: authToken,
      signal,
    });
  });
}

export async function uploadCreatorUpdateImage(
  token: string | null,
  id: number,
  file: File,
  signal?: AbortSignal,
): Promise<CreatorUpdateRecord> {
  return withToken(token, async (authToken) => {
    const formData = new FormData();
    formData.set('image', file);
    return requireRecord(
      await studioFetchForm<unknown>(creatorUpdateImagePath(id), {
        formData,
        token: authToken,
        signal,
      }),
    );
  });
}

export async function submitCreatorUpdate(
  token: string | null,
  id: number,
  expectedUpdatedAt: string,
  signal?: AbortSignal,
): Promise<CreatorUpdateRecord> {
  return withToken(token, async (authToken) =>
    requireRecord(
      await studioFetch<unknown>(creatorUpdateSubmitPath(id), {
        method: 'POST',
        body: { expected_updated_at: expectedUpdatedAt },
        token: authToken,
        signal,
      }),
    ),
  );
}

export async function withdrawCreatorUpdate(
  token: string | null,
  id: number,
  signal?: AbortSignal,
): Promise<CreatorUpdateRecord> {
  return withToken(token, async (authToken) =>
    requireRecord(
      await studioFetch<unknown>(creatorUpdateWithdrawPath(id), {
        method: 'POST',
        body: {},
        token: authToken,
        signal,
      }),
    ),
  );
}

export async function endCreatorUpdatePromotion(
  token: string | null,
  id: number,
  signal?: AbortSignal,
): Promise<CreatorUpdateRecord> {
  return withToken(token, async (authToken) =>
    requireRecord(
      await studioFetch<unknown>(creatorUpdateEndPromotionPath(id), {
        method: 'POST',
        body: {},
        token: authToken,
        signal,
      }),
    ),
  );
}
