import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { parseStudioAccess } from '@/lib/api/studioBootstrap';
import {
  CONTENT_MANAGEMENT_HREF,
  resolveStudioHomeTab,
  studioHomeHref,
} from '@/lib/studio/studioAreas';
import {
  CREATOR_UPDATES_REVIEW_NAV,
  resolveStudioNavActiveId,
  studioNavLogicalSide,
  studioNavigationItemIds,
  studioNavigationSections,
} from '@/lib/studio/studioNavigation';
import {
  STUDIO_NAV_COLLAPSED_ATTR,
  STUDIO_NAV_COLLAPSED_BOOTSTRAP,
  STUDIO_NAV_COLLAPSED_KEY,
  applyStudioNavCollapsedAttribute,
  readStudioNavCollapsed,
  writeStudioNavCollapsed,
} from '@/lib/studio/studioNavPreference';
import {
  confirmStudioNavigation,
  resetStudioUnsavedSources,
  setStudioUnsavedSource,
  studioHasUnsavedChanges,
} from '@/lib/studio/studioUnsavedNavigation';

function access(studio_access: Record<string, unknown>) {
  return parseStudioAccess({ studio_access });
}

function source(file: string): string {
  return readFileSync(join(process.cwd(), file), 'utf8');
}

const creatorOnly = access({
  enabled: true,
  capabilities: { guided_sessions: true, challenges: true, recipes: true },
  creator_impact: { enabled: true },
  creator_updates: { enabled: true, can_create: true },
});

const editorialOnly = access({
  enabled: true,
  capabilities: { guided_sessions: false, challenges: false, recipes: false },
  content_review: {
    can_review: true,
    can_publish: false,
    can_confirm_safety: false,
    can_approve_safety_profiles: true,
    can_edit_safety_drafts: true,
  },
  daily_discovery: { can_edit: true, can_publish: false },
  daily_quotes: { can_edit: true, can_publish: false },
});

const reviewUpdatesNav = access({
  enabled: true,
  capabilities: { guided_sessions: false, challenges: false, recipes: false },
  creator_updates: { enabled: true, can_create: false, can_review: true },
});

const mixed = access({
  enabled: true,
  capabilities: { guided_sessions: true, challenges: false, recipes: true },
  creator_impact: { enabled: true },
  creator_updates: { enabled: true, can_create: true },
  content_review: { can_review: true, can_publish: true },
  daily_quotes: { can_edit: false, can_publish: true },
});

describe('studio sidebar navigation visibility', () => {
  it('shows creator destinations for creator-only accounts', () => {
    assert.deepEqual(studioNavigationItemIds(creatorOnly), [
      'create',
      'impact',
      'sessions',
      'challenges',
      'recipes',
      'updates',
    ]);
    const sections = studioNavigationSections(creatorOnly);
    assert.deepEqual(
      sections.map((section) => section.id),
      ['primary', 'my-content'],
    );
    assert.equal(
      sections.some((section) => section.id === 'content-management'),
      false,
    );
  });

  it('shows management tools for editorial-only accounts and hides empty creator sections', () => {
    assert.deepEqual(studioNavigationItemIds(editorialOnly), [
      'content-review',
      'safety-profiles',
      'daily-discovery',
      'daily-quotes',
    ]);
    const sections = studioNavigationSections(editorialOnly);
    assert.deepEqual(
      sections.map((section) => section.id),
      ['content-management'],
    );
    assert.equal(sections[0]?.headingKey, 'nav.sectionManage');
  });

  it('shows both creator and management destinations for mixed accounts', () => {
    assert.deepEqual(studioNavigationItemIds(mixed), [
      'create',
      'impact',
      'sessions',
      'recipes',
      'updates',
      'content-review',
      'safety-profiles',
      'daily-quotes',
    ]);
    assert.deepEqual(
      studioNavigationSections(mixed).map((section) => section.id),
      ['primary', 'my-content', 'content-management'],
    );
  });

  it('omits empty navigation sections and unimplemented destinations', () => {
    const impactOnly = access({
      enabled: true,
      capabilities: {},
      creator_impact: { enabled: true },
    });
    assert.deepEqual(
      studioNavigationSections(impactOnly).map((section) => section.id),
      ['primary'],
    );
    assert.deepEqual(studioNavigationItemIds(impactOnly), ['impact']);

    const safetyOnly = access({
      enabled: true,
      capabilities: {},
      content_review: { can_edit_safety_drafts: true },
    });
    assert.deepEqual(studioNavigationItemIds(safetyOnly), ['safety-profiles']);
    assert.equal(studioNavigationSections(safetyOnly).length, 1);

    const reviewUpdates = access({
      enabled: true,
      capabilities: { recipes: true },
      creator_updates: { enabled: true, can_review: true },
    });
    const hrefs = studioNavigationSections(reviewUpdates).flatMap((section) =>
      section.items.map((item) => item.href),
    );
    assert.equal(hrefs.includes(CREATOR_UPDATES_REVIEW_NAV.href), true);
    assert.equal(CREATOR_UPDATES_REVIEW_NAV.implemented, true);
    assert.equal(studioNavigationItemIds(reviewUpdates).includes('updates'), false);
    assert.equal(studioNavigationItemIds(reviewUpdates).includes('updates-review'), true);
    assert.equal(studioNavigationSections(null).length, 0);
  });

  it('opens Create and Sessions for operators without personal creator access', () => {
    const operator = access({
      enabled: true,
      is_studio_creator: false,
      capabilities: { guided_sessions: false, challenges: false, recipes: false },
      guided_sessions: { can_create_on_behalf: true, can_create_self: false },
    });
    assert.deepEqual(studioNavigationItemIds(operator), ['create', 'sessions']);
  });
});

