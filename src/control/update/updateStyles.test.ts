import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../wizard/wizard.css', import.meta.url)), 'utf8');

describe('update check styles', () => {
  it('spins the spinner and stops it for reduced motion, scoped under .wiz', () => {
    expect(css).toMatch(/\.wiz \.spin\s*\{[^}]*animation:[^}]*infinite/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\.wiz \.spin\s*\{[^}]*animation:\s*none/);
  });
  it('pads every row of the problem card, not only the bad ones, and keeps fix links 44px', () => {
    expect(css).toMatch(/\.wiz \.card\.bads \.row\s*\{[^}]*padding:\s*16px 24px/);
    expect(css).toMatch(/\.wiz \.btn\.fixbtn\s*\{[^}]*min-height:\s*44px/);
  });
  it('loads panel.css itself: it holds the body reset and dark background, without it a direct load of /control/update/ shows a white frame', () => {
    const app = readFileSync(fileURLToPath(new URL('./UpdateApp.tsx', import.meta.url)), 'utf8');
    expect(app).toMatch(/import '\.\.\/ui\/panel\.css';/);
  });
});
