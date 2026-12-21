'use client';

import { useTranslations } from 'next-intl';
import type { ContentReviewReadinessReport } from '@/lib/api/studioContentReview';
import {
  buildContentReviewSectionViews,
  contentReviewReadinessSummary,
  type ContentReviewIssueView,
} from '@/lib/studio/contentReviewReadiness';
import { overallReadinessLabelKey } from '@/lib/studio/contentReviewEditor';
import type { ContentReviewStepId } from '@/lib/studio/contentReviewSteps';

type Props = {
  readiness: ContentReviewReadinessReport;
  onNavigate: (step: ContentReviewStepId) => void;
  compact?: boolean;
};

function issueMessage(
  issue: ContentReviewIssueView,
  t: (key: string, values?: Record<string, string | number>) => string,
): string {
  if (issue.messageKey) {
    try {
      return t(issue.messageKey);
    } catch {
      // fall through to server message
    }
  }
  if (issue.serverMessage) return issue.serverMessage;
  return t('issues.unknown', { code: issue.code });
}

function severityClass(severity: string): string {
  if (severity === 'blocking') return 'studio-cr-issue studio-cr-issue--blocking';
  if (severity === 'warning') return 'studio-cr-issue studio-cr-issue--warning';
  if (severity === 'recommendation') return 'studio-cr-issue studio-cr-issue--recommendation';
  return 'studio-cr-issue studio-cr-issue--info';
}

function translateOrFallback(
  t: (key: string, values?: Record<string, string | number>) => string,
  key: string,
  fallback: string,
  values?: Record<string, string | number>,
): string {
  try {
    return t(key, values);
  } catch {
    return fallback;
  }
}

export default function ContentReviewReadinessPanel({
  readiness,
  onNavigate,
  compact = false,
}: Props) {
  const t = useTranslations('contentReview');
  const translate = ((key: string, values?: Record<string, string | number>) =>
    t(key as never, values as never)) as (
    key: string,
    values?: Record<string, string | number>,
  ) => string;
  const summary = contentReviewReadinessSummary(readiness);
  const sections = buildContentReviewSectionViews(readiness);

  return (
    <section className="studio-cr-readiness" aria-label={t('readinessAria')}>
      <header className="studio-cr-readiness__header">
        <h2 className="studio-cr-readiness__title">{t('readinessTitle')}</h2>
        <span
          className={`studio-cr-chip ${
            summary.overallState === 'ready'
              ? 'studio-cr-chip--ready'
              : summary.overallState === 'blocked'
                ? 'studio-cr-chip--blocked'
                : summary.overallState === 'warning'
                  ? 'studio-cr-chip--warning'
                  : ''
          }`}
        >
          {t(overallReadinessLabelKey(summary.overallState) as never)}
        </span>
      </header>

      <div className="studio-cr-readiness__notes">
        <p className="studio-cr-readiness__note">{t('readinessTechnicalNote')}</p>
        <p className="studio-cr-readiness__note">{t('readinessHumanNote')}</p>
        <p className="studio-cr-readiness__note">{t('readinessLifecycleNote')}</p>
        {summary.lifecycleEligible === false ? (
          <p className="studio-cr-readiness__note">{t('readinessNotLifecycleEligible')}</p>
        ) : null}
        {summary.eligibleForInitialPublication === true ? (
          <p className="studio-cr-readiness__note studio-cr-readiness__note--ok">
            {t('readinessEligible')}
          </p>
        ) : null}
        {summary.editorialReady === true || summary.readyToPublish ? (
          <p className="studio-cr-readiness__note studio-cr-readiness__note--ok">
            {t('readinessTechnicallyClear')}
          </p>
        ) : (
          <p className="studio-cr-readiness__note">
            {t('readinessBlockingCount', { count: summary.blockingCount })}
          </p>
        )}
      </div>

      <ul className="studio-cr-readiness__sections">
        {sections.map((section) => (
          <li key={section.key} className="studio-cr-readiness__section">
            <div className="studio-cr-readiness__section-head">
              <h3 className="studio-cr-readiness__section-title">
                {translateOrFallback(
                  translate,
                  `sections.${section.key}`,
                  humanizeSection(section.key),
                )}
              </h3>
              <span className="studio-cr-chip">
                {translateOrFallback(
                  translate,
                  `sectionState.${section.state}`,
                  humanizeSection(section.state),
                )}
              </span>
            </div>
            {section.issues.length === 0 ? (
              compact ? null : (
                <p className="studio-cr-readiness__empty">{t('noIssuesInSection')}</p>
              )
            ) : (
              <ul className="studio-cr-readiness__issues">
                {section.issues.map((issue) => (
                  <li key={`${section.key}-${issue.code}`} className={severityClass(issue.severity)}>
                    <p className="studio-cr-issue__text">{issueMessage(issue, translate)}</p>
                    <p className="studio-cr-issue__severity">
                      {translateOrFallback(
                        translate,
                        `severity.${issue.severity}`,
                        humanizeSection(String(issue.severity)),
                      )}
                    </p>
                    <button
                      type="button"
                      className="studio-cr-issue__go"
                      onClick={() => onNavigate(issue.step)}
                    >
                      {t('goToStep')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function humanizeSection(value: string): string {
  return value.replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}
