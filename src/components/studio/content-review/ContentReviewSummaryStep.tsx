'use client';

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type {
  ContentReviewIssue,
  ContentReviewSessionDetail,
} from '@/lib/api/studioContentReview';
import {
  contentReviewPracticeLeadName,
  contentReviewUploaderName,
  flowStateLabelKey,
  formatContentReviewDuration,
  reviewStatusLabelKey,
  safetyStateLabelKey,
} from '@/lib/studio/contentReviewEditor';
import { formatSessionDate } from '@/lib/studio/formatSessionDate';
import {
  blockingPublicationReasons,
  buildPublishGate,
  completedRequirementKeys,
  hasPhase4APublicationContract,
  informationalIssues,
  isAlreadyLiveSession,
  isLifecycleAmbiguous,
  publicationBlockerMessageKey,
  publicationContractFromDetail,
  recommendationIssues,
  stepForPublicationReason,
  unsavedPublicationSections,
  unsavedSectionStep,
  type ContentReviewPublicationWorkspaceState,
} from '@/lib/studio/contentReviewPublication';
import type { ContentReviewStepId } from '@/lib/studio/contentReviewSteps';
import {
  approvalRequiresReapproval,
  editorialStatusFromDetail,
  editorialStatusLabelKey,
  hasApprovalLifecycleContract,
  publicationBlockedByEditorial,
  publicationReviewerLabel,
  reviewerCanApprove,
  reviewerCanApproveAndPublish,
  reviewerCanPublishApproved,
  reviewerCanTakeOffline,
} from '@/lib/studio/contentReviewLifecycle';
import { localizePrimaryCategoryLabel } from '@/lib/studio/guidedSessionTaxonomyLabels';
import {
  restoreSectionVisible,
  restoreToAppReadiness,
} from '@/lib/studio/contentReviewRestore';

type Translate = (key: string, values?: Record<string, string | number>) => string;

type Props = {
  detail: ContentReviewSessionDetail;
  confirmed: boolean;
  publishing: boolean;
  publishError: string | null;
  publishIssues?: ContentReviewIssue[];
  workspace: ContentReviewPublicationWorkspaceState;
  onConfirmChange: (confirmed: boolean) => void;
  onPublish: () => void;
  onApprove?: () => void;
  onTakeOffline?: () => void;
  onRestore?: () => void;
  lifecycleBusy?: boolean;
  onNavigate: (step: ContentReviewStepId, fields?: string[]) => void;
  onRefresh: () => void;
};

function MetaRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="studio-cr-meta__row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function safetyProfileName(
  assignment: ContentReviewSessionDetail['safety']['assignments'][number],
  locale: string,
  fallback: string,
): string {
  const he = assignment.approved_title_he?.trim();
  const en = assignment.approved_title_en?.trim();
  if (locale === 'he') return he || en || fallback;
  return en || he || fallback;
}

function flowChoiceLabel(
  t: Translate,
  group: 'energy' | 'intensity' | 'roles',
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  try {
    return t(`practiceFlow.${group}.${value}.title`);
  } catch {
    return null;
  }
}

function issueText(
  t: Translate,
  code: string,
  serverMessage: string,
): string {
  const key = publicationBlockerMessageKey(code);
  if (key) {
    try {
      return t(key);
    } catch {
      // fall through
    }
  }
  try {
    return t(`issues.${code}`);
  } catch {
    return serverMessage || t('issues.unknown', { code });
  }
}

