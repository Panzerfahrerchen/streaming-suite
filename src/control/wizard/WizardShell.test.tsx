// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import WizardShell from './WizardShell.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let el;
async function mount(props) {
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(<WizardShell {...props}><p>inhalt</p></WizardShell>); });
}
afterEach(() => { if (root) act(() => root.unmount()); if (el) el.remove(); root = null; el = null; });
const btn = (t) => [...el.querySelectorAll('button')].find((b) => b.textContent.includes(t));

describe('WizardShell', () => {
  it('marks only the current stepper item and checks done steps', async () => {
    await mount({ step: 2 });
    const cur = el.querySelectorAll('[aria-current="step"]');
    expect(cur).toHaveLength(1);
    expect(cur[0].textContent).toContain('OBS');
    const first = el.querySelector('.stepper li.stp');
    expect(first.querySelector('svg')).not.toBeNull();
    expect([...el.querySelectorAll('.stepper li.stp')].map((l) => l.textContent!.replace(/^\d/, ''))).toEqual(['Twitch', 'OBS', 'Ausgabe & Look', 'Alerts']);
  });
  it('shows the close button only on steps 1-4', async () => {
    await mount({ step: null });
    expect(btn('Assistent schließen')).toBeUndefined();
    expect(el.querySelector('.stepper')).toBeNull();
    act(() => root.unmount()); el.remove();
    for (const s of [1, 2, 3, 4]) {
      await mount({ step: s, onClose: vi.fn() });
      expect(btn('Assistent schließen')).toBeDefined();
      act(() => root.unmount()); el.remove();
    }
    root = null; el = null;
  });
  it('close calls onClose', async () => {
    const onClose = vi.fn();
    await mount({ step: 1, onClose });
    act(() => btn('Assistent schließen').click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('renders a disabled Weiter with its title, and a Zurück', async () => {
    const back = vi.fn();
    await mount({ step: 1, back: { label: 'Zurück', onClick: back }, next: { label: 'Weiter', onClick: vi.fn(), disabled: true, title: 'Erst mit Twitch anmelden' } });
    expect(btn('Weiter').disabled).toBe(true);
    expect(btn('Weiter').title).toBe('Erst mit Twitch anmelden');
    act(() => btn('Zurück').click());
    expect(back).toHaveBeenCalled();
  });
  it('uses a custom subtitle', async () => {
    await mount({ step: null, subtitle: 'Update' });
    expect(el.textContent).toContain('Update');
  });
});
