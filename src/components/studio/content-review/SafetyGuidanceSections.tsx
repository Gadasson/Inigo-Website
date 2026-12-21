'use client';

import type { SafetyVersionDetail } from '@/lib/api/studioContentReviewSafety';
import {
  SAFETY_GUIDANCE_SECTIONS,
  safetyGuidanceEmptyLabel,
  safetyGuidanceHeading,
  safetyGuidanceText,
} from '@/lib/studio/safetyProfileEditor';

type Props = {
  content: SafetyVersionDetail;
  lang: 'he' | 'en';
  headingIdPrefix?: string;
};

export default function SafetyGuidanceSections({
  content,
  lang,
  headingIdPrefix = 'safety-guidance',
}: Props) {
  return (
    <div className="studio-sp-guidance" dir={lang === 'he' ? 'rtl' : 'ltr'} lang={lang}>
      {SAFETY_GUIDANCE_SECTIONS.map((section) => {
        const body = safetyGuidanceText(content, section.key, lang);
        const headingId = `${headingIdPrefix}-${section.key}`;
        const urgent = section.key === 'urgent_help';
        return (
          <section
            key={section.key}
            className={`studio-sp-guidance__section${urgent ? ' studio-sp-guidance__section--urgent' : ''}`}
            aria-labelledby={headingId}
          >
            <h3 id={headingId} className="studio-sp-guidance__heading">
              {safetyGuidanceHeading(section.key, lang)}
            </h3>
            <p className="studio-sp-guidance__body">
              {body.trim() ? body : safetyGuidanceEmptyLabel(lang)}
            </p>
          </section>
        );
      })}
    </div>
  );
}