export default function ContentReviewSummaryStep({
  detail,
  confirmed,
  publishing,
  publishError,
  publishIssues = [],
  workspace,
  onConfirmChange,
  onPublish,
  onApprove,
  onTakeOffline,
  onRestore,
  lifecycleBusy = false,
  onNavigate,
  onRefresh,
}: Props) {
  const t = useTranslations('contentReview');
  const locale = useLocale() === 'he' ? 'he' : 'en';
  const translate = ((key: string, values?: Record<string, string | number>) =>
    t(key as never, values as never)) as Translate;

  const contract = publicationContractFromDetail(detail);
  const supported = hasPhase4APublicationContract(contract);
  const alreadyLive = isAlreadyLiveSession(detail);
  const offline = detail.review_status === 'offline';
  const restoreVisible = restoreSectionVisible(detail);
  const restore = restoreVisible ? restoreToAppReadiness(detail, workspace) : null;
  const editorialStatus = editorialStatusFromDetail(detail);
  const editorialBlocked = publicationBlockedByEditorial(editorialStatus);
  const lifecycleAware = hasApprovalLifecycleContract(detail.editorial);
  const canApprove = reviewerCanApprove(detail.editorial);
  const needsReapproval = approvalRequiresReapproval(detail.editorial, {
    blockingReasons: contract.blocking_reasons,
    restorationBlockers: contract.restoration_blockers,
  });
  const canApproveAndPublish =
    reviewerCanApproveAndPublish(detail.editorial) && !needsReapproval;
  const canPublishApproved =
    reviewerCanPublishApproved(detail.editorial) && !needsReapproval;
  const canTakeOffline = reviewerCanTakeOffline(detail.editorial);
  const gate = buildPublishGate({
    contract,
    permissions: detail.permissions,
    editorial: detail.editorial,
    confirmed,
    workspace,
    publishing,
  });
  const blockers = blockingPublicationReasons(contract).filter((reason) => {
    if (reason.code === 'permission_denied') return true;
    if (reason.severity === 'recommendation' || reason.code === 'no_sub_categories') {
      return false;
    }
    return true;
  });
  const extraIssues = publishIssues.filter(
    (issue) =>
      issue.severity !== 'recommendation' &&
      issue.severity !== 'warning' &&
      issue.code !== 'no_sub_categories' &&
      !blockers.some((reason) => reason.code === issue.code),
  );
  const recommendations = recommendationIssues(detail.readiness);
  const infoIssues = informationalIssues(detail.readiness);
  const unsaved = unsavedPublicationSections(workspace);
  const completed = completedRequirementKeys(detail);
  const title = detail.creator_metadata.title?.trim() || t('untitled');
  const practiceLead = contentReviewPracticeLeadName({
    instructor_summary: detail.instructor_summary,
    creator_metadata: detail.creator_metadata,
    creator: detail.creator,
  });
  const uploadedBy = contentReviewUploaderName({ uploaded_by: detail.uploaded_by });
  const duration = formatContentReviewDuration(
    detail.creator_metadata.duration_minutes,
    detail.creator_metadata.duration_seconds,
  );
  const languageLabel =
    detail.creator_metadata.language === 'he'
      ? t('languageHe')
      : detail.creator_metadata.language === 'en'
        ? t('languageEn')
        : detail.creator_metadata.language;
  const category = detail.taxonomy.primary_category
    ? localizePrimaryCategoryLabel(
        detail.taxonomy.primary_category,
        detail.taxonomy.primary_category,
        locale,
      )
    : null;
  const assignedProfiles = detail.safety.assignments.map((assignment) =>
    safetyProfileName(assignment, locale, t('unnamedProfile')),
  );
  const flowRoles = detail.practice_flow.flow_roles
    .map((role) => flowChoiceLabel(translate, 'roles', role))
    .filter((label): label is string => Boolean(label));
  const energy = flowChoiceLabel(translate, 'energy', detail.practice_flow.energy_direction);
  const intensity = flowChoiceLabel(translate, 'intensity', detail.practice_flow.intensity);
  const showApproveAndPublish = lifecycleAware && canApproveAndPublish && !alreadyLive;
  const showPublishApproved = lifecycleAware && canPublishApproved && !alreadyLive;
  const showLegacyPublish =
    !lifecycleAware && supported && gate.permitted && !alreadyLive && !editorialBlocked;
  const showConfirmation =
    supported &&
    (showApproveAndPublish || showPublishApproved || showLegacyPublish) &&
    gate.canPublishNow &&
    gate.permitted &&
    !alreadyLive &&
    !editorialBlocked &&
    unsaved.length === 0;
  const showPublish = showApproveAndPublish || showPublishApproved || showLegacyPublish;
  const publishCta = showPublishApproved
    ? t('publication.publishApprovedCta')
    : showApproveAndPublish
      ? t('publication.approveAndPublishCta')
      : t('publication.publishCta');
  const ambiguous = isLifecycleAmbiguous(contract);

  const completedLabels = useMemo(
    () =>
      completed.map((key) => {
        try {
          return t(`publication.completed.${key}` as never);
        } catch {
          return key;
        }
      }),
    [completed, t],
  );

  return (
    <div className="studio-cr-step studio-cr-summary">
      <h2 className="studio-cr-step__title">{t('steps.summary')}</h2>
      <p className="studio-cr-step__lede">
        {supported ? t('publication.lede') : t('summaryLede')}
      </p>

      <section className="studio-cr-summary__identity" aria-label={t('publication.identityAria')}>
        <h3 className="studio-cr-block__title">{title}</h3>
        <p className="studio-cr-summary__meta">
          {[practiceLead || null, duration, languageLabel].filter(Boolean).join(' · ')}
        </p>
      </section>

      <dl className="studio-cr-meta">
        <MetaRow label={t('leadsPractice')} value={practiceLead || t('instructorUnknown')} />
        {uploadedBy ? <MetaRow label={t('uploadedByLabel')} value={uploadedBy} /> : null}
        <MetaRow label={t('fields.reviewStatus')} value={t(reviewStatusLabelKey(detail.review_status))} />
        {editorialStatus ? (
          <MetaRow
            label={t('fields.editorialStatus')}
            value={t(editorialStatusLabelKey(editorialStatus) as never)}
          />
        ) : null}
        <MetaRow label={t('fields.primaryCategory')} value={category} />
        <MetaRow
          label={t('fields.safetyState')}
          value={t(safetyStateLabelKey(detail.safety.safety_review_state))}
        />
        <MetaRow
          label={t('fields.safetyProfiles')}
          value={assignedProfiles.length > 0 ? assignedProfiles.join(locale === 'he' ? ' · ' : ', ') : t('noneListed')}
        />
        <MetaRow
          label={t('fields.flowState')}
          value={t(flowStateLabelKey(detail.practice_flow.flow_curation_state))}
        />
        <MetaRow label={t('fields.energyDirection')} value={energy} />
        <MetaRow label={t('fields.intensity')} value={intensity} />
        <MetaRow
          label={t('fields.flowRoles')}
          value={flowRoles.length > 0 ? flowRoles.join(locale === 'he' ? ' · ' : ', ') : null}
        />
        <MetaRow
          label={t('fields.publicationAvailable')}
          value={
            detail.publication.is_available === true
              ? t('yes')
              : detail.publication.is_available === false
                ? t('no')
                : null
          }
        />
        <MetaRow
          label={t('fields.publishedAt')}
          value={formatSessionDate(detail.publication.published_at ?? undefined, locale)}
        />
      </dl>

      {!supported ? (
        <>
          {detail.review_scope.note ? (
            <p className="studio-cr-phase-note">{detail.review_scope.note}</p>
          ) : (
            <p className="studio-cr-phase-note">{t('summaryScopeNote')}</p>
          )}
          <p className="studio-cr-phase-note">{t('summaryReadOnlyNote')}</p>
        </>
      ) : null}

      {supported ? (
        <section className="studio-cr-summary__status" aria-live="polite">
          {offline ? (
            <p className="studio-cr-summary__blocked">{t('publication.offlineSummary')}</p>
          ) : alreadyLive ? (
            <p className="studio-cr-summary__ready">{t('publication.alreadyLive')}</p>
          ) : gate.canPublishNow && unsaved.length === 0 ? (
            <>
              <p className="studio-cr-summary__ready">{t('publication.readyTitle')}</p>
              <p className="studio-cr-step__lede">{t('publication.readyBody')}</p>
            </>
          ) : (
            <p className="studio-cr-summary__blocked">{t('publication.blockedTitle')}</p>
          )}

          {contract.technically_ready === true ? (
            <p className="studio-cr-readiness__note studio-cr-readiness__note--ok">
              {t('publication.technicallyReady')}
            </p>
          ) : (
            <p className="studio-cr-readiness__note">{t('publication.technicallyBlocked')}</p>
          )}
          {contract.lifecycle_eligible === true ? (
            <p className="studio-cr-readiness__note studio-cr-readiness__note--ok">
              {t('publication.lifecycleEligible')}
            </p>
          ) : (
            <p className="studio-cr-readiness__note">{t('publication.lifecycleNotEligible')}</p>
          )}
          {ambiguous ? (
            <p className="studio-cr-readiness__note">{t('publication.lifecycleAmbiguous')}</p>
          ) : null}
          {!gate.permitted ? (
            <p className="studio-cr-readiness__note">{t('publication.noPublishPermission')}</p>
          ) : null}
        </section>
      ) : null}

      {completedLabels.length > 0 ? (
        <section className="studio-cr-summary__group">
          <h3 className="studio-cr-block__title">{t('publication.completedTitle')}</h3>
          <ul className="studio-cr-summary__list">
            {completedLabels.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {unsaved.length > 0 ? (
        <section className="studio-cr-summary__group" role="status">
          <h3 className="studio-cr-block__title">{t('publication.unsavedTitle')}</h3>
          <ul className="studio-cr-summary__list">
            {unsaved.map((section) => (
              <li key={section}>
                <p>{t(`publication.unsaved.${section}`)}</p>
                <button
                  type="button"
                  className="studio-cr-issue__go"
                  onClick={() => onNavigate(unsavedSectionStep(section))}
                >
                  {t('goToStep')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {supported && (blockers.length > 0 || extraIssues.length > 0) && !alreadyLive ? (
        <section className="studio-cr-summary__group">
          <h3 className="studio-cr-block__title">{t('publication.blockersTitle')}</h3>
          <ul className="studio-cr-readiness__issues">
            {blockers.map((reason) => (
              <li key={reason.code} className="studio-cr-issue studio-cr-issue--blocking">
                <p className="studio-cr-issue__text">
                  {issueText(translate, reason.code, reason.message)}
                </p>
                {reason.code !== 'permission_denied' &&
                reason.code !== 'lifecycle_ambiguous' &&
                reason.code !== 'lifecycle_not_eligible' &&
                reason.code !== 'already_published' ? (
                  <button
                    type="button"
                    className="studio-cr-issue__go"
                    onClick={() => onNavigate(stepForPublicationReason(reason), reason.fields)}
                  >
                    {t('goToStep')}
                  </button>
                ) : null}
              </li>
            ))}
            {extraIssues.map((issue) => (
              <li key={issue.code} className="studio-cr-issue studio-cr-issue--blocking">
                <p className="studio-cr-issue__text">
                  {issueText(translate, issue.code, issue.message)}
                </p>
                <button
                  type="button"
                  className="studio-cr-issue__go"
                  onClick={() => onNavigate(stepForPublicationReason(issue), issue.fields)}
                >
                  {t('goToStep')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {recommendations.length > 0 ? (
        <section className="studio-cr-summary__group">
          <h3 className="studio-cr-block__title">{t('publication.recommendationsTitle')}</h3>
          <ul className="studio-cr-summary__list">
            {recommendations.map((issue) => (
              <li key={issue.code}>{issueText(translate, issue.code, issue.message)}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {infoIssues.length > 0 ? (
        <section className="studio-cr-summary__group">
          <h3 className="studio-cr-block__title">{t('publication.infoTitle')}</h3>
          <ul className="studio-cr-summary__list">
            {infoIssues.map((issue) => (
              <li key={issue.code}>{issueText(translate, issue.code, issue.message)}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {restoreVisible && restore ? (
        <section className="studio-cr-summary__group">
          <h3 className="studio-cr-block__title">{t('restore.title')}</h3>
          <p className="studio-cr-step__lede">{t('restore.lede')}</p>
          {restore.blockers.length > 0 || restore.unsavedSteps.length > 0 ? (
            <ul className="studio-cr-readiness__issues">
              {restore.unsavedSteps.map((step) => (
                <li key={`unsaved-${step}`} className="studio-cr-issue studio-cr-issue--blocking">
                  <p className="studio-cr-issue__text">{t('restore.unsaved')}</p>
                  <button
                    type="button"
                    className="studio-cr-issue__go"
                    onClick={() => onNavigate(step)}
                  >
                    {t('goToStep')}
                  </button>
                </li>
              ))}
              {restore.blockers.map((blocker) => (
                <li key={blocker.code} className="studio-cr-issue studio-cr-issue--blocking">
                  <p className="studio-cr-issue__text">
                    {blocker.messageKey
                      ? t(blocker.messageKey as never)
                      : blocker.serverMessage || t('issues.unknown', { code: blocker.code })}
                  </p>
                  <button
                    type="button"
                    className="studio-cr-issue__go"
                    onClick={() => onNavigate(blocker.step)}
                  >
                    {t('goToStep')}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="studio-cr-readiness__note studio-cr-readiness__note--ok">
              {t('restore.ready')}
            </p>
          )}
          <div className="studio-cr-summary__actions">
            {restore.enabled && onRestore ? (
              <button
                type="button"
                className="studio-form__submit"
                disabled={publishing}
                onClick={onRestore}
              >
                {publishing ? t('restore.restoring') : t('restore.cta')}
              </button>
            ) : null}
            {restore.enabled ? (
              <p className="studio-cr-phase-note">{t('restore.ready')}</p>
            ) : (
              <p className="studio-cr-phase-note">{t('restore.blocked')}</p>
            )}
          </div>
        </section>
      ) : null}

      {alreadyLive && contract.approval ? (
        <section className="studio-cr-summary__group">
          <h3 className="studio-cr-block__title">{t('publication.approvalTitle')}</h3>
          <dl className="studio-cr-meta">
            <MetaRow
              label={t('publication.approvalConfirmedAt')}
              value={formatSessionDate(contract.approval.confirmed_at ?? undefined, locale)}
            />
            <MetaRow
              label={t('publication.approvalPublishedAt')}
              value={formatSessionDate(contract.approval.published_at ?? undefined, locale)}
            />
            <MetaRow
              label={t('publication.approvalReviewer')}
              value={t('publication.approvedBy', {
                name:
                  publicationReviewerLabel(contract.approval, t('actors.teamFallback')) ??
                  t('actors.teamFallback'),
              })}
            />
          </dl>
        </section>
      ) : null}

      {showConfirmation ? (
        <label className="studio-cr-summary__confirm">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => onConfirmChange(event.target.checked)}
            disabled={publishing}
          />
          <span>{t('publication.confirmLabel')}</span>
        </label>
      ) : null}

      {publishError ? (
        <div className="studio-cr-conflict" role="alert">
          <p>{publishError}</p>
          <button type="button" className="studio-form__submit" onClick={onRefresh} disabled={publishing}>
            {t('publication.refresh')}
          </button>
        </div>
      ) : null}

      {needsReapproval ? (
        <section className="studio-cr-summary__group" role="status">
          <h3 className="studio-cr-block__title">{t('lifecycle.reapprovalTitle')}</h3>
          <p className="studio-cr-step__lede">{t('lifecycle.reapprovalBody')}</p>
        </section>
      ) : null}

      {canApprove && onApprove && unsaved.length === 0 ? (
        <div className="studio-cr-summary__actions">
          <button
            type="button"
            className={showPublish ? 'studio-form-page__secondary' : 'studio-form__submit'}
            disabled={lifecycleBusy || publishing}
            onClick={onApprove}
          >
            {needsReapproval
              ? t('lifecycle.approveAgain')
              : t('lifecycle.approveWithoutPublishing')}
          </button>
        </div>
      ) : null}

      {showPublish ? (
        <div className="studio-cr-summary__actions">
          <button
            type="button"
            className="studio-form__submit"
            disabled={!gate.enabled}
            onClick={onPublish}
          >
            {publishing ? t('publication.publishing') : publishCta}
          </button>
          {!gate.enabled && !publishing ? (
            <p className="studio-cr-phase-note">
              {!gate.confirmed && showConfirmation
                ? t('publication.needConfirmation')
                : unsaved.length > 0
                  ? t('publication.needSave')
                  : !gate.tokensPresent
                    ? t('publication.missingTokens')
                    : t('publication.cannotPublishYet')}
            </p>
          ) : null}
        </div>
      ) : null}

      {alreadyLive && canTakeOffline && onTakeOffline ? (
        <div className="studio-cr-summary__actions">
          <button
            type="button"
            className="studio-form-page__secondary"
            disabled={lifecycleBusy || publishing}
            onClick={onTakeOffline}
          >
            {t('lifecycle.takeOffline')}
          </button>
        </div>
      ) : null}

      {publishing ? (
        <p className="studio-session-list__status" role="status" aria-live="assertive">
          {t('publication.publishing')}
        </p>
      ) : null}
    </div>
  );
}
