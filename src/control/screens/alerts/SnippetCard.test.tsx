// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import SnippetCard from './SnippetCard.tsx';
import { snippetTexts, DEFAULT_ALERT_TEXTS } from './snippetTexts.ts';
import { streamlabsCss, streamelementsCss, snippetInputs, STREAMLABS_VERIFIED } from './snippets.ts';
import { resolveLook } from '../../../theme/look.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root; let el: HTMLDivElement; let writeText: ReturnType<typeof vi.fn>;
beforeEach(async () => {
  writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root.render(<SnippetCard />); });
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

const badge = (name: string) => block(name).querySelector('.badge') as HTMLElement;
const block = (name: string) => [...el.querySelectorAll('section')].find((s) => s.querySelector('h4')?.textContent === name) as HTMLElement;

describe('SnippetCard', () => {
  it('has the heading and one block per service with its css', () => {
    expect(el.textContent).toContain('Theme für deinen Alert-Anbieter');
    expect((block('Streamlabs').querySelector('textarea') as HTMLTextAreaElement).value).toBe(streamlabsCss({ label: 'Neuer Follower', note: 'danke!' }));
    expect((block('StreamElements').querySelector('textarea') as HTMLTextAreaElement).value).toBe(streamelementsCss());
    expect(block('Streamlabs').querySelector('textarea')?.readOnly).toBe(true);
  });
  it('flags StreamElements as untested and Streamlabs per the verified constant, in a badge', () => {
    expect(badge('StreamElements').textContent).toBe('nicht getestet: nur Streamlabs wurde bisher geprüft');
    expect(badge('Streamlabs').textContent).toBe(STREAMLABS_VERIFIED ? 'getestet' : 'noch nicht im Editor bestätigt');
  });
  it('shows getestet for Streamlabs only when verified', async () => {
    await act(async () => { root.render(<SnippetCard streamlabsVerified />); });
    expect(badge('Streamlabs').textContent).toBe('getestet');
    await act(async () => { root.render(<SnippetCard streamlabsVerified={false} />); });
    expect(badge('Streamlabs').textContent).toBe('noch nicht im Editor bestätigt');
  });
  it('keeps the setup help in native details that are closed by default', () => {
    for (const name of ['Streamlabs', 'StreamElements']) {
      const d = block(name).querySelector('details') as HTMLDetailsElement;
      expect(d).not.toBeNull();
      expect(d.open).toBe(false);
      expect(d.querySelector('summary')).not.toBeNull();
    }
    expect(block('Streamlabs').querySelector('summary')?.textContent).toBe('So richtest du es ein');
  });
  it('Streamlabs: a short numbered list of five steps inside the details, and no old paragraphs or tips', () => {
    const b = block('Streamlabs');
    const steps = [...b.querySelectorAll('details ol li')].map((li) => li.textContent);
    expect(steps).toEqual([
      'Unten den Alert-Typ wählen und die Box kopieren.',
      'In Streamlabs: Alert Box, Alert-Typ öffnen, „Custom HTML/CSS“ aktivieren, Reiter CSS: das CSS ganz oben einfügen (die @import-Zeile muss die erste sein, sonst laden die Schriften nicht).',
      'Message Template: nur {name} (bei Spenden: {name} · {amount}).',
      'Text Animation: Keine, Alert Animation: Fade In und Fade Out. Layout, Position, Bild und Font Settings sind egal, das CSS übernimmt sie.',
      'Das für jeden Alert-Typ einmal wiederholen.',
    ]);
    expect(b.textContent).not.toContain('Im Editor außerdem einstellen');
  });
  it('StreamElements: one line inside its details, the @import must be first', () => {
    const d = block('StreamElements').querySelector('details') as HTMLDetailsElement;
    expect(d.textContent).toContain('StreamElements: Overlay, Alertbox, Alert-Typ öffnen, „Enable custom CSS“ aktivieren und das CSS ganz oben einfügen (die @import-Zeile muss die erste sein).');
    expect(d.querySelector('ol')).toBeNull();
  });
  it('shows the Subscription variation note for Sub, Resub, Sub-Bomb and Sub-Geschenk only', async () => {
    const b = block('Streamlabs');
    const select = b.querySelector('select') as HTMLSelectElement;
    for (const k of ['follow', 'cheer', 'raid', 'donation']) {
      await act(async () => { setValue(select, k); });
      expect(b.textContent).not.toContain('Subscription');
    }
    await act(async () => { setValue(select, 'sub'); });
    expect(b.textContent).toContain('Streamlabs: Alert-Typ „Subscription“.');
    for (const [k, v] of [['resub', 'Resub'], ['giftbomb', 'Sub-Bomb'], ['gift', 'Sub-Geschenk']]) {
      await act(async () => { setValue(select, k!); });
      expect(b.textContent).toContain(`Streamlabs: Alert-Typ „Subscription“, Variation „${v}“.`);
    }
  });
  it('Kopieren writes the css to the clipboard', async () => {
    const btn = [...block('StreamElements').querySelectorAll('button')].find((b) => b.textContent?.includes('Kopieren')) as HTMLButtonElement;
    await act(async () => { btn.click(); });
    expect(writeText).toHaveBeenCalledWith(streamelementsCss());
  });
  it('Streamlabs: the type select shows that type\'s stored texts read-only and the css follows; no text inputs', async () => {
    const b = block('Streamlabs');
    const select = b.querySelector('select[aria-label="Alert-Typ"]') as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(['Follow', 'Sub', 'Resub', 'Sub-Bomb', 'Sub-Geschenk', 'Bits', 'Raid', 'Spende']);
    expect(b.querySelectorAll('input')).toHaveLength(0);
    expect(b.textContent).toContain('Zeile: Neuer Follower · Notiz: danke!');
    await act(async () => { setValue(select, 'resub'); });
    expect(b.textContent).toContain('Zeile: Resub · Notiz: danke fürs Bleiben!');
    const area = b.querySelector('textarea') as HTMLTextAreaElement;
    expect(area.value).toBe(streamlabsCss({ label: 'Resub', note: 'danke fürs Bleiben!' }));
    const btn = [...b.querySelectorAll('button')].find((x) => x.textContent?.includes('Kopieren')) as HTMLButtonElement;
    await act(async () => { btn.click(); });
    expect(writeText).toHaveBeenCalledWith(streamlabsCss({ label: 'Resub', note: 'danke fürs Bleiben!' }));
  });
  it('links to the Alerts screen for the texts, except for Spende which has a fixed preset', async () => {
    const b = block('Streamlabs');
    const link = [...b.querySelectorAll('a')].find((a) => a.textContent === 'Texte in den Alerts bearbeiten');
    expect(link?.getAttribute('href')).toBe('/control/alerts/');
    await act(async () => { setValue(b.querySelector('select') as HTMLSelectElement, 'donation'); });
    expect(b.textContent).toContain('Zeile: Spende · Notiz: danke!');
    expect(b.textContent).not.toContain('Texte in den Alerts bearbeiten');
  });
  it('Streamlabs has a single copy box: no JS tab script anymore', () => {
    const b = block('Streamlabs');
    expect(b.querySelectorAll('textarea')).toHaveLength(1);
    expect(b.textContent).not.toContain('Reiter JS');
    expect(block('StreamElements').querySelectorAll('textarea')).toHaveLength(1);
  });
  it('the code boxes and the type select use the panel input look', () => {
    const b = block('Streamlabs');
    expect(b.querySelector('textarea')?.className).toBe('in mono snip-code');
    expect(b.querySelector('select')?.className).toBe('in');
  });
  it('uses the texts prop when given', async () => {
    const texts = snippetTexts({ ...DEFAULT_ALERT_TEXTS, follow: { label: 'Frisch dabei', note: 'hi' } });
    await act(async () => { root.render(<SnippetCard texts={texts} />); });
    const b = block('Streamlabs');
    expect(b.textContent).toContain('Zeile: Frisch dabei · Notiz: hi');
    expect((b.querySelector('textarea') as HTMLTextAreaElement).value).toBe(streamlabsCss({ label: 'Frisch dabei', note: 'hi' }));
  });
});

