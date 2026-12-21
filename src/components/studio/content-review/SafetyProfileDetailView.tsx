'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { useStudioAccess } from '@/contexts/StudioAccessContext';
import SafetyGuidanceSections from '@/components/studio/content-review/SafetyGuidanceSections';
import SafetyProfileEditorDialog from '@/components/studio/content-review/SafetyProfileEditorDialog';
import SafetyProfilePractitionerPreview from '@/components/studio/content-review/SafetyProfilePractitionerPreview';
import { parseContentReviewApiFailure } from '@/lib/api/studioContentReview';
import {
  fetchSafetyProfile,
  type SafetyProfileDetail,
} from '@/lib/api/studioContentReviewSafety';
import {
  canApproveSafetyProfiles,
  canEditSafetyDrafts,
} from '@/lib/studio/contentReviewEditor';
import {
  displayPolicyLabelKey,
  profileTitle,
  safetyUsageMessageKey,
  safetyVersionStatusLabelKey,
} from '@/lib/studio/safetyProfileEditor';
import { SAFETY_PROFILES_HREF } from '@/lib/studio/studioAreas';
import { formatSessionDate } from '@/lib/studio/formatSessionDate';

type Props = { profileId: string };

function StatusBadge({
  status,
  label,
}: {
  status: string;
  label: string;
}) {
  const tone =
    status === 'approved'
      ? ' studio-sp-status--approved'
      : status === 'draft'
        ? ' studio-sp-status--draft'
        : status === 'retired'
          ? ' studio-sp-status--retired'
          : '';
  return <span className={`studio-sp-status${tone}`}>{label}</span>;
}

