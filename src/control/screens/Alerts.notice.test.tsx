// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { AlertsPanel } from './Alerts.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root; let el: HTMLDivElement;
async function mount(source?: string) {
  globalThis.fetch = (() => Promise.resolve({ ok: true, json: () => Promise.resolve([]) })) as unknown as typeof fetch;
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root.render(<AlertsPanel stored={undefined} defaults={undefined} connected save={() => Promise.resolve()} source={source} />); });
}
afterEach(() => { act(() => root.unmount()); el.remove(); });

const SUB = 'Ein Eintrag pro Ereignis';
const NOTICE = 'Alerts kommen jetzt vom Drittanbieter';

describe('Alerts screen subheading', () => {
  it('third-party mode: the notice replaces the subheading at the same spot and links to the alert scene', async () => {
    await mount('thirdparty');
    expect(el.textContent).not.toContain(SUB);
    const h1 = el.querySelector('h1')!;
    const notice = h1.nextElementSibling!;
    expect(notice.getAttribute('role')).toBe('note');
    expect(notice.className).toContain('crumb');
    expect(notice.textContent).toContain(NOTICE);
    expect(notice.querySelector('a')!.getAttribute('href')).toBe('/control/scenes/alert/');
    expect(notice.querySelector('a')!.textContent).toBe('Quelle ändern');
    expect(notice.textContent).toContain('Hier bearbeitest du die Texte fürs Theme-CSS; Testen und Ton macht der Drittanbieter.');
    expect(el.querySelectorAll('[role="note"]')).toHaveLength(1);
  });
  it('third-party mode: no source card on the Alerts screen', async () => {
    await mount('thirdparty');
    expect(el.querySelector('[aria-label="Alert-Quelle"]')).toBeNull();
  });
  it('native mode: the normal subheading, no note, no source card', async () => {
    await mount('native');
    const sub = el.querySelector('h1')!.nextElementSibling!;
    expect(sub.textContent).toContain(SUB);
    expect(el.textContent).not.toContain(NOTICE);
    expect(el.querySelectorAll('[role="note"]')).toHaveLength(0);
    expect(el.querySelector('[aria-label="Alert-Quelle"]')).toBeNull();
  });
});
