'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import { hasCreatorUpdatesStudioAccess } from '@/lib/api/studioBootstrap';
import {
  deleteCreatorUpdate,
  endCreatorUpdatePromotion,
  listCreatorUpdates,
  parseCreatorUpdateApiFailure,
  withdrawCreatorUpdate,
} from '@/lib/api/studioCreatorUpdates';
import { creatorUpdateListCache } from '@/lib/studio/creatorUpdateCache';
import {
  CREATOR_UPDATE_LIST_FILTERS,
  CREATOR_UPDATE_PAGE_SIZE,
  creatorUpdateCreatedOnBehalf,
  creatorUpdateFailureMessageKey,
  creatorUpdateHasLivePublication,
  creatorUpdateListImage,
  creatorUpdateListHasVideo,
  creatorUpdateListTitle,
  creatorUpdateOperatorIdentity,
  creatorUpdatePendingLiveEdit,
  creatorUpdatePromotionDisplay,
  type CreatorUpdateListFilter,
  type CreatorUpdateRecord,
} from '@/lib/studio/creatorUpdate';
import { CREATOR_UPDATES_NEW_HREF, creatorUpdateHref } from '@/lib/studio/studioAreas';
import StudioConfirmDialog from '@/components/studio/StudioConfirmDialog';

type Props = {
  active?: boolean;
};

type ConfirmKind = 'delete' | 'withdraw' | 'end_promotion';

const FILTER_KEYS = {
  all: 'filterAll',
  published: 'filterPublished',
  pending_review: 'filterPending',
  draft: 'filterDrafts',
} as const;

const STATUS_KEYS = {
  draft: 'status_draft',
  pending_review: 'status_pending_review',
  changes_requested: 'status_changes_requested',
  rejected: 'status_rejected',
  published: 'status_published',
  withdrawn: 'status_withdrawn',
} as const;

