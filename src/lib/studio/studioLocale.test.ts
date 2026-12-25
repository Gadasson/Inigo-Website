import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_STUDIO_LOCALE,
  isStudioLocale,
  parseStudioLocale,
  resolveStudioSsrLocale,
  studioLocaleCookieHeader,
} from '@/lib/studio/studioLocale';

describe('studio locale SSR helpers', () => {
  it('accepts only en and he', () => {
    assert.equal(isStudioLocale('en'), true);
    assert.equal(isStudioLocale('he'), true);
    assert.equal(isStudioLocale('fr'), false);
    assert.equal(parseStudioLocale('he'), 'he');
    assert.equal(parseStudioLocale(''), null);
  });

  it('uses the cookie locale for SSR and falls back to English', () => {
    assert.equal(resolveStudioSsrLocale('he'), 'he');
    assert.equal(resolveStudioSsrLocale('en'), 'en');
    assert.equal(resolveStudioSsrLocale(undefined), DEFAULT_STUDIO_LOCALE);
    assert.equal(resolveStudioSsrLocale('iw'), DEFAULT_STUDIO_LOCALE);
  });

  it('writes a path-scoped locale cookie', () => {
    assert.match(studioLocaleCookieHeader('he'), /^inigo-studio-locale=he;/);
    assert.match(studioLocaleCookieHeader('he'), /path=\//);
  });
});
