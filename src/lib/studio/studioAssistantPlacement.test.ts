import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const editors = [
  'src/components/studio/daily-quotes/DailyQuotesEditor.tsx',
  'src/components/studio/daily-discovery/DailyDiscoveryDayEditor.tsx',
  'src/components/studio/daily-discovery/DailyDiscoverySpecialEditor.tsx',
];

describe('Studio assistant header placement', () => {
  it('places a single assistant entry in each eligible editor header', () => {
    for (const file of editors) {
      const source = readFileSync(file, 'utf8');
      assert.equal(source.includes('<StudioEditorHeader>'), true, file);
      assert.equal(source.includes('AssistEntrySlot'), false, file);
      const headerIndex = source.indexOf('<StudioEditorHeader>');
      const actionsIndex = source.indexOf('studio-dd-actions');
      assert.equal(headerIndex > -1 && actionsIndex > headerIndex, true, file);
    }
    const header = readFileSync('src/components/studio/assistant/StudioEditorHeader.tsx', 'utf8');
    assert.equal(header.includes('<AssistEntrySlot />'), true);
    assert.equal(header.includes('studio-dd-page-header--editor'), true);
    const css = readFileSync('src/app/studio/studio-assist.css', 'utf8');
    assert.equal(css.includes('position: sticky'), true);
    assert.equal(css.includes('.studio-dd-page-header--editor'), true);
  });

  it('keeps save, cancel and publish actions after the editor fields', () => {
    const quotes = readFileSync('src/components/studio/daily-quotes/DailyQuotesEditor.tsx', 'utf8');
    assert.equal(quotes.includes("t('saveDraft')"), true);
    assert.equal(quotes.includes("t('publish')"), true);
    assert.equal(quotes.includes("t('cancelLocalEdits')"), true);
    const day = readFileSync(
      'src/components/studio/daily-discovery/DailyDiscoveryDayEditor.tsx',
      'utf8',
    );
    assert.equal(day.includes('studio-dd-actions'), true);
    const special = readFileSync(
      'src/components/studio/daily-discovery/DailyDiscoverySpecialEditor.tsx',
      'utf8',
    );
    assert.equal(special.includes('studio-dd-actions'), true);
  });

  it('keeps production Daily Quotes assistant actions and labels', () => {
    const he = JSON.parse(readFileSync('messages/studio.he.json', 'utf8')).editorialAssist;
    const en = JSON.parse(readFileSync('messages/studio.en.json', 'utf8')).editorialAssist;
    assert.equal(he.name, 'העוזר של איניגו');
    assert.equal(en.name, 'Inigo Assistant');
    assert.deepEqual(Object.keys(he.dqAction), [
      'generate_original',
      'improve_wording',
      'suggest_themes',
      'translate',
      'review_content',
    ]);
    assert.equal(he.dqAction.generate_original, 'יצירת משפט מקורי');
    assert.equal(en.dqAction.generate_original, 'Create an original sentence');
    assert.equal('researchLede' in he, false);
    assert.equal('find_quotations' in he.dqAction, false);
    const quotesAssist = readFileSync('src/components/studio/assistant/DailyQuotesAssist.tsx', 'utf8');
    assert.equal(quotesAssist.includes('filterAssistActions(DAILY_QUOTES_ASSIST_ACTIONS, ai.availableActions)'), true);
    assert.equal(quotesAssist.includes('quoteResearch'), false);
    const entry = readFileSync('src/components/studio/assistant/StudioAssistantEntry.tsx', 'utf8');
    assert.equal(entry.includes('studio-assist-entry__icon'), true);
    assert.equal(entry.includes("t('name')"), true);
  });
});