function Thumb({ url, video = false }: { url: string | null; video?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (video) {
    return (
      <span className="studio-update-thumb-video">
        <Thumb url={url} />
        <span className="studio-update-thumb-video__badge" aria-hidden>
          <svg viewBox="0 0 12 12">
            <path d="M4 2.5v7l5.5-3.5L4 2.5Z" fill="currentColor" />
          </svg>
        </span>
      </span>
    );
  }
  if (!url || failed) {
    return (
      <span className="studio-update-thumb studio-update-thumb--empty" aria-hidden>
        <svg viewBox="0 0 24 24" fill="none">
          <path d="M4 15c3-5 5-5 8 0s5 5 8 0" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="studio-update-thumb"
      src={url}
      alt=""
      width={72}
      height={48}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

export default function MyCreatorUpdates({ active = true }: Props) {
  const t = useTranslations('updates');
  const { user, getIdToken } = useAuth();
  const { status, enabled, creatorUpdates } = useStudioAccess();
  const allowed =
    status.state === 'connected' && hasCreatorUpdatesStudioAccess({ enabled, creatorUpdates });
  const allowedRef = useRef(allowed);
  allowedRef.current = allowed;
  const userId = user?.uid ?? null;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const [filter, setFilter] = useState<CreatorUpdateListFilter>('all');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<CreatorUpdateRecord[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<{ kind: ConfirmKind; row: CreatorUpdateRecord } | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const requestSeq = useRef(0);

  const load = useCallback(
    async (nextFilter: CreatorUpdateListFilter, nextPage: number, options?: { force?: boolean }) => {
      const accountId = userIdRef.current;
      if (!accountId || !allowedRef.current) return;
      const seq = ++requestSeq.current;
      const query = { filter: nextFilter, page: nextPage, pageSize: CREATOR_UPDATE_PAGE_SIZE };
      if (options?.force) creatorUpdateListCache.invalidateAccount(accountId);
      setLoading(true);
      setError(null);
      try {
        const payload = await creatorUpdateListCache.load({
          userId: accountId,
          query,
          fetch: async () => {
            const token = await getIdToken();
            return listCreatorUpdates(token, query);
          },
        });
        if (seq !== requestSeq.current || userIdRef.current !== accountId) return;
        setRows(payload.results);
        setHasMore(payload.hasMore);
      } catch (err) {
        if (seq !== requestSeq.current || userIdRef.current !== accountId) return;
        const failure = parseCreatorUpdateApiFailure(err);
        const messageKey = creatorUpdateFailureMessageKey(failure.reasonCode);
        setError(messageKey ? t(messageKey) : failure.detail);
        setRows([]);
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [getIdToken, t],
  );

  useEffect(() => {
    creatorUpdateListCache.isolateAccount(userId);
    setRows([]);
    setPage(1);
    setFilter('all');
    setError(null);
    setMenuId(null);
  }, [userId]);

  useEffect(() => {
    if (!active || !allowed || !userId) {
      if (!allowed || !userId) {
        creatorUpdateListCache.clear(userId);
        setRows([]);
        setLoading(false);
      }
      return;
    }
    void load(filter, page);
  }, [active, allowed, userId, filter, page, load]);

  const runAction = async () => {
    if (!confirm || !userId) return;
    setBusyId(confirm.row.id);
    try {
      const token = await getIdToken();
      if (confirm.kind === 'delete') await deleteCreatorUpdate(token, confirm.row.id);
      if (confirm.kind === 'withdraw') await withdrawCreatorUpdate(token, confirm.row.id);
      if (confirm.kind === 'end_promotion') await endCreatorUpdatePromotion(token, confirm.row.id);
      creatorUpdateListCache.invalidateAccount(userId);
      setConfirm(null);
      await load(filter, page, { force: true });
    } catch (err) {
      const failure = parseCreatorUpdateApiFailure(err);
      const messageKey = creatorUpdateFailureMessageKey(failure.reasonCode);
      setError(messageKey ? t(messageKey) : failure.detail);
    } finally {
      setBusyId(null);
    }
  };

  if (!allowed) return null;

  const promotionLabel = (row: CreatorUpdateRecord) => {
    const display = creatorUpdatePromotionDisplay(row);
    if (display.kind === 'none') return t('promotionNone');
    if (display.kind === 'not_started') return t('promotionNotStarted');
    if (display.kind === 'ended') return t('promotionEnded');
    return t('promotionRemaining', { count: display.days });
  };

  const statusLabel = (row: CreatorUpdateRecord) => {
    if (creatorUpdatePendingLiveEdit(row)) return t('statusLivePending');
    return t(STATUS_KEYS[row.status]);
  };

  return (
    <section className="studio-updates" aria-labelledby="studio-updates-heading">
      <div className="studio-updates__head">
        <h2 id="studio-updates-heading" className="visually-hidden">
          {t('manageHeading')}
        </h2>
        <Link href={CREATOR_UPDATES_NEW_HREF} className="studio-form__submit studio-updates__create">
          {t('newUpdate')}
        </Link>
        <div className="studio-session-filters" role="tablist" aria-label={t('filterAria')}>
          {CREATOR_UPDATE_LIST_FILTERS.map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={filter === option}
              className={`studio-session-filters__btn${
                filter === option ? ' studio-session-filters__btn--active' : ''
              }`}
              onClick={() => {
                setPage(1);
                setFilter(option);
              }}
            >
              {t(FILTER_KEYS[option])}
            </button>
          ))}
        </div>
      </div>

      {loading ? <p className="studio-session-list__status">{t('loading')}</p> : null}
      {error ? (
        <p className="studio-form__error" role="alert">
          {error}
        </p>
      ) : null}

      {!loading && rows.length === 0 && !error ? (
        <div className="studio-session-list__empty">
          <p className="studio-session-list__empty-title">{t('emptyTitle')}</p>
          <p className="studio-session-list__empty-text">{t('emptyBody')}</p>
        </div>
      ) : null}

      {rows.length > 0 ? (
        <>
          <div className="studio-updates__table-wrap">
            <table className="studio-updates__table">
              <thead>
                <tr>
                  <th scope="col">{t('colUpdate')}</th>
                  <th scope="col">{t('colKind')}</th>
                  <th scope="col">{t('colStatus')}</th>
                  <th scope="col">{t('colPromotion')}</th>
                  <th scope="col">
                    <span className="visually-hidden">{t('colActions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <div className="studio-updates__identity">
                        <Thumb url={creatorUpdateListImage(row)} video={creatorUpdateListHasVideo(row)} />
                        <div>
                          <Link href={creatorUpdateHref(row.id)} className="studio-updates__title">
                            {creatorUpdateListTitle(row) || t('untitled')}
                          </Link>
                          {creatorUpdateCreatedOnBehalf(row) ? (
                            <p className="studio-updates__publisher">
                              {t('publishedAs', {
                                name: row.publisherDisplayName || t('publisherUnknown'),
                              })}
                            </p>
                          ) : null}
                          {creatorUpdateCreatedOnBehalf(row) && creatorUpdateOperatorIdentity(row) ? (
                            <p className="studio-updates__operator">
                              {t('createdByOperator', {
                                name: creatorUpdateOperatorIdentity(row)!.displayName,
                              })}
                            </p>
                          ) : null}
                          {row.reviewFeedback ? (
                            <p className="studio-updates__feedback">{row.reviewFeedback}</p>
                          ) : null}
                          {creatorUpdateHasLivePublication(row) && row.status !== 'published' ? (
                            <p className="studio-updates__live">{t('livePublication')}</p>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td>{row.kind === 'invitation' ? t('kindInvitation') : t('kindMessage')}</td>
                    <td>
                      <span className={`studio-update-status studio-update-status--${row.status}`}>
                        {statusLabel(row)}
                      </span>
                    </td>
                    <td>{promotionLabel(row)}</td>
                    <td>
                      <RowMenu
                        row={row}
                        open={menuId === row.id}
                        busy={busyId === row.id}
                        onToggle={() => setMenuId((current) => (current === row.id ? null : row.id))}
                        onConfirm={(kind) => {
                          setMenuId(null);
                          setConfirm({ kind, row });
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="studio-updates__cards">
            {rows.map((row) => (
              <li key={row.id} className="studio-updates__card">
                <div className="studio-updates__identity">
                  <Thumb url={creatorUpdateListImage(row)} video={creatorUpdateListHasVideo(row)} />
                  <div>
                    <Link href={creatorUpdateHref(row.id)} className="studio-updates__title">
                      {creatorUpdateListTitle(row) || t('untitled')}
                    </Link>
                    <p>
                      {row.kind === 'invitation' ? t('kindInvitation') : t('kindMessage')} · {statusLabel(row)}
                    </p>
                    {creatorUpdateCreatedOnBehalf(row) ? (
                      <p className="studio-updates__publisher">
                        {t('publishedAs', {
                          name: row.publisherDisplayName || t('publisherUnknown'),
                        })}
                      </p>
                    ) : null}
                    {creatorUpdateCreatedOnBehalf(row) && creatorUpdateOperatorIdentity(row) ? (
                      <p className="studio-updates__operator">
                        {t('createdByOperator', {
                          name: creatorUpdateOperatorIdentity(row)!.displayName,
                        })}
                      </p>
                    ) : null}
                    <p>{promotionLabel(row)}</p>
                    {row.reviewFeedback ? <p className="studio-updates__feedback">{row.reviewFeedback}</p> : null}
                  </div>
                </div>
                <RowMenu
                  row={row}
                  open={menuId === row.id}
                  busy={busyId === row.id}
                  onToggle={() => setMenuId((current) => (current === row.id ? null : row.id))}
                  onConfirm={(kind) => {
                    setMenuId(null);
                    setConfirm({ kind, row });
                  }}
                />
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {hasMore || page > 1 ? (
        <div className="studio-updates__pager">
          <button
            type="button"
            className="studio-update-editor__secondary"
            disabled={page <= 1 || loading}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            {t('pagePrev')}
          </button>
          <button
            type="button"
            className="studio-update-editor__secondary"
            disabled={!hasMore || loading}
            onClick={() => setPage((current) => current + 1)}
          >
            {t('pageNext')}
          </button>
        </div>
      ) : null}

      <StudioConfirmDialog
        open={confirm != null}
        title={
          confirm?.kind === 'delete'
            ? t('confirmDeleteTitle')
            : confirm?.kind === 'withdraw'
              ? t('confirmWithdrawTitle')
              : t('confirmEndPromotionTitle')
        }
        message={
          confirm?.kind === 'delete'
            ? t('confirmDeleteBody')
            : confirm?.kind === 'withdraw'
              ? t('confirmWithdrawBody')
              : t('confirmEndPromotionBody')
        }
        cancelLabel={t('cancel')}
        confirmLabel={
          confirm?.kind === 'delete'
            ? t('confirmDeleteAction')
            : confirm?.kind === 'withdraw'
              ? t('confirmWithdrawAction')
              : t('confirmEndPromotionAction')
        }
        confirmBusy={busyId != null}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void runAction()}
      />
    </section>
  );
}

function RowMenu({
  row,
  open,
  busy,
  onToggle,
  onConfirm,
}: {
  row: CreatorUpdateRecord;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onConfirm: (kind: ConfirmKind) => void;
}) {
  const t = useTranslations('updates');
  const actions = row.permittedActions;
  const hasMenu =
    actions.edit || actions.delete || actions.withdraw || actions.end_promotion || actions.submit;
  if (!hasMenu) return null;
  return (
    <div className="studio-update-menu">
      <button
        type="button"
        className="studio-update-menu__btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('openMenu')}
        disabled={busy}
        onClick={onToggle}
      >
        ⋯
      </button>
      {open ? (
        <div className="studio-update-menu__list" role="menu">
          {actions.edit ? (
            <Link href={creatorUpdateHref(row.id)} role="menuitem">
              {t('actionEdit')}
            </Link>
          ) : null}
          {actions.end_promotion ? (
            <button type="button" role="menuitem" onClick={() => onConfirm('end_promotion')}>
              {t('actionEndPromotion')}
            </button>
          ) : null}
          {actions.withdraw ? (
            <button type="button" role="menuitem" onClick={() => onConfirm('withdraw')}>
              {t('actionWithdraw')}
            </button>
          ) : null}
          {actions.delete ? (
            <button type="button" role="menuitem" onClick={() => onConfirm('delete')}>
              {t('actionDelete')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
