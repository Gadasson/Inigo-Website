import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('Studio branding navigation', () => {
  it('makes both sidebar and mobile branding links return to Studio home', () => {
    const sidebar = readFileSync(join(process.cwd(), 'src/components/studio/StudioSidebar.tsx'), 'utf8');
    const layout = readFileSync(join(process.cwd(), 'src/components/studio/StudioWorkspaceLayout.tsx'), 'utf8');
    assert.match(sidebar, /<Link href="\/studio"[^>]*aria-label=\{t\('nav\.studioHome'\)\}/);
    assert.match(layout, /<Link href="\/studio"[^>]*aria-label=\{t\('nav\.studioHome'\)\}/);
    assert.match(sidebar, /onClick=\{onToggleCollapsed\}/);
    assert.match(sidebar, /studio-nav__brand-link/);
  });

  it('keeps navigation links under the shared unsaved-changes guard', () => {
    const layout = readFileSync(join(process.cwd(), 'src/components/studio/StudioWorkspaceLayout.tsx'), 'utf8');
    assert.match(layout, /confirmStudioNavigation\(t\('nav\.unsavedLeaveConfirm'\)\)/);
  });
});