export default function SafetyProfileDetailView({ profileId }: Props) {
  const t = useTranslations('contentReview');
  const locale = useLocale() === 'he' ? 'he' : 'en';
  const { getIdToken } = useAuth();
  const { contentReview } = useStudioAccess();
  const canEdit = canEditSafetyDrafts(contentReview);
  const canApprove = canApproveSafetyProfiles(contentReview);
  const [detail, setDetail] = useState<SafetyProfileDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<'edit-draft' | 'clone' | 'new-version'>('edit-draft');
  const [previewLang, setPreviewLang] = useState<'he' | 'en'>(locale);
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getIdToken();
        const payload = await fetchSafetyProfile(profileId, token);
        if (!cancelled) setDetail(payload);
      } catch (err) {
        if (!cancelled) setError(parseContentReviewApiFailure(err).detail);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profileId, getIdToken, reloadKey]);

  if (loading) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-dd-page studio-cr-page">
          <p role="status">{t('safety.loadingEditor')}</p>
        </div>
      </main>
    );
  }

  if (error || !detail) {
    return (
      <main className="studio-workspace">
        <div className="studio-workspace__container studio-dd-page studio-cr-page">
          <Link href={SAFETY_PROFILES_HREF} className="studio-form-page__back">
            ← {t('safety.backToLibrary')}
          </Link>
          <div className="studio-session-list__empty" role="alert">
            <p className="studio-session-list__empty-title">{t('errorTitle')}</p>
            <p className="studio-session-list__empty-text">{error ?? t('errorBody')}</p>
            <button
              type="button"
              className="studio-form__submit"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              {t('retry')}
            </button>
          </div>
        </div>
      </main>
    );
  }

  const approved = detail.current_approved_content;
  const approvedVersion = detail.current_approved_version;
  const draft = detail.open_draft_content;
  const draftVersion = detail.open_draft_version;
  const currentVersionId = approvedVersion?.id ?? approved?.id ?? null;

  return (
    <main className="studio-workspace">
      <div className="studio-workspace__container studio-dd-page studio-cr-page studio-sp-detail">
        <Link href={SAFETY_PROFILES_HREF} className="studio-form-page__back">
          ← {t('safety.backToLibrary')}
        </Link>

        <header className="studio-sp-detail__header">
          <div className="studio-sp-detail__heading">
            <div className="studio-sp-detail__title-row">
              <h1 className="studio-cr-workspace__title">{profileTitle(detail, locale)}</h1>
              {detail.has_approved_version ? (
                <StatusBadge status="approved" label={t('safety.statusApproved')} />
              ) : null}
              {detail.has_open_draft ? (
                <StatusBadge status="draft" label={t('safety.statusDraft')} />
              ) : null}
            </div>
            <p className="studio-cr-workspace__subtitle">
              {safetyUsageMessageKey(detail.usage.total_active_assignments) === 'usageNone'
                ? t('safety.usageNone')
                : t('safety.usageCount', { count: detail.usage.total_active_assignments })}
            </p>
          </div>

          <div className="studio-sp-detail__actions">
            {canEdit && draft ? (
              <button
                type="button"
                className="studio-form__submit"
                onClick={() => {
                  setEditorMode('edit-draft');
                  setEditorOpen(true);
                }}
              >
                {t('safety.editDraftTitle')}
              </button>
            ) : null}
            {canEdit && !draft ? (
              <button
                type="button"
                className="studio-form__submit"
                onClick={() => {
                  setEditorMode('new-version');
                  setEditorOpen(true);
                }}
              >
                {t('safety.createNewVersion')}
              </button>
            ) : null}
            {canEdit ? (
              <button
                type="button"
                className="studio-confirm-dialog__btn--secondary"
                onClick={() => {
                  setEditorMode('clone');
                  setEditorOpen(true);
                }}
              >
                {t('safety.cloneAndAdapt')}
              </button>
            ) : null}
            {approved ? (
              <button
                type="button"
                className="studio-confirm-dialog__btn--secondary"
                onClick={() => setPreviewOpen(true)}
              >
                {t('safety.practitionerPreview')}
              </button>
            ) : null}
          </div>
        </header>

        {canEdit ? (
          <div className="studio-sp-detail__helpers">
            {canEdit && !draft ? <p>{t('safety.newVersionNote')}</p> : null}
            <p>{t('safety.cloneNote')}</p>
          </div>
        ) : null}

        <div className="studio-sp-detail__layout">
          <section className="studio-cr-step studio-sp-reading" aria-labelledby="safety-guidance-heading">
            <div className="studio-sp-reading__header">
              <div>
                <h2 id="safety-guidance-heading" className="studio-cr-step__title">
                  {approved ? t('safety.approvedGuidance') : t('safety.noApproved')}
                </h2>
                {approvedVersion ? (
                  <p className="studio-sp-reading__meta">
                    {t('safety.currentApprovedVersion', { version: approvedVersion.version })}
                  </p>
                ) : null}
              </div>
              <div className="studio-cr-lang-tabs" role="tablist" aria-label={t('safety.contentLangAria')}>
                {(['he', 'en'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    role="tab"
                    aria-selected={previewLang === lang}
                    className={`studio-cr-steps__btn${previewLang === lang ? ' studio-cr-steps__btn--active' : ''}`}
                    onClick={() => setPreviewLang(lang)}
                  >
                    {lang === 'he' ? t('languageHe') : t('languageEn')}
                  </button>
                ))}
              </div>
            </div>

            {approved ? (
              <SafetyGuidanceSections content={approved} lang={previewLang} />
            ) : (
              <p className="studio-cr-empty-inline">{t('safety.noApproved')}</p>
            )}

            {draft ? (
              <p className="studio-cr-phase-note">
                {t('safety.openDraftNote', {
                  updated: formatSessionDate(draft.updated_at ?? undefined, locale) || '',
                })}
              </p>
            ) : null}
          </section>

          <aside className="studio-sp-panel" aria-labelledby="safety-profile-info-heading">
            <h2 id="safety-profile-info-heading" className="studio-sp-panel__title">
              {t('safety.profileInfo')}
            </h2>
            <dl className="studio-sp-panel__list">
              {approvedVersion ? (
                <div>
                  <dt>{t('safety.currentApprovedVersionLabel')}</dt>
                  <dd>{t('safety.versionNumber', { version: approvedVersion.version })}</dd>
                </div>
              ) : null}
              {approvedVersion ? (
                <div>
                  <dt>{t('safety.approvalStatus')}</dt>
                  <dd>{t(safetyVersionStatusLabelKey(approvedVersion.status))}</dd>
                </div>
              ) : null}
              {approvedVersion?.approved_at ? (
                <div>
                  <dt>{t('safety.approvalDate')}</dt>
                  <dd>{formatSessionDate(approvedVersion.approved_at, locale)}</dd>
                </div>
              ) : null}
              {approvedVersion?.approved_by_id != null ? (
                <div>
                  <dt>{t('safety.approvedBy')}</dt>
                  <dd>{t('safety.approvedById', { id: approvedVersion.approved_by_id })}</dd>
                </div>
              ) : null}
              <div>
                <dt>{t('safety.usageLabel')}</dt>
                <dd>
                  {safetyUsageMessageKey(detail.usage.total_active_assignments) === 'usageNone'
                    ? t('safety.usageNone')
                    : t('safety.usageCount', { count: detail.usage.total_active_assignments })}
                </dd>
              </div>
              {approvedVersion ? (
                <div>
                  <dt>{t('safety.displayPolicyLabel')}</dt>
                  <dd>{t(displayPolicyLabelKey(approvedVersion.display_policy))}</dd>
                </div>
              ) : null}
              {approvedVersion ? (
                <div>
                  <dt>{t('safety.ackRequirement')}</dt>
                  <dd>
                    {approvedVersion.requires_acknowledgement
                      ? t('safety.ackRequired')
                      : t('safety.ackNotRequired')}
                  </dd>
                </div>
              ) : null}
              {draftVersion ? (
                <div>
                  <dt>{t('safety.openDraftLabel')}</dt>
                  <dd>
                    {t('safety.versionNumber', { version: draftVersion.version })}
                    {draftVersion.updated_at
                      ? ` · ${formatSessionDate(draftVersion.updated_at, locale)}`
                      : ''}
                  </dd>
                </div>
              ) : null}
            </dl>
          </aside>
        </div>

        <details className="studio-sp-history">
          <summary className="studio-sp-history__summary">{t('safety.versionHistory')}</summary>
          {detail.versions.length === 0 ? (
            <p className="studio-cr-empty-inline">{t('safety.noVersions')}</p>
          ) : (
            <ul className="studio-sp-history__list">
              {detail.versions.map((version) => {
                const isCurrent = currentVersionId != null && version.id === currentVersionId;
                return (
                  <li
                    key={version.id}
                    className={`studio-sp-history__item${isCurrent ? ' studio-sp-history__item--current' : ''}`}
                  >
                    <div className="studio-sp-history__row">
                      <p className="studio-sp-history__name">
                        {t('safety.versionNumber', { version: version.version })}
                      </p>
                      <StatusBadge
                        status={version.status}
                        label={t(safetyVersionStatusLabelKey(version.status))}
                      />
                      {isCurrent ? (
                        <span className="studio-sp-history__current">{t('safety.currentVersion')}</span>
                      ) : null}
                    </div>
                    <p className="studio-sp-history__meta">
                      {[
                        version.updated_at
                          ? t('safety.versionUpdated', {
                              date: formatSessionDate(version.updated_at, locale) || '',
                            })
                          : null,
                        version.approved_at
                          ? t('safety.versionApprovedOn', {
                              date: formatSessionDate(version.approved_at, locale) || '',
                            })
                          : null,
                        version.approved_by_id != null
                          ? t('safety.approvedById', { id: version.approved_by_id })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </details>
      </div>

      {approved ? (
        <SafetyProfilePractitionerPreview
          open={previewOpen}
          content={approved}
          lang={previewLang}
          onLangChange={setPreviewLang}
          onClose={() => setPreviewOpen(false)}
        />
      ) : null}

      <SafetyProfileEditorDialog
        open={editorOpen}
        mode={editorMode}
        profileId={detail.id}
        canApprove={canApprove}
        canAttachToSession={false}
        onClose={() => setEditorOpen(false)}
        onSaved={() => {
          setEditorOpen(false);
          setReloadKey((value) => value + 1);
        }}
      />
    </main>
  );
}
