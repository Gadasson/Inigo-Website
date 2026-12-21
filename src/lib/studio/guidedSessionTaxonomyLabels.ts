import en from '../../../messages/studio.en.json';
import he from '../../../messages/studio.he.json';

export type StudioTaxonomyLocale = 'en' | 'he';

const TAXONOMY_MESSAGES: Record<StudioTaxonomyLocale, Record<string, string>> = {
  en: en.taxonomy,
  he: he.taxonomy,
};

/** Approved Studio primary-category labels. Codes stay internal. */
export const PRIMARY_CATEGORY_LABELS: Record<
  string,
  Record<StudioTaxonomyLocale, string>
> = {
  meditation: { en: 'Meditation', he: 'מדיטציה' },
  yoga: { en: 'Yoga', he: 'יוגה' },
  'mindful-movement': { en: 'Mindful Movement', he: 'תנועה מודעת' },
  strength: { en: 'Strength', he: 'כוח' },
  breathing: { en: 'Breathing', he: 'נשימה' },
  pilates: { en: 'Pilates', he: 'פילאטיס' },
  'somatic-body-awareness': { en: 'Body Awareness', he: 'מודעות לגוף' },
  'recovery-rest': { en: 'Recovery & Rest', he: 'מנוחה והתאוששות' },
  'sound-healing': { en: 'Sound & Music', he: 'צלילים ומוזיקה' },
};

/** Approved public library topic labels. Options still come from the backend. */
export const LIBRARY_TOPIC_LABELS: Record<
  string,
  Record<StudioTaxonomyLocale, string>
> = {
  morning: { en: 'Morning', he: 'לבוקר' },
  relaxation: { en: 'Relaxation', he: 'להירגע' },
  'before-sleep': { en: 'Before Sleep', he: 'לפני השינה' },
  gratitude: { en: 'Gratitude', he: 'הכרת תודה' },
  'love-acceptance': { en: 'Love & Acceptance', he: 'אהבה וקבלה' },
  'movement-poses': { en: 'Movement & Poses', he: 'תנועה ותנוחות' },
  mantras: { en: 'Mantras', he: 'מנטרות' },
};

export function studioTaxonomyLocale(locale: string): StudioTaxonomyLocale {
  return locale === 'he' ? 'he' : 'en';
}

export function taxonomyTranslation(
  translationKey: string | undefined,
  locale: string,
): string | null {
  const key = translationKey?.trim();
  if (!key) return null;
  const translated = TAXONOMY_MESSAGES[studioTaxonomyLocale(locale)][key];
  return translated?.trim() ? translated : null;
}

function localizedFallback(fallbackLabel: string, code: string): string {
  const fallback = fallbackLabel.trim();
  if (fallback && fallback !== code) return fallback;
  return fallback || code;
}

export function localizePrimaryCategoryLabel(
  code: string,
  fallbackLabel: string,
  locale: string,
  translationKey?: string,
): string {
  const translated = taxonomyTranslation(translationKey, locale);
  if (translated) return translated;
  const mapped = PRIMARY_CATEGORY_LABELS[code]?.[studioTaxonomyLocale(locale)];
  if (mapped) return mapped;
  return localizedFallback(fallbackLabel, code);
}

export function localizeLibraryTopicLabel(
  code: string,
  fallbackLabel: string,
  locale: string,
  translationKey?: string,
): string {
  const translated = taxonomyTranslation(translationKey, locale);
  if (translated) return translated;
  const mapped = LIBRARY_TOPIC_LABELS[code]?.[studioTaxonomyLocale(locale)];
  if (mapped) return mapped;
  return localizedFallback(fallbackLabel, code);
}
