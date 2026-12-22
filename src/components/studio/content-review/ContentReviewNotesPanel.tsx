'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import {
  appendContentReviewNote,
  fetchContentReviewNotes,
  parseContentReviewApiFailure,
  type ContentReviewEditorialNote,
} from '@/lib/api/studioContentReview';
import { formatSessionDate } from '@/lib/studio/formatSessionDate';
import {
  editorialActorLabel,
  isBlankFeedback,
  lifecycleErrorMessageKey,
} from '@/lib/studio/contentReviewLifecycle';

type Props = {
  sessionId: number;
  canAdd: boolean;
  draft: string;
  onDraftChange: (value: string) => void;
  onNotesChanged?: () => void;
};

export default function ContentReviewNotesPanel({
  sessionId,
  canAdd,
  draft,
  onDraftChange,
  onNotesChanged,
}: Props) {
  const t = useTranslations('contentReview');
  const locale = useLocale();
  const { getIdToken } = useAuth();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<ContentReviewEditorialNote[]>([]);

  useEffect(() => {
    setLoaded(false);
    setNotes([]);
    setError(null);
    setOpen(false);
  }, [sessionId]);

  useEffect(() => {
    if (!open || loaded) return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getIdToken();
        const payload = await fetchContentReviewNotes(sessionId, token);
        if (cancelled) return;
        setNotes(payload.notes);
        setLoaded(true);
      } catch (err) {
        if (cancelled) return;
        const failure = parseContentReviewApiFailure(err);
        setError(
          failure.code
            ? t(lifecycleErrorMessageKey(failure.code) as never)
            : failure.detail,
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getIdToken, loaded, open, sessionId, t]);

  async function saveNote() {
    if (!canAdd || saving || isBlankFeedback(draft)) return;
    setSaving(true);
    setError(null);
    try {
      const token = await getIdToken();
      const created = await appendContentReviewNote(sessionId, { body: draft.trim() }, token);
      setNotes((current) =>
        current.some((note) => note.id === created.id) ? current : [...current, created],
      );
      setLoaded(true);
      onDraftChange('');
      onNotesChanged?.();
    } catch (err) {
      const failure = parseContentReviewApiFailure(err);
      setError(
        failure.code
          ? t(lifecycleErrorMessageKey(failure.code) as never)
          : failure.detail,
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="studio-cr-panel" aria-labelledby="cr-notes-heading">
      <button
        type="button"
        className="studio-cr-panel__toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span id="cr-notes-heading">{t('notes.title')}</span>
        <span aria-hidden>{open ? '−' : '+'}</span>
      </button>
      {open ? (
        <div className="studio-cr-panel__body">
          <p className="studio-cr-phase-note">{t('notes.supporting')}</p>
          {loading ? <p role="status">{t('notes.loading')}</p> : null}
          {error ? (
            <p className="studio-form__error" role="alert">
              {error}
            </p>
          ) : null}
          {loaded && notes.length === 0 ? (
            <p className="studio-cr-empty-inline">{t('notes.empty')}</p>
          ) : null}
          <ol className="studio-cr-timeline">
            {notes.map((note) => {
              const when = formatSessionDate(note.created_at ?? undefined, locale);
              const author = editorialActorLabel(note.author_display_name, t('actors.teamFallback'));
              return (
                <li key={note.id} className="studio-cr-timeline__item">
                  <p className="studio-cr-timeline__title">{t('notes.teamNote')}</p>
                  <p className="studio-cr-timeline__body">{note.body}</p>
                  <p className="studio-cr-timeline__meta">
                    {[
                      author,
                      when,
                      note.review_round
                        ? t('lifecycle.round', { round: note.review_round })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </li>
              );
            })}
          </ol>
          {canAdd ? (
            <div className="studio-cr-notes__composer">
              <label className="studio-form__field">
                <span>{t('notes.addLabel')}</span>
                <textarea
                  rows={3}
                  value={draft}
                  onChange={(event) => onDraftChange(event.target.value)}
                  placeholder={t('notes.placeholder')}
                  disabled={saving}
                />
              </label>
              <button
                type="button"
                className="studio-form__submit"
                disabled={saving || isBlankFeedback(draft)}
                onClick={() => void saveNote()}
              >
                {saving ? t('notes.saving') : t('notes.addAction')}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
