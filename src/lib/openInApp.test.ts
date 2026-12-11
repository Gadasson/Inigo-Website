import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PLAY_STORE_URL } from './appLinks';
import {
  ANDROID_APP_PACKAGE,
  APP_CUSTOM_SCHEME,
  buildAndroidAppLinkIntentUrl,
  buildInigoCustomSchemeUrl,
  detectInAppBrowser,
  resolveOpenInAppHref,
} from './openInApp';

const SESSION_HTTPS = 'https://inigo.now/guided-session/morning-meditation-1';

const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

const IOS_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const INSTAGRAM_IOS_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 356.0.0.24.89 (iPhone15,2; iOS 18_1; en_US; en; scale=3.00; 1179x2556; 653392813)';

const RECIPE_HTTPS = 'https://inigo.now/recipe/8';

describe('buildAndroidAppLinkIntentUrl', () => {
  it('targets https App Link host/path with package and Play fallback', () => {
    const intent = buildAndroidAppLinkIntentUrl(SESSION_HTTPS);

    assert.equal(
      intent,
      `intent://inigo.now/guided-session/morning-meditation-1#Intent;scheme=https;package=${ANDROID_APP_PACKAGE};S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL)};end`,
    );
  });

  it('preserves query string and allows a custom fallback', () => {
    const intent = buildAndroidAppLinkIntentUrl(
      'https://inigo.now/guided-session/abc?ref=wa',
      'https://example.com/fallback',
    );

    assert.match(intent, /^intent:\/\/inigo\.now\/guided-session\/abc\?ref=wa#Intent;/);
    assert.match(intent, /S\.browser_fallback_url=https%3A%2F%2Fexample\.com%2Ffallback;end$/);
  });
});

describe('buildInigoCustomSchemeUrl', () => {
  it('builds from a site path', () => {
    assert.equal(
      buildInigoCustomSchemeUrl('/guided-session/abc'),
      `${APP_CUSTOM_SCHEME}://guided-session/abc`,
    );
  });

  it('builds from an https URL', () => {
    assert.equal(
      buildInigoCustomSchemeUrl(SESSION_HTTPS),
      `${APP_CUSTOM_SCHEME}://guided-session/morning-meditation-1`,
    );
  });
});

describe('resolveOpenInAppHref', () => {
  it('returns an Intent URL on Android', () => {
    const href = resolveOpenInAppHref(SESSION_HTTPS, ANDROID_UA);
    assert.ok(href.startsWith('intent://'));
    assert.match(href, new RegExp(`package=${ANDROID_APP_PACKAGE}`));
  });

  it('uses the inigo:// scheme on iOS, where a same-domain https tap never opens the app', () => {
    assert.equal(
      resolveOpenInAppHref(SESSION_HTTPS, IOS_UA),
      `${APP_CUSTOM_SCHEME}://guided-session/morning-meditation-1`,
    );
    assert.equal(resolveOpenInAppHref(RECIPE_HTTPS, INSTAGRAM_IOS_UA), 'inigo://recipe/8');
    assert.equal(resolveOpenInAppHref('https://inigo.now/challenge/1', IOS_UA), 'inigo://challenge/1');
  });

  it('keeps https for desktop / unknown agents', () => {
    assert.equal(resolveOpenInAppHref(SESSION_HTTPS, null), SESSION_HTTPS);
    assert.equal(
      resolveOpenInAppHref(
        SESSION_HTTPS,
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
      ),
      SESSION_HTTPS,
    );
  });
});

describe('detectInAppBrowser', () => {
  it('recognizes the Instagram iOS browser', () => {
    assert.equal(detectInAppBrowser(INSTAGRAM_IOS_UA), 'instagram');
  });

  it('recognizes the Facebook iOS browser', () => {
    assert.equal(
      detectInAppBrowser(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/450.0.0.38.108;FBBV/123]',
      ),
      'facebook',
    );
  });

  it('returns null for Safari, Chrome and missing agents', () => {
    assert.equal(detectInAppBrowser(IOS_UA), null);
    assert.equal(detectInAppBrowser(ANDROID_UA), null);
    assert.equal(detectInAppBrowser(null), null);
  });
});

describe('share routes reach the store client contract', () => {
  // Client paths in the 3.0.25 / 3.0.26 linking config (prefixes https://inigo.now and inigo://).
  const ROUTES: Array<{ https: string; scheme: string; androidPath: string }> = [
    { https: 'https://inigo.now/recipe/8', scheme: 'inigo://recipe/8', androidPath: 'inigo.now/recipe/8' },
    { https: 'https://inigo.now/challenge/1', scheme: 'inigo://challenge/1', androidPath: 'inigo.now/challenge/1' },
    {
      https: 'https://inigo.now/guided-session/morning-meditation-1',
      scheme: 'inigo://guided-session/morning-meditation-1',
      androidPath: 'inigo.now/guided-session/morning-meditation-1',
    },
    { https: 'https://inigo.now/guided-session/42', scheme: 'inigo://guided-session/42', androidPath: 'inigo.now/guided-session/42' },
    {
      https: 'https://inigo.now/personal-sequence/5',
      scheme: 'inigo://personal-sequence/5',
      androidPath: 'inigo.now/personal-sequence/5',
    },
    { https: 'https://inigo.now/s/1', scheme: 'inigo://s/1', androidPath: 'inigo.now/s/1' },
    { https: 'https://inigo.now/event/2', scheme: 'inigo://event/2', androidPath: 'inigo.now/event/2' },
    { https: 'https://inigo.now/m/4', scheme: 'inigo://m/4', androidPath: 'inigo.now/m/4' },
    { https: 'https://inigo.now/i/AbC123', scheme: 'inigo://i/AbC123', androidPath: 'inigo.now/i/AbC123' },
  ];

  for (const route of ROUTES) {
    it(`keeps path and id for ${route.https}`, () => {
      assert.equal(resolveOpenInAppHref(route.https, IOS_UA), route.scheme);
      assert.equal(resolveOpenInAppHref(route.https, INSTAGRAM_IOS_UA), route.scheme);
      const intent = resolveOpenInAppHref(route.https, ANDROID_UA);
      assert.ok(intent.startsWith(`intent://${route.androidPath}#Intent;scheme=https;package=${ANDROID_APP_PACKAGE};`), intent);
      assert.equal(resolveOpenInAppHref(route.https, null), route.https);
    });
  }

  it('never targets the page it is on for iPhone or Android', () => {
    for (const route of ROUTES) {
      assert.notEqual(resolveOpenInAppHref(route.https, IOS_UA), route.https);
      assert.notEqual(resolveOpenInAppHref(route.https, ANDROID_UA), route.https);
    }
  });

  it('keeps query parameters on both platforms', () => {
    assert.equal(resolveOpenInAppHref('https://inigo.now/i/AbC123?src=ig', IOS_UA), 'inigo://i/AbC123?src=ig');
    assert.match(resolveOpenInAppHref('https://inigo.now/i/AbC123?src=ig', ANDROID_UA), /^intent:\/\/inigo\.now\/i\/AbC123\?src=ig#Intent;/);
  });
});