describe('studio sidebar active destination and compatibility', () => {
  it('resolves home tabs, deep links, and legacy manage URLs', () => {
    assert.equal(resolveStudioNavActiveId('/studio', null, mixed), 'create');
    assert.equal(resolveStudioNavActiveId('/studio', 'impact', mixed), 'impact');
    assert.equal(resolveStudioNavActiveId('/studio', 'sessions', mixed), 'sessions');
    assert.equal(resolveStudioNavActiveId('/studio', 'updates', mixed), 'updates');
    assert.equal(resolveStudioNavActiveId('/studio', 'manage', mixed), 'manage');
    assert.equal(resolveStudioNavActiveId('/studio', 'manage', editorialOnly), 'manage');
    assert.equal(studioHomeHref('manage'), CONTENT_MANAGEMENT_HREF);
    assert.equal(
      resolveStudioNavActiveId('/studio/content-review/sessions/12', null, editorialOnly),
      'content-review',
    );
    assert.equal(
      resolveStudioNavActiveId('/studio/daily-discovery/days/3/4', null, editorialOnly),
      'daily-discovery',
    );
    assert.equal(resolveStudioNavActiveId('/studio/updates/9', null, creatorOnly), 'updates');
    assert.equal(resolveStudioNavActiveId('/studio/updates/new', null, creatorOnly), 'create');
    assert.equal(
      resolveStudioNavActiveId('/studio/updates/review', null, reviewUpdatesNav),
      'updates-review',
    );
    assert.equal(
      resolveStudioNavActiveId('/studio/updates/review/12', null, reviewUpdatesNav),
      'updates-review',
    );
    assert.equal(
      resolveStudioNavActiveId('/studio/guided-sessions/new', null, creatorOnly),
      'create',
    );
    assert.equal(
      resolveStudioNavActiveId('/studio/guided-sessions/44', null, creatorOnly),
      'sessions',
    );
  });

  it('falls back unauthorized URLs without highlighting a hidden item', () => {
    assert.equal(resolveStudioHomeTab('manage', creatorOnly), 'create');
    assert.equal(resolveStudioNavActiveId('/studio', 'manage', creatorOnly), 'create');
    assert.equal(resolveStudioHomeTab('impact', editorialOnly), 'manage');
    assert.equal(resolveStudioNavActiveId('/studio', 'impact', editorialOnly), 'manage');
    assert.equal(resolveStudioHomeTab('updates', editorialOnly), 'manage');
    assert.equal(resolveStudioNavActiveId('/studio', 'sessions', editorialOnly), 'manage');
    assert.equal(resolveStudioHomeTab('daily-discovery', creatorOnly), 'create');
    assert.equal(resolveStudioNavActiveId('/studio', 'daily-discovery', creatorOnly), 'create');
    assert.equal(resolveStudioHomeTab('recipes', mixed), 'recipes');
    assert.equal(resolveStudioHomeTab('challenges', mixed), 'create');
    assert.equal(resolveStudioNavActiveId('/studio', 'challenges', mixed), 'create');
  });

  it('keeps Creator Updates and Analytics access on the existing home contract', () => {
    assert.equal(studioNavigationItemIds(creatorOnly).includes('updates'), true);
    assert.equal(studioNavigationItemIds(creatorOnly).includes('updates-review'), false);
    assert.equal(studioNavigationItemIds(creatorOnly).includes('impact'), true);
    assert.equal(studioNavigationItemIds(editorialOnly).includes('updates'), false);
    assert.equal(studioNavigationItemIds(editorialOnly).includes('updates-review'), false);
    assert.equal(studioNavigationItemIds(editorialOnly).includes('impact'), false);
    const home = source('src/components/studio/CreatorHome.tsx');
    assert.match(home, /MyCreatorUpdates active/);
    assert.match(home, /CreatorImpactDashboard active/);
    assert.match(home, /visibleTab === 'manage'/);
    assert.equal(home.includes('studio-workspace__tabs'), false);
  });
});

