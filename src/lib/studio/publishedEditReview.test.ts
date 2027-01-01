import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import en from '../../../messages/studio.en.json';
import he from '../../../messages/studio.he.json';
import { createDeferredMediaSelection, releaseDeferredMediaSelection } from '@/lib/studio/deferredMediaSelection';
import { liveEditReviewEntries, publishedEditKind } from '@/lib/studio/liveEditReview';
import { createDefaultGuidedSessionForm } from '@/lib/studio/guidedSessionEditorForm';
import { studioSessionPhase } from '@/lib/studio/guidedSessionPhase';
import { studioEditorCapabilities } from '@/lib/studio/guidedSessionCapabilities';
import { hasReplacementProposalContent } from '@/lib/studio/mediaReplacement';

describe('deferred published replacement selection', () => {
  it('creates and releases a local preview without invoking a network operation', () => {
    const file = new File(['local media'], 'practice.mp3', { type: 'audio/mpeg' });
    const calls: string[] = [];
    const selection = createDeferredMediaSelection(file, () => {
      calls.push('object-url');
      return 'blob:preview';
    });
    assert.equal(selection.file, file);
    assert.equal(selection.previewUrl, 'blob:preview');
    assert.deepEqual(calls, ['object-url']);
    releaseDeferredMediaSelection(selection, (url) => calls.push(`revoke:${url}`));
    assert.deepEqual(calls, ['object-url', 'revoke:blob:preview']);
  });

  it('keeps live upload invocation behind an explicit submit handler', () => {
    const source = readFileSync('src/components/studio/guided-session/LiveMediaReplacement.tsx', 'utf8');
    const selectStart = source.indexOf('const onFile = (file: File | undefined)');
    const submitStart = source.indexOf('const submitPrimaryReplacement = async');
    assert.ok(selectStart >= 0 && submitStart > selectStart);
    assert.equal(source.slice(selectStart, submitStart).includes('uploadLiveMediaReplacement('), false);
    assert.match(source, /onClick=\{onRequestReview\}/);
    assert.doesNotMatch(source, /window\.confirm/);
    const slotSource = readFileSync('src/components/studio/guided-session/GuidedSessionMediaSlot.tsx', 'utf8');
    const slotSelectionStart = slotSource.indexOf('const onFileChange = async');
    const deferredBranch = slotSource.indexOf('if (preserveCurrentCover) {', slotSelectionStart);
    const fallbackUpload = slotSource.indexOf('await uploadFile(file)', deferredBranch);
    const liveStageBranch = slotSource.slice(deferredBranch, fallbackUpload);
    assert.ok(slotSelectionStart >= 0 && deferredBranch > slotSelectionStart);
    assert.equal(liveStageBranch.includes('uploadFile(file)'), false);
  });

  it('matches direct gate compatibility copy to approval behavior', () => {
    assert.match(en.replacement.awaitingReviewBody, /approved version/);
    assert.match(en.replacement.legacySubmittedBody, /does not provide editorial approval/);
    assert.match(he.replacement.legacySubmittedBody, /אינו כולל אישור עריכה/);
  });

  it('keeps published actions in the shared header, gates mutations, and cancels local media selection', () => {
    const editor = readFileSync('src/components/studio/GuidedSessionEditor.tsx', 'utf8');
    const media = readFileSync('src/components/studio/guided-session/GuidedSessionMediaSection.tsx', 'utf8');
    const replacement = readFileSync('src/components/studio/guided-session/LiveMediaReplacement.tsx', 'utf8');
    const slot = readFileSync('src/components/studio/guided-session/GuidedSessionMediaSlot.tsx', 'utf8');
    const css = readFileSync('src/app/studio/studio.css', 'utf8');
    assert.match(editor, /identity=\{[\s\S]*editPractice[\s\S]*reviewChanges[\s\S]*cancelChanges/);
    assert.match(editor, /<StudioConfirmDialog[\s\S]*publishedReviewTitle[\s\S]*confirmPublishedChanges/);
    assert.match(media, /disabled=\{liveCover \? !allowOffsetEdit/);
    assert.match(replacement, /allowOffsetEdit && !selectedCover/);
    assert.match(replacement, /setSelectedPrimary\(null\)/);
    assert.match(slot, /setDeferredCoverFile\(null\)[\s\S]*revokeLocalObjectUrl\(\)/);
    assert.match(css, /\.studio-root section\.creator-workspace__replacement-current,\s*\.studio-root section\.creator-workspace__replacement-proposal\s*\{\s*padding:\s*0\.875rem/);
  });
});

describe('published edit review', () => {
  it('renders proposed-media cards only for selection or active replacement state', () => {
    const idle = { selected: false, activity: 'idle' as const, uploading: false, recovering: false, feedback: null };
    assert.equal(hasReplacementProposalContent(idle), false);
    assert.equal(hasReplacementProposalContent({ ...idle, selected: true }), true);
    assert.equal(hasReplacementProposalContent({ ...idle, activity: 'awaiting_upload' }), true);
    assert.equal(hasReplacementProposalContent({ ...idle, activity: 'awaiting_review' }), true);
    assert.equal(hasReplacementProposalContent({ ...idle, activity: 'failed' }), true);
    assert.equal(hasReplacementProposalContent({ ...idle, activity: 'rejected', feedback: 'Reviewer note' }), true);
    assert.equal(hasReplacementProposalContent({ ...idle, recovering: true }), true);

    const source = readFileSync('src/components/studio/guided-session/LiveMediaReplacement.tsx', 'utf8');
    assert.match(source, /\{showPrimaryProposal \? <section className="creator-workspace__replacement-proposal"/);
    assert.match(source, /\{showCoverProposal \? \(/);
    const primaryCard = source.indexOf('{mediaType ? <article className="creator-workspace__replacement-current"');
    const currentAction = source.indexOf('showReplace && !selectedPrimary', primaryCard);
    const offsetControls = source.indexOf('creator-workspace__replacement-offset', primaryCard);
    const currentCardEnd = source.indexOf('</article> : null}', primaryCard);
    assert.ok(primaryCard >= 0 && currentAction > primaryCard && currentAction < currentCardEnd);
    assert.ok(offsetControls > currentAction && offsetControls < currentCardEnd);
    const coverCurrentAction = source.indexOf("t('replaceCover')");
    const coverProposal = source.indexOf('{showCoverProposal ? (');
    assert.ok(coverCurrentAction >= 0 && coverProposal > coverCurrentAction);
    assert.match(source, /setSelectedPrimary\(null\)[\s\S]*cancelSelection/);
    assert.match(source, /setSelectedCover\(null\)[\s\S]*cancelSelection/);
    assert.match(source, /coverActivity === 'awaiting_review'/);
    assert.match(source, /coverActivity === 'rejected'/);
    assert.match(source, /coverActivity === 'cancelled'/);
    assert.match(source, /displayActivity === 'rejected'/);
  });

  it('enables explicit editing for previously published offline sessions while keeping draft autosave disabled', () => {
    const session = { status: 'available', is_available: false, published_at: '2026-12-10T00:00:00Z' };
    assert.equal(studioSessionPhase(session), 'offline');
    assert.deepEqual(studioEditorCapabilities(session), {
      canEditDraft: false,
      canEditLiveMetadata: true,
      canReplaceLiveMedia: true,
      canReplaceLiveCover: true,
    });
    assert.deepEqual(studioEditorCapabilities({ ...session, editorial: { can_edit: true } }), {
      canEditDraft: false,
      canEditLiveMetadata: true,
      canReplaceLiveMedia: true,
      canReplaceLiveCover: true,
    });
    assert.equal(studioEditorCapabilities({ status: 'available', is_available: false }).canEditLiveMetadata, false);
    assert.equal(studioEditorCapabilities({ status: 'archived', is_available: false, published_at: session.published_at }).canEditLiveMetadata, false);

    const media = readFileSync('src/components/studio/guided-session/GuidedSessionMediaSection.tsx', 'utf8');
    const replacement = readFileSync('src/components/studio/guided-session/LiveMediaReplacement.tsx', 'utf8');
    const editor = readFileSync('src/components/studio/GuidedSessionEditor.tsx', 'utf8');
    const share = readFileSync('src/components/studio/guided-session/GuidedSessionShareSection.tsx', 'utf8');
    assert.match(media, /studioSessionPhase\(session\) === 'offline'/);
    assert.match(media, /!canReplaceLiveMedia && !isPreviouslyPublishedOffline/);
    assert.match(media, /offlinePublished=\{isPreviouslyPublishedOffline\}/);
    assert.match(replacement, /\{directUploadEnabled \? \(/);
    assert.match(replacement, /allowOffsetEdit && !selectedCover/);
    assert.match(editor, /sessionPhase === 'offline' \? 'offline' : status/);
    assert.match(editor, /published_at: session\.published_at/);
    assert.match(editor, /\{canEditLiveMetadata\s*\?/);
    assert.match(editor, /identity=\{[\s\S]*editPractice[\s\S]*reviewChanges[\s\S]*cancelChanges/);
    assert.match(editor, /offlineReviewNote/);
    assert.match(share, /if \(isPreviouslyPublishedOffline\)/);
    const css = readFileSync('src/app/studio/studio.css', 'utf8');
    assert.match(css, /\.studio-root section\.studio-cr-panel--history\s*\{\s*padding:/);
    assert.match(editor, /studio-cr-panel--history[\s\S]*<details>/);
    assert.match(en.editor.offlinePublicNote, /unavailable to the public/);
    assert.match(he.editor.offlinePublicNote, /אינו זמין כרגע לציבור/);
    assert.match(en.editor.offlineEditingNote, /while this practice stays offline/);
    assert.match(he.editor.offlineReviewNote, /יישאר לא זמין לציבור/);
    assert.match(en.media.offlineReadLede, /unavailable to the public/);
    assert.match(en.media.offlineEditLede, /remains offline/);
    assert.match(he.media.offlineReadLede, /אינו זמין לציבור/);
    assert.match(he.media.offlineEditLede, /נשאר מחוץ לאפליקציה/);
    assert.equal(en.replacement.publishedOfflineBadge, 'Previously published');
    assert.equal(he.replacement.publishedOfflineBadge, 'פורסם בעבר');
    assert.match(en.publish.offlineBody, /existing authorized review workflow/);
    assert.match(he.publish.offlineBody, /בהרשאה מתאימה/);
  });

  it('uses translated field labels and only emits changed patch entries', () => {
    const baseline = createDefaultGuidedSessionForm('Ada');
    baseline.title = 'Before';
    const entries = liveEditReviewEntries({ title: 'After', tags: ['calm'], description: 'New text' }, baseline);
    assert.deepEqual(entries.map((entry) => entry.field), ['title', 'tags', 'description']);
    assert.equal(en.fields[entries[0].field as keyof typeof en.fields], 'Title');
    assert.equal(he.fields[entries[0].field as keyof typeof he.fields], 'כותרת');
    assert.equal(entries[0].previous, 'Before');
    assert.equal(entries[0].next, 'After');
  });

  it('describes metadata-only, media-only, and combined confirmation states', () => {
    assert.equal(publishedEditKind(2, 0), 'metadata');
    assert.equal(publishedEditKind(0, 1), 'media');
    assert.equal(publishedEditKind(2, 1), 'combined');
    assert.equal(publishedEditKind(0, 0), 'none');
  });

  it('distinguishes deferred audio and video practice start changes', () => {
    const baseline = { ...createDefaultGuidedSessionForm('Ada'), practiceStartAudioSeconds: 10, practiceStartVideoSeconds: 20 };
    const entries = liveEditReviewEntries({ practice_start_audio_seconds: 42, practice_start_video_seconds: null }, baseline);
    assert.deepEqual(entries.map((entry) => entry.field), ['practiceStartAudioLabel', 'practiceStartVideoLabel']);
    assert.equal(en.media[entries[0].field as keyof typeof en.media], 'Audio practice start');
    assert.equal(he.media[entries[1].field as keyof typeof he.media], 'תחילת התרגול בווידאו');
    assert.deepEqual(entries.map(({ previous, next }) => [previous, next]), [['00:10', '00:42'], ['00:20', '—']]);
  });
});
