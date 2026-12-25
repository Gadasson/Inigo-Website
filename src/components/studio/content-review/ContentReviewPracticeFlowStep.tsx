'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import StudioConfirmDialog from '@/components/studio/StudioConfirmDialog';
import { parseContentReviewApiFailure, type ContentReviewStatus } from '@/lib/api/studioContentReview';
import {
  fetchNextSessionCandidates,
  fetchPracticeFlow,
  patchPracticeFlow,
  type NextSessionCandidate,
  type PracticeFlowResponse,
} from '@/lib/api/studioContentReviewEditorial';
import {
  ENERGY_OPTIONS,
  FLOW_ROLE_OPTIONS,
  INTENSITY_OPTIONS,
  buildPracticeFlowPatch,
  buildPracticeFlowReconfirmationPatch,
  canPersistPracticeFlowDecision,
  practiceFlowScoringChanged,
  formFromPracticeFlowSnapshot,
  missingSuitableScoringFields,
  practiceFlowFormsEqual,
  reorderSessionIds,
  toggleOrderedId,
  type PracticeFlowEditorForm,
} from '@/lib/studio/contentReviewPracticeFlowEditor';
import {
  reviewerCanEditPracticeFlow,
  type ContentReviewEditorialSummary,
} from '@/lib/studio/contentReviewLifecycle';
import { localizePrimaryCategoryLabel } from '@/lib/studio/guidedSessionTaxonomyLabels';

type Props = {
  sessionId: number | string;
  reviewStatus: ContentReviewStatus;
  editorialStatus?: string | null;
  editorial?: ContentReviewEditorialSummary | null;
  flowReconfirmationRequired?: boolean;
  concurrencyToken: string;
  onConcurrencyToken: (token: string) => void;
  onSaved: (payload: PracticeFlowResponse) => void;
  registerDirty?: (dirty: boolean) => void;
  registerBusy?: (busy: boolean) => void;
  registerConflict?: (conflict: boolean) => void;
};

