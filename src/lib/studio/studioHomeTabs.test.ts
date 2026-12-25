import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { parseStudioAccess } from '@/lib/api/studioBootstrap';
import {
  CONTENT_MANAGEMENT_HREF,
  DAILY_DISCOVERY_HREF,
  resolveStudioHomeTab,
  studioHomeHref,
  studioHomeView,
} from '@/lib/studio/studioAreas';

function access(studio_access: Record<string, unknown>) {
  return parseStudioAccess({ studio_access });
}

describe('studio home creator and management tabs', () => {
  it('keeps creator-only accounts on Create and hides management', () => {
    const parsed = access({
      enabled: true,
      capabilities: { guided_sessions: true, challenges: true, recipes: true },
    });
    const home = studioHomeView(parsed);
    assert.equal(home.areas.length, 3);
    assert.equal(home.showContentManagement, false);
    assert.equal(home.showContentReview, false);
    assert.equal(home.showSafetyProfiles, false);
    assert.equal(home.showDailyDiscovery, false);
    assert.equal(home.showDailyQuotes, false);
    assert.equal(resolveStudioHomeTab(null, parsed), 'create');
    assert.equal(resolveStudioHomeTab('manage', parsed), 'create');
    assert.equal(resolveStudioHomeTab('sessions', parsed), 'sessions');
    assert.equal(resolveStudioHomeTab('impact', parsed), 'create');
    assert.equal(resolveStudioHomeTab('updates', parsed), 'create');
    assert.equal(home.showCreatorImpact, false);
    assert.equal(home.showCreatorUpdates, false);
    assert.equal(studioHomeHref('manage'), '/studio?tab=manage');
    assert.equal(CONTENT_MANAGEMENT_HREF, '/studio?tab=manage');
  });

  it('lands management-only accounts on Content Management', () => {
    const parsed = access({
      enabled: true,
      capabilities: { guided_sessions: false, challenges: false, recipes: false },
      content_review: {
        can_review: true,
        can_publish: false,
        can_confirm_safety: false,
        can_approve_safety_profiles: false,
      },
      daily_discovery: { can_edit: true, can_publish: false },
      daily_quotes: { can_edit: true, can_publish: false },
    });
    const home = studioHomeView(parsed);
    assert.equal(home.areas.length, 0);
    assert.equal(home.showNeutralEmpty, false);
    assert.equal(home.showContentManagement, true);
    assert.equal(resolveStudioHomeTab(null, parsed), 'manage');
    assert.equal(resolveStudioHomeTab('create', parsed), 'manage');
    assert.equal(resolveStudioHomeTab('sessions', parsed), 'manage');
    assert.equal(resolveStudioHomeTab('manage', parsed), 'manage');
    assert.equal(resolveStudioHomeTab('daily-discovery', parsed), 'daily-discovery');
    assert.equal(DAILY_DISCOVERY_HREF, '/studio/daily-discovery');
  });

  it('lets mixed accounts keep Create as the default and open either tab', () => {
    const parsed = access({
      enabled: true,
      capabilities: { guided_sessions: true, challenges: false, recipes: false },
      content_review: {
        can_review: true,
        can_publish: true,
        can_confirm_safety: true,
        can_approve_safety_profiles: true,
        can_edit_safety_drafts: true,
      },
      daily_discovery: { can_edit: false, can_publish: true },
    });
    const home = studioHomeView(parsed);
    assert.equal(home.areas.length, 1);
    assert.equal(home.showContentManagement, true);
    assert.equal(home.showContentReview, true);
    assert.equal(home.showSafetyProfiles, true);
    assert.equal(home.showDailyDiscovery, true);
    assert.equal(home.showDailyQuotes, false);
    assert.equal(resolveStudioHomeTab(null, parsed), 'create');
    assert.equal(resolveStudioHomeTab('manage', parsed), 'manage');
    assert.equal(resolveStudioHomeTab('sessions', parsed), 'sessions');
    assert.equal(resolveStudioHomeTab('daily-discovery', parsed), 'daily-discovery');
  });

  it('shows only authorized management tools for partial permissions', () => {
    const safetyOnly = access({
      enabled: true,
      capabilities: {},
      content_review: {
        can_review: false,
        can_publish: false,
        can_confirm_safety: false,
        can_approve_safety_profiles: false,
        can_edit_safety_drafts: true,
      },
    });
    const safetyHome = studioHomeView(safetyOnly);
    assert.equal(safetyHome.showContentManagement, true);
    assert.equal(safetyHome.showContentReview, false);
    assert.equal(safetyHome.showSafetyProfiles, true);
    assert.equal(safetyHome.showDailyDiscovery, false);
    assert.equal(safetyHome.showDailyQuotes, false);
    assert.equal(resolveStudioHomeTab(null, safetyOnly), 'manage');

    const quotesOnly = access({
      enabled: true,
      capabilities: { guided_sessions: true },
      daily_quotes: { can_edit: false, can_publish: true },
    });
    const quotesHome = studioHomeView(quotesOnly);
    assert.equal(quotesHome.showDailyQuotes, true);
    assert.equal(quotesHome.showContentReview, false);
    assert.equal(quotesHome.showSafetyProfiles, false);
    assert.equal(quotesHome.showDailyDiscovery, false);
    assert.equal(resolveStudioHomeTab('manage', quotesOnly), 'manage');
    assert.equal(resolveStudioHomeTab('daily-discovery', quotesOnly), 'create');
  });

  it('treats missing bootstrap management blocks as closed', () => {
    const parsed = access({
      enabled: true,
      capabilities: { recipes: true },
    });
    const home = studioHomeView(parsed);
    assert.equal(home.showContentManagement, false);
    assert.equal(home.showContentReview, false);
    assert.equal(home.showSafetyProfiles, false);
    assert.equal(home.showDailyDiscovery, false);
    assert.equal(home.showDailyQuotes, false);
    assert.equal(resolveStudioHomeTab('manage', parsed), 'create');
    assert.equal(resolveStudioHomeTab('daily-discovery', parsed), 'create');

    const disabled = access({
      enabled: false,
      capabilities: {},
      content_review: { can_review: true },
      daily_discovery: { can_edit: true },
      daily_quotes: { can_edit: true },
    });
    assert.equal(studioHomeView(disabled).showContentManagement, false);
    assert.equal(resolveStudioHomeTab('manage', disabled), 'create');
  });

  it('opens Create and Sessions for operators without personal creator access', () => {
    const parsed = access({
      enabled: true,
      is_studio_creator: false,
      capabilities: { guided_sessions: false, challenges: false, recipes: false },
      guided_sessions: { can_create_on_behalf: true, can_create_self: false },
    });
    const home = studioHomeView(parsed);
    assert.equal(home.areas.length, 1);
    assert.equal(home.showSessionList, true);
    assert.equal(home.showNeutralEmpty, false);
    assert.equal(resolveStudioHomeTab(null, parsed), 'create');
    assert.equal(resolveStudioHomeTab('sessions', parsed), 'sessions');
  });

  it('restores the requested authorized tab from the URL', () => {
    const parsed = access({
      enabled: true,
      capabilities: { guided_sessions: true, challenges: true, recipes: true },
      daily_discovery: { can_edit: true, can_publish: false },
    });
    assert.equal(resolveStudioHomeTab('sessions', parsed), 'sessions');
    assert.equal(resolveStudioHomeTab('challenges', parsed), 'challenges');
    assert.equal(resolveStudioHomeTab('recipes', parsed), 'recipes');
    assert.equal(resolveStudioHomeTab('manage', parsed), 'manage');
    assert.equal(studioHomeHref('sessions'), '/studio?tab=sessions');
    assert.equal(studioHomeHref('create'), '/studio');
    assert.equal(studioHomeHref('impact'), '/studio?tab=impact');
  });

  it('opens My Impact only when creator_impact.enabled is true', () => {
    const enabled = access({
      enabled: true,
      capabilities: { guided_sessions: true },
      creator_impact: { enabled: true },
    });
    const enabledHome = studioHomeView(enabled);
    assert.equal(enabled.creatorImpact.enabled, true);
    assert.equal(enabledHome.showCreatorImpact, true);
    assert.equal(resolveStudioHomeTab('impact', enabled), 'impact');
    assert.equal(resolveStudioHomeTab(null, enabled), 'create');

    const disabled = access({
      enabled: true,
      capabilities: { guided_sessions: true },
      creator_impact: { enabled: false },
    });
    assert.equal(studioHomeView(disabled).showCreatorImpact, false);
    assert.equal(resolveStudioHomeTab('impact', disabled), 'create');

    const missing = access({
      enabled: true,
      capabilities: { guided_sessions: true },
    });
    assert.equal(missing.creatorImpact.enabled, false);
    assert.equal(studioHomeView(missing).showCreatorImpact, false);
    assert.equal(resolveStudioHomeTab('impact', missing), 'create');

    const unknown = access({
      enabled: true,
      capabilities: { guided_sessions: true },
      creator_impact: { enabled: 'yes' },
    });
    assert.equal(unknown.creatorImpact.enabled, false);
    assert.equal(resolveStudioHomeTab('impact', unknown), 'create');
  });

  it('does not infer Impact access from guided sessions, staff, or on-behalf', () => {
    const sessionsOnly = access({
      enabled: true,
      capabilities: { guided_sessions: true },
    });
    assert.equal(studioHomeView(sessionsOnly).showCreatorImpact, false);

    const staffOnly = access({
      enabled: true,
      capabilities: { guided_sessions: false, challenges: false, recipes: false },
      content_review: { can_review: true, can_publish: true },
    });
    assert.equal(studioHomeView(staffOnly).showCreatorImpact, false);
    assert.equal(resolveStudioHomeTab('impact', staffOnly), 'manage');

    const operator = access({
      enabled: true,
      capabilities: { guided_sessions: false },
      guided_sessions: { can_create_on_behalf: true, can_create_self: false },
    });
    assert.equal(studioHomeView(operator).showSessionList, true);
    assert.equal(studioHomeView(operator).showCreatorImpact, false);
    assert.equal(resolveStudioHomeTab('impact', operator), 'create');
  });

  it('lands impact-only accounts on My Impact and hides unauthorized deep links', () => {
    const parsed = access({
      enabled: true,
      capabilities: { guided_sessions: false, challenges: false, recipes: false },
      creator_impact: { enabled: true },
    });
    const home = studioHomeView(parsed);
    assert.equal(home.showCreatorImpact, true);
    assert.equal(home.showNeutralEmpty, false);
    assert.equal(home.areas.length, 0);
    assert.equal(resolveStudioHomeTab(null, parsed), 'impact');
    assert.equal(resolveStudioHomeTab('impact', parsed), 'impact');
    assert.equal(resolveStudioHomeTab('sessions', parsed), 'impact');
  });

  it('wires homepage copy, card split, and management return links', () => {
    const en = JSON.parse(
      readFileSync(join(process.cwd(), 'messages/studio.en.json'), 'utf8'),
    ) as { home: Record<string, string> };
    const he = JSON.parse(
      readFileSync(join(process.cwd(), 'messages/studio.he.json'), 'utf8'),
    ) as { home: Record<string, string>; create: Record<string, string> };
    assert.equal(he.home.tabCreate, 'יצירה');
    assert.equal(he.home.tabImpact, 'נתונים ותובנות');
    assert.equal(he.home.impactTitle, 'נתונים ותובנות');
    assert.equal(he.home.impactLede, 'סקירה של התרגולים, הקהל והפעילות שלך באיניגו.');
    assert.equal(he.home.tabSessions, 'הסשנים שלי');
    assert.equal(he.home.tabChallenges, 'האתגרים שלי');
    assert.equal(he.home.tabRecipes, 'המתכונים שלי');
    assert.equal(he.home.tabUpdates, 'העדכונים שלי');
    assert.equal(he.home.tabManage, 'ניהול תוכן');
    assert.equal(he.home.manageTitle, 'ניהול התוכן של איניגו');
    assert.equal(he.home.manageLede, 'מרחב לבדיקה, עריכה ופרסום של התכנים באיניגו.');
    assert.equal(en.home.tabCreate, 'Create');
    assert.equal(en.home.tabImpact, 'Analytics & Insights');
    assert.equal(en.home.impactTitle, 'Analytics & Insights');
    assert.equal(en.home.impactLede, 'An overview of your practices, audience and activity on Inigo.');
    assert.equal(en.home.tabSessions, 'My Sessions');
    assert.equal(en.home.tabChallenges, 'My Challenges');
    assert.equal(en.home.tabRecipes, 'My Recipes');
    assert.equal(en.home.tabUpdates, 'My Updates');
    assert.equal(en.home.tabManage, 'Content Management');
    assert.equal(en.home.manageTitle, 'Inigo content management');
    assert.equal(he.create.contentReviewTitle, 'ניהול תרגולים');
    assert.equal(he.create.safetyProfilesTitle, 'פרופילי בטיחות');
    assert.equal(he.create.dailyDiscoveryTitle, 'הגילוי היומי');
    assert.equal(he.create.dailyQuotesTitle, 'המשפט היומי');

    const homeSource = readFileSync(
      join(process.cwd(), 'src/components/studio/CreatorHome.tsx'),
      'utf8',
    );
    assert.equal(homeSource.includes('tabDailyDiscovery'), false);
    assert.equal(homeSource.includes('studio-workspace__tabs'), false);
    assert.match(homeSource, /t\('home.tabManage'\)/);
    assert.match(homeSource, /t\('home.createTitle'\)/);
    assert.match(homeSource, /t\('home.createLede'\)/);
    assert.match(homeSource, /studio-workspace__cards--create/);
    assert.match(homeSource, /visibleTab === 'impact'/);
    assert.match(homeSource, /visibleTab === 'updates'/);
    assert.match(homeSource, /MyCreatorUpdates active/);
    assert.match(homeSource, /CreatorImpactDashboard active/);
    assert.match(homeSource, /studio-workspace__cards--manage/);
    assert.match(homeSource, /visibleTab === 'manage'/);
    assert.match(homeSource, /DailyDiscoveryBoard embedded/);
    assert.equal(he.home.createTitle, 'מה ניצור היום?');
    assert.equal(
      he.home.createLede,
      'שתפו את הידע והדרך שלכם עם קהילת איניגו.',
    );
    assert.equal(en.home.createTitle, 'What will we create today?');
    assert.equal(
      en.home.createLede,
      'Share your knowledge and your practice with the Inigo community.',
    );
    const createSection = homeSource.slice(
      homeSource.indexOf('studio-create-heading'),
      homeSource.indexOf('studio-manage-heading'),
    );
    assert.equal(createSection.includes('CONTENT_REVIEW_HREF'), false);
    assert.equal(createSection.includes('SAFETY_PROFILES_HREF'), false);
    assert.equal(createSection.includes('DAILY_DISCOVERY_HREF'), false);
    assert.equal(createSection.includes('DAILY_QUOTES_HREF'), false);
    const manageSection = homeSource.slice(homeSource.indexOf('studio-manage-heading'));
    const reviewAt = manageSection.indexOf('CONTENT_REVIEW_HREF');
    const safetyAt = manageSection.indexOf('SAFETY_PROFILES_HREF');
    const discoveryAt = manageSection.indexOf('DAILY_DISCOVERY_HREF');
    const quotesAt = manageSection.indexOf('DAILY_QUOTES_HREF');
    const updatesReviewAt = manageSection.indexOf('CREATOR_UPDATES_REVIEW_HREF');
    assert.ok(
      reviewAt > 0 &&
        reviewAt < safetyAt &&
        safetyAt < discoveryAt &&
        discoveryAt < quotesAt &&
        quotesAt < updatesReviewAt,
    );

    const returnFiles = [
      'src/components/studio/content-review/ContentReviewQueue.tsx',
      'src/components/studio/content-review/ContentReviewCapabilityGate.tsx',
      'src/components/studio/content-review/SafetyProfilesLibrary.tsx',
      'src/components/studio/content-review/SafetyLibraryCapabilityGate.tsx',
      'src/components/studio/daily-discovery/DailyDiscoveryCapabilityGate.tsx',
      'src/components/studio/daily-quotes/DailyQuotesCapabilityGate.tsx',
    ];
    for (const file of returnFiles) {
      const source = readFileSync(join(process.cwd(), file), 'utf8');
      assert.match(source, /CONTENT_MANAGEMENT_HREF/);
      assert.equal(source.includes('href="/studio"'), false);
    }
  });
});
