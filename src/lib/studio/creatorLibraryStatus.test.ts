import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  countCreatorLibraryFilters,
  creatorLibraryListStatus,
  matchesCreatorLibraryFilter,
} from '@/lib/studio/creatorLibraryStatus';

describe('creator library status filters', () => {
  it('uses archived over version status and falls back to draft', () => {
    assert.equal(creatorLibraryListStatus({ archived_at: '2026-01-01', status: 'approved' }), 'archived');
    assert.equal(creatorLibraryListStatus({ archived_at: null, status: 'pending_review' }), 'pending_review');
    assert.equal(creatorLibraryListStatus({ archived_at: null, status: 'approved' }), 'approved');
    assert.equal(creatorLibraryListStatus({ archived_at: null, status: null }), 'draft');
  });

  it('counts only from the complete loaded list', () => {
    const rows = [
      { archived_at: null, status: 'draft' },
      { archived_at: null, status: 'pending_review' },
      { archived_at: null, status: 'approved' },
      { archived_at: '2026-02-01', status: 'approved' },
    ];
    assert.deepEqual(countCreatorLibraryFilters(rows), {
      all: 4,
      draft: 1,
      pending_review: 1,
      approved: 1,
      archived: 1,
    });
    assert.equal(matchesCreatorLibraryFilter(rows[3], 'archived'), true);
    assert.equal(matchesCreatorLibraryFilter(rows[3], 'approved'), false);
    assert.equal(matchesCreatorLibraryFilter(rows[2], 'all'), true);
  });

  it('wires create actions and shared list chrome on all three creator tabs', () => {
    const sessions = readFileSync(join(process.cwd(), 'src/components/studio/MyGuidedSessions.tsx'), 'utf8');
    const challenges = readFileSync(join(process.cwd(), 'src/components/studio/challenges/MyChallenges.tsx'), 'utf8');
    const recipes = readFileSync(join(process.cwd(), 'src/components/studio/recipes/MyRecipes.tsx'), 'utf8');
    for (const source of [sessions, challenges, recipes]) {
      assert.match(source, /CreatorListToolbar/);
      assert.match(source, /studio-session-item/);
      assert.match(source, /formatSessionDate/);
    }
    assert.match(sessions, /\/studio\/guided-sessions\/new/);
    assert.match(sessions, /t\('create'\)/);
    assert.match(challenges, /\/studio\/challenges\/new/);
    assert.match(recipes, /\/studio\/recipes\/new/);
    assert.match(challenges, /countCreatorLibraryFilters/);
    assert.match(recipes, /countCreatorLibraryFilters/);

    const en = JSON.parse(readFileSync(join(process.cwd(), 'messages/studio.en.json'), 'utf8')) as {
      sessions: Record<string, string>;
      challenges: { filterPending: string };
      recipes: { filterPending: string };
    };
    const he = JSON.parse(readFileSync(join(process.cwd(), 'messages/studio.he.json'), 'utf8')) as {
      sessions: Record<string, string>;
    };
    assert.equal(en.sessions.create, 'Create guided session');
    assert.equal(he.sessions.create, 'יצירת סשן מודרך');
    assert.equal(en.challenges.filterPending, 'Waiting for review');
    assert.equal(en.recipes.filterPending, 'Pending review');
  });
});