export default function ContentReviewPracticeFlowStep({
  sessionId,
  reviewStatus,
  editorialStatus,
  editorial = null,
  flowReconfirmationRequired = false,
  concurrencyToken,
  onConcurrencyToken,
  onSaved,
  registerDirty,
  registerBusy,
  registerConflict,
}: Props) {
  const t = useTranslations('contentReview');
  const locale = useLocale() === 'he' ? 'he' : 'en';
  const { getIdToken } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [server, setServer] = useState<PracticeFlowResponse | null>(null);
  const [form, setForm] = useState<PracticeFlowEditorForm | null>(null);
  const [baseline, setBaseline] = useState<PracticeFlowEditorForm | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [candidateQ, setCandidateQ] = useState('');
  const [candidates, setCandidates] = useState<NextSessionCandidate[]>([]);
  const [searching, setSearching] = useState(false);

  const canEdit = reviewerCanEditPracticeFlow({
    permissions: server?.permissions,
    editorial: server?.editorial ?? editorial,
    reviewStatus,
    editorialStatus,
  });
  const dirty = Boolean(form && baseline && !practiceFlowFormsEqual(form, baseline));
  const missing = form ? missingSuitableScoringFields(form) : [];
  const suitable = form?.decision === 'suitable';
  const notSuitable = form?.decision === 'not_suitable';

  useEffect(() => {
    registerDirty?.(dirty);
  }, [dirty, registerDirty]);

  useEffect(() => {
    registerBusy?.(saving || loading);
  }, [saving, loading, registerBusy]);

  useEffect(() => {
    registerConflict?.(conflict);
  }, [conflict, registerConflict]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getIdToken();
        const payload = await fetchPracticeFlow(sessionId, token);
        if (cancelled) return;
        const next = formFromPracticeFlowSnapshot(payload.values, payload.decision);
        setServer(payload);
        setForm(next);
        setBaseline(next);
        onConcurrencyToken(payload.concurrency.expected_updated_at || concurrencyToken);
      } catch (err) {
        if (!cancelled) setError(parseContentReviewApiFailure(err).detail);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, getIdToken]);

  const categoryChoices = useMemo(() => {
    return (
      server?.choices.primary_categories ??
      server?.choices.category ??
      []
    );
  }, [server]);

  const resolvedSessions = server?.resolved_recommended_next_sessions ?? [];

  function update<K extends keyof PracticeFlowEditorForm>(
    key: K,
    value: PracticeFlowEditorForm[K],
  ) {
    setForm((current) => (current ? { ...current, [key]: value } : current));
  }

  async function reloadFromServer() {
    setSaving(true);
    setError(null);
    setConflict(false);
    try {
      const token = await getIdToken();
      const payload = await fetchPracticeFlow(sessionId, token);
      const next = formFromPracticeFlowSnapshot(payload.values, payload.decision);
      setServer(payload);
      setForm(next);
      setBaseline(next);
      onConcurrencyToken(payload.concurrency.expected_updated_at);
      onSaved(payload);
    } catch (err) {
      setError(parseContentReviewApiFailure(err).detail);
    } finally {
      setSaving(false);
    }
  }

  async function save() {
    if (!form || !baseline || !canEdit) return;
    if (!canPersistPracticeFlowDecision(form)) {
      setError(
        form.decision === 'suitable'
          ? t('practiceFlow.incompleteSuitable')
          : t('practiceFlow.chooseDecision'),
      );
      return;
    }
    const scoringChanged = practiceFlowScoringChanged(baseline, form);
    if (flowReconfirmationRequired && !scoringChanged) {
      setError(t('lifecycle.flowReconfirmBeforeRecommendations'));
      return;
    }
    // Ordinary saves never send flow_reconfirmed, including scoring-only edits.
    const patch = buildPracticeFlowPatch(baseline, form, concurrencyToken);
    if (!patch) {
      setError(t('practiceFlow.nothingToSave'));
      return;
    }
    setSaving(true);
    setError(null);
    setConflict(false);
    try {
      const token = await getIdToken();
      const payload = await patchPracticeFlow(sessionId, patch, token);
      const next = formFromPracticeFlowSnapshot(payload.values, payload.decision);
      setServer(payload);
      setForm(next);
      setBaseline(next);
      onConcurrencyToken(payload.concurrency.expected_updated_at);
      onSaved(payload);
    } catch (err) {
      const failure = parseContentReviewApiFailure(err);
      if (failure.status === 409) setConflict(true);
      setError(failure.detail);
    } finally {
      setSaving(false);
    }
  }

  async function reconfirmExistingFlow() {
    if (!form || !canEdit) return;
    const patch = buildPracticeFlowReconfirmationPatch(form, concurrencyToken);
    if (!patch) {
      setError(t('practiceFlow.chooseDecision'));
      return;
    }
    setSaving(true);
    setError(null);
    setConflict(false);
    try {
      const token = await getIdToken();
      const payload = await patchPracticeFlow(sessionId, patch, token);
      const next = formFromPracticeFlowSnapshot(payload.values, payload.decision);
      setServer(payload);
      setForm(next);
      setBaseline(next);
      onConcurrencyToken(payload.concurrency.expected_updated_at);
      onSaved(payload);
    } catch (err) {
      const failure = parseContentReviewApiFailure(err);
      if (failure.status === 409) setConflict(true);
      setError(failure.detail);
    } finally {
      setSaving(false);
    }
  }

  async function searchCandidates() {
    setSearching(true);
    try {
      const token = await getIdToken();
      const payload = await fetchNextSessionCandidates(
        sessionId,
        { q: candidateQ.trim() || undefined, limit: 20 },
        token,
      );
      setCandidates(payload.results);
    } catch (err) {
      setError(parseContentReviewApiFailure(err).detail);
    } finally {
      setSearching(false);
    }
  }

  if (loading || !form) {
    return (
      <div className="studio-cr-step">
        <p role="status">{t('practiceFlow.loading')}</p>
      </div>
    );
  }

  return (
    <div className="studio-cr-step">
      <h2 className="studio-cr-step__title">{t('steps.practice')}</h2>
      <p className="studio-cr-step__lede">{t('practiceFlow.lede')}</p>

      {!canEdit ? (
        <p className="studio-form__error" role="alert">
          {reviewStatus === 'live' || reviewStatus === 'offline'
            ? t('practiceFlow.liveReadOnly')
            : t('practiceFlow.lifecycleBlocked')}
        </p>
      ) : null}
      {flowReconfirmationRequired ? (
        <div className="studio-cr-conflict" role="status">
          <p>{t('lifecycle.flowReconfirmRequired')}</p>
          {canEdit ? (
            <button
              type="button"
              className="studio-form__submit"
              disabled={saving || !canPersistPracticeFlowDecision(form)}
              onClick={() => void reconfirmExistingFlow()}
            >
              {t('lifecycle.flowReconfirmAction')}
            </button>
          ) : null}
        </div>
      ) : null}
      {!canEdit ? (
        <p className="studio-cr-phase-note">{t('practiceFlow.readOnlyPerm')}</p>
      ) : null}

      {error ? (
        <p className="studio-form__error" role="alert">
          {error}
        </p>
      ) : null}
      {conflict ? (
        <div className="studio-cr-conflict" role="alert">
          <p>{t('practiceFlow.conflictBody')}</p>
          <button type="button" className="studio-form__submit" disabled={saving} onClick={() => void reloadFromServer()}>
            {t('practiceFlow.reloadServer')}
          </button>
        </div>
      ) : null}

      <section className="studio-cr-block" aria-labelledby="cr-flow-q1" data-cr-field="flow_curation_state">
        <h3 id="cr-flow-q1" className="studio-cr-block__title">
          {t('practiceFlow.q1')}
        </h3>
        {!form.decision ? (
          <p className="studio-cr-phase-note" role="status">
            {t('practiceFlow.incompleteState')}
          </p>
        ) : null}
        <div className="studio-cr-choice-grid" role="radiogroup" aria-labelledby="cr-flow-q1">
          <button
            type="button"
            className={`studio-cr-choice-card${form.decision === 'suitable' ? ' studio-cr-choice-card--selected' : ''}`}
            aria-pressed={form.decision === 'suitable'}
            disabled={!canEdit || saving}
            onClick={() => update('decision', 'suitable')}
          >
            <strong>{t('practiceFlow.suitableTitle')}</strong>
            <span>{t('practiceFlow.suitableBody')}</span>
          </button>
          <button
            type="button"
            className={`studio-cr-choice-card${form.decision === 'not_suitable' ? ' studio-cr-choice-card--selected' : ''}`}
            aria-pressed={form.decision === 'not_suitable'}
            disabled={!canEdit || saving}
            onClick={() => update('decision', 'not_suitable')}
          >
            <strong>{t('practiceFlow.notSuitableTitle')}</strong>
            <span>{t('practiceFlow.notSuitableBody')}</span>
          </button>
        </div>
        {notSuitable ? (
          <p className="studio-cr-phase-note">{t('practiceFlow.notSuitableNote')}</p>
        ) : null}
      </section>

      {suitable ? (
        <>
          <section className="studio-cr-block" aria-labelledby="cr-flow-q2">
            <h3 id="cr-flow-q2" className="studio-cr-block__title">
              {t('practiceFlow.q2')}
            </h3>
            <div className="studio-cr-choice-grid" role="radiogroup" aria-labelledby="cr-flow-q2">
              {ENERGY_OPTIONS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`studio-cr-choice-card${form.energy_direction === value ? ' studio-cr-choice-card--selected' : ''}`}
                  aria-pressed={form.energy_direction === value}
                  disabled={!canEdit || saving}
                  onClick={() => update('energy_direction', value)}
                >
                  <strong>{t(`practiceFlow.energy.${value}.title`)}</strong>
                  <span>{t(`practiceFlow.energy.${value}.body`)}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="studio-cr-block" aria-labelledby="cr-flow-q3">
            <h3 id="cr-flow-q3" className="studio-cr-block__title">
              {t('practiceFlow.q3')}
            </h3>
            <div className="studio-cr-choice-grid" role="radiogroup" aria-labelledby="cr-flow-q3">
              {INTENSITY_OPTIONS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`studio-cr-choice-card${form.intensity === value ? ' studio-cr-choice-card--selected' : ''}`}
                  aria-pressed={form.intensity === value}
                  disabled={!canEdit || saving}
                  onClick={() => update('intensity', value)}
                >
                  <strong>{t(`practiceFlow.intensity.${value}.title`)}</strong>
                  <span>{t(`practiceFlow.intensity.${value}.body`)}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="studio-cr-block" aria-labelledby="cr-flow-q4">
            <h3 id="cr-flow-q4" className="studio-cr-block__title">
              {t('practiceFlow.q4')}
            </h3>
            <p className="studio-cr-step__lede">{t('practiceFlow.q4Lede')}</p>
            <div className="studio-cr-choice-grid" role="group" aria-labelledby="cr-flow-q4">
              {FLOW_ROLE_OPTIONS.map((value) => {
                const selected = form.flow_roles.includes(value);
                return (
                  <button
                    key={value}
                    type="button"
                    className={`studio-cr-choice-card${selected ? ' studio-cr-choice-card--selected' : ''}`}
                    aria-pressed={selected}
                    disabled={!canEdit || saving}
                    onClick={() =>
                      update(
                        'flow_roles',
                        selected
                          ? form.flow_roles.filter((item) => item !== value)
                          : [...form.flow_roles, value],
                      )
                    }
                  >
                    <strong>{t(`practiceFlow.roles.${value}.title`)}</strong>
                    <span>{t(`practiceFlow.roles.${value}.body`)}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {missing.length > 0 ? (
            <p className="studio-form__error" role="status">
              {t('practiceFlow.missingScoring', { count: missing.length })}
            </p>
          ) : null}

          <section className="studio-cr-block">
            <button
              type="button"
              className="studio-confirm-dialog__btn--secondary"
              onClick={() => setShowAdvanced((value) => !value)}
            >
              {showAdvanced ? t('practiceFlow.hideAdvanced') : t('practiceFlow.showAdvanced')}
            </button>
            {showAdvanced ? (
              <div className="studio-cr-advanced">
                <h3 className="studio-cr-block__title">{t('practiceFlow.advancedTitle')}</h3>
                <p className="studio-cr-step__lede">{t('practiceFlow.advancedLede')}</p>

                <fieldset className="studio-form__field">
                  <legend>{t('practiceFlow.recommendedCategories')}</legend>
                  <p className="studio-cr-phase-note">{t('practiceFlow.recommendedCategoriesHelp')}</p>
                  <div className="studio-cr-chip-list">
                    {categoryChoices.map((choice) => {
                      const selected = form.recommended_next_categories.includes(choice.value);
                      return (
                        <button
                          key={`rec-${choice.value}`}
                          type="button"
                          className={`studio-cr-chip${selected ? ' studio-cr-chip--active' : ''}`}
                          disabled={!canEdit || saving}
                          onClick={() =>
                            update(
                              'recommended_next_categories',
                              toggleOrderedId(form.recommended_next_categories, choice.value),
                            )
                          }
                        >
                          {localizePrimaryCategoryLabel(
                            choice.value,
                            (locale === 'he' ? choice.label_he : choice.label_en) ||
                              choice.value,
                            locale,
                            choice.translation_key ?? undefined,
                          )}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <fieldset className="studio-form__field">
                  <legend>{t('practiceFlow.avoidCategories')}</legend>
                  <p className="studio-cr-phase-note">{t('practiceFlow.avoidCategoriesHelp')}</p>
                  <div className="studio-cr-chip-list">
                    {categoryChoices.map((choice) => {
                      const selected = form.avoid_after_categories.includes(choice.value);
                      return (
                        <button
                          key={`avoid-${choice.value}`}
                          type="button"
                          className={`studio-cr-chip${selected ? ' studio-cr-chip--active' : ''}`}
                          disabled={!canEdit || saving}
                          onClick={() =>
                            update(
                              'avoid_after_categories',
                              toggleOrderedId(form.avoid_after_categories, choice.value),
                            )
                          }
                        >
                          {localizePrimaryCategoryLabel(
                            choice.value,
                            (locale === 'he' ? choice.label_he : choice.label_en) ||
                              choice.value,
                            locale,
                            choice.translation_key ?? undefined,
                          )}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="studio-form__field">
                  <span>{t('practiceFlow.recommendedSessions')}</span>
                  <p className="studio-cr-phase-note">{t('practiceFlow.recommendedSessionsHelp')}</p>
                  <div className="studio-cr-search-row">
                    <input
                      type="search"
                      value={candidateQ}
                      disabled={!canEdit || saving}
                      onChange={(event) => setCandidateQ(event.target.value)}
                      placeholder={t('practiceFlow.searchSessions')}
                    />
                    <button
                      type="button"
                      className="studio-confirm-dialog__btn--secondary"
                      disabled={!canEdit || searching}
                      onClick={() => void searchCandidates()}
                    >
                      {searching ? t('practiceFlow.searching') : t('practiceFlow.search')}
                    </button>
                  </div>
                  {candidates.length > 0 ? (
                    <ul className="studio-cr-assignment-list">
                      {candidates.map((candidate) => {
                        const selected = form.recommended_next_session_ids.includes(
                          candidate.session_id,
                        );
                        return (
                          <li key={candidate.session_id} className="studio-cr-assignment">
                            <div className="studio-cr-assignment__head">
                              <p className="studio-cr-assignment__name">
                                {candidate.title || candidate.session_id}
                              </p>
                              <button
                                type="button"
                                className="studio-confirm-dialog__btn--secondary"
                                disabled={!canEdit || saving}
                                onClick={() =>
                                  update(
                                    'recommended_next_session_ids',
                                    toggleOrderedId(
                                      form.recommended_next_session_ids,
                                      candidate.session_id,
                                    ),
                                  )
                                }
                              >
                                {selected
                                  ? t('practiceFlow.removeSession')
                                  : t('practiceFlow.addSession')}
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}

                  {form.recommended_next_session_ids.length > 0 ? (
                    <ol className="studio-cr-assignment-list">
                      {form.recommended_next_session_ids.map((id, index) => {
                        const resolved = resolvedSessions.find((item) => item.session_id === id);
                        const candidate = candidates.find((item) => item.session_id === id);
                        const title =
                          resolved?.title || candidate?.title || id;
                        return (
                          <li key={id} className="studio-cr-assignment">
                            <div className="studio-cr-assignment__head">
                              <p className="studio-cr-assignment__name">{title}</p>
                              <div className="studio-cr-assignment__actions">
                                <button
                                  type="button"
                                  className="studio-confirm-dialog__btn--secondary"
                                  disabled={!canEdit || index === 0}
                                  onClick={() =>
                                    update(
                                      'recommended_next_session_ids',
                                      reorderSessionIds(
                                        form.recommended_next_session_ids,
                                        index,
                                        index - 1,
                                      ),
                                    )
                                  }
                                >
                                  {t('safety.moveUp')}
                                </button>
                                <button
                                  type="button"
                                  className="studio-confirm-dialog__btn--secondary"
                                  disabled={
                                    !canEdit ||
                                    index === form.recommended_next_session_ids.length - 1
                                  }
                                  onClick={() =>
                                    update(
                                      'recommended_next_session_ids',
                                      reorderSessionIds(
                                        form.recommended_next_session_ids,
                                        index,
                                        index + 1,
                                      ),
                                    )
                                  }
                                >
                                  {t('safety.moveDown')}
                                </button>
                                <button
                                  type="button"
                                  className="studio-confirm-dialog__btn--secondary"
                                  disabled={!canEdit}
                                  onClick={() =>
                                    update(
                                      'recommended_next_session_ids',
                                      form.recommended_next_session_ids.filter(
                                        (item) => item !== id,
                                      ),
                                    )
                                  }
                                >
                                  {t('practiceFlow.removeSession')}
                                </button>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>
        </>
      ) : null}

      <div className="studio-cr-dialog__actions">
        {canEdit ? (
          <button
            type="button"
            className="studio-form__submit"
            disabled={!dirty || saving || (suitable && missing.length > 0) || !form.decision}
            onClick={() => void save()}
          >
            {saving ? t('practiceFlow.saving') : t('practiceFlow.save')}
          </button>
        ) : null}
        {dirty ? (
          <button
            type="button"
            className="studio-confirm-dialog__btn--secondary"
            onClick={() => setDiscardOpen(true)}
          >
            {t('practiceFlow.discard')}
          </button>
        ) : null}
        <p className="studio-cr-phase-note" role="status">
          {dirty
            ? suitable && missing.length > 0
              ? t('practiceFlow.localUnsavedIncomplete')
              : t('practiceFlow.unsaved')
            : t('practiceFlow.saved')}
        </p>
      </div>

      <StudioConfirmDialog
        open={discardOpen}
        title={t('practiceFlow.discardTitle')}
        message={t('practiceFlow.discardBody')}
        cancelLabel={t('practiceFlow.keepEditing')}
        confirmLabel={t('practiceFlow.discardConfirm')}
        onCancel={() => setDiscardOpen(false)}
        onConfirm={() => {
          if (baseline) setForm(baseline);
          setDiscardOpen(false);
        }}
      />
    </div>
  );
}