describe('studio sidebar preference, direction, and layout wiring', () => {
  it('persists the collapsed preference locally without a server request', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    assert.equal(readStudioNavCollapsed(storage), false);
    writeStudioNavCollapsed(storage, true);
    assert.equal(store.get(STUDIO_NAV_COLLAPSED_KEY), '1');
    assert.equal(readStudioNavCollapsed(storage), true);
    writeStudioNavCollapsed(storage, false);
    assert.equal(readStudioNavCollapsed(storage), false);

    const attrs = new Map<string, string>();
    const root = {
      setAttribute: (name: string, value: string) => {
        attrs.set(name, value);
      },
      removeAttribute: (name: string) => {
        attrs.delete(name);
      },
    };
    applyStudioNavCollapsedAttribute(root, true);
    assert.equal(attrs.get(STUDIO_NAV_COLLAPSED_ATTR), 'collapsed');
    applyStudioNavCollapsedAttribute(root, false);
    assert.equal(attrs.has(STUDIO_NAV_COLLAPSED_ATTR), false);
    assert.match(STUDIO_NAV_COLLAPSED_BOOTSTRAP, /localStorage/);
    assert.equal(STUDIO_NAV_COLLAPSED_BOOTSTRAP.includes('fetch'), false);
  });

  it('places the sidebar on the logical inline-start for RTL and LTR', () => {
    assert.equal(studioNavLogicalSide('rtl'), 'right');
    assert.equal(studioNavLogicalSide('ltr'), 'left');
    const css = source('src/app/studio/studio.css');
    assert.match(css, /inset-inline-start: 0/);
    assert.match(css, /border-inline-end/);
    assert.match(css, /\[dir='rtl'\] \.studio-nav__collapse/);
    const intl = source('src/contexts/StudioIntlContext.tsx');
    assert.match(intl, /dir=\{dir\}/);
  });

  it('wires a mobile drawer with overlay, Escape, focus restore, and scroll lock', () => {
    const layout = source('src/components/studio/StudioWorkspaceLayout.tsx');
    assert.match(layout, /studio-nav-drawer/);
    assert.match(layout, /studio-nav-drawer__overlay/);
    assert.match(layout, /event.key === 'Escape'/);
    assert.match(layout, /aria-modal="true"/);
    assert.match(layout, /document.body.style.overflow = 'hidden'/);
    assert.match(layout, /menuButton\?\.focus/);
    assert.match(layout, /setDrawerOpen\(false\)/);
    assert.match(layout, /confirmStudioNavigation/);
    const css = source('src/app/studio/studio.css');
    assert.match(css, /@media \(max-width: 960px\)/);
    assert.match(css, /safe-area-inset/);
    assert.match(css, /studio-nav__tooltip/);
    assert.match(css, /html\[data-studio-nav='collapsed'\]/);
  });

  it('keeps navigation presentation-only and does not fetch inactive destinations', () => {
    const files = [
      'src/lib/studio/studioNavigation.ts',
      'src/lib/studio/studioNavPreference.ts',
      'src/components/studio/StudioSidebar.tsx',
      'src/components/studio/StudioWorkspaceLayout.tsx',
      'src/components/studio/StudioGate.tsx',
      'src/app/studio/layout.tsx',
    ];
    for (const file of files) {
      const text = source(file);
      assert.equal(text.includes('fetch('), false, file);
      assert.equal(text.includes('fetchCreatorImpact'), false, file);
      assert.equal(text.includes('listCreatorUpdates'), false, file);
      assert.equal(text.includes('/api/me/bootstrap'), false, file);
      assert.equal(text.includes('setInterval'), false, file);
    }
    const sidebar = source('src/components/studio/StudioSidebar.tsx');
    assert.match(sidebar, /prefetch=\{false\}/);
    assert.equal(sidebar.includes('count'), false);
    assert.match(source('src/components/studio/StudioGate.tsx'), /StudioWorkspaceLayout/);
    assert.match(source('src/app/studio/layout.tsx'), /STUDIO_NAV_COLLAPSED_BOOTSTRAP/);
  });

  it('preserves unsaved-change guards for in-app navigation', () => {
    resetStudioUnsavedSources();
    assert.equal(studioHasUnsavedChanges(), false);
    setStudioUnsavedSource('creator-update-editor', true);
    assert.equal(studioHasUnsavedChanges(), true);
    const fakeWindow = {
      confirm: () => false,
    };
    const previousWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: fakeWindow,
    });
    assert.equal(confirmStudioNavigation('leave?'), false);
    fakeWindow.confirm = () => true;
    assert.equal(confirmStudioNavigation('leave?'), true);
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: previousWindow,
    });
    setStudioUnsavedSource('creator-update-editor', false);
    resetStudioUnsavedSources();

    const editors = [
      'src/components/studio/updates/CreatorUpdateEditor.tsx',
      'src/components/studio/CreateGuidedSessionForm.tsx',
      'src/components/studio/recipes/RecipeEditor.tsx',
      'src/components/studio/challenges/ChallengeEditor.tsx',
      'src/components/studio/daily-discovery/DailyDiscoveryDayEditor.tsx',
      'src/components/studio/daily-discovery/DailyDiscoverySpecialEditor.tsx',
      'src/components/studio/daily-quotes/DailyQuotesEditor.tsx',
      'src/components/studio/content-review/ContentReviewWorkspace.tsx',
    ];
    for (const file of editors) {
      assert.match(source(file), /useStudioUnsavedFlag/, file);
    }
  });

  it('uses the requested Hebrew and English navigation labels', () => {
    const he = JSON.parse(source('messages/studio.he.json')) as {
      nav: Record<string, string>;
      home: Record<string, string>;
    };
    const en = JSON.parse(source('messages/studio.en.json')) as {
      nav: Record<string, string>;
      home: Record<string, string>;
    };
    assert.equal(he.nav.create, 'יצירה');
    assert.equal(he.nav.impact, 'נתונים ותובנות');
    assert.equal(he.nav.sectionMyContent, 'התוכן שלי');
    assert.equal(he.nav.sessions, 'הסשנים שלי');
    assert.equal(he.nav.challenges, 'האתגרים שלי');
    assert.equal(he.nav.recipes, 'המתכונים שלי');
    assert.equal(he.nav.updates, 'העדכונים שלי');
    assert.equal(he.nav.sectionManage, 'ניהול תוכן');
    assert.equal(he.nav.communityUpdatesReview, 'אישור עדכוני קהילה');
    assert.equal(he.nav.practiceReview, 'אישור תרגולים');
    assert.equal(en.nav.communityUpdatesReview, 'Community Updates Review');
    assert.equal(he.nav.safetyProfiles, 'פרופילי בטיחות');
    assert.equal(he.nav.dailyDiscovery, 'הגילוי היומי');
    assert.equal(he.nav.dailyQuotes, 'המשפט היומי');
    assert.equal(en.nav.create, 'Create');
    assert.equal(en.nav.impact, 'Analytics & Insights');
    assert.equal(en.home.createTitle, 'What will we create today?');
    assert.equal(he.home.createTitle, 'מה ניצור היום?');
  });
});