function setValue(input: HTMLInputElement | HTMLSelectElement, value: string): void {
  const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

describe('SnippetCard colour notice', () => {
  it('is quiet before the first copy and while the inputs match the last copy', async () => {
    const look = resolveLook({});
    await act(async () => { root.render(<SnippetCard look={look} />); });
    expect(el.querySelector('.snip-changed')).toBeNull();
    await act(async () => { root.render(<SnippetCard look={look} copiedInputs={snippetInputs(look)} />); });
    expect(el.querySelector('.snip-changed')).toBeNull();
  });
  it('warns when colours, ground or fonts differ from the last copy', async () => {
    const copiedWith = snippetInputs(resolveLook({}));
    await act(async () => { root.render(<SnippetCard look={resolveLook({ mainColor: '#A994E0' })} copiedInputs={copiedWith} />); });
    const note = el.querySelector('.snip-changed') as HTMLElement;
    expect(note.textContent).toContain('Farben geändert seit dem letzten Kopieren.');
    expect(note.textContent).toContain('Kopiere es neu und füge es für jeden Alert-Typ wieder ein.');
  });
  it('reports what a copy was made from, for either provider', async () => {
    const look = resolveLook({ ground: 'light' });
    const onCopy = vi.fn();
    await act(async () => { root.render(<SnippetCard look={look} onCopy={onCopy} />); });
    const button = [...block('StreamElements').querySelectorAll('button')].find((b) => b.textContent?.includes('Kopieren')) as HTMLElement;
    await act(async () => { button.click(); });
    expect(onCopy).toHaveBeenCalledWith(snippetInputs(look));
  });
});
