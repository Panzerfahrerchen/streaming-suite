// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import BackgroundCard from './BackgroundCard.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root; let el: HTMLDivElement; let fetchMock: ReturnType<typeof vi.fn>; let clicked: string[];
const json = (ok: boolean, body: unknown) => ({ ok, status: ok ? 200 : 400, json: async () => body });
const patches = () => fetchMock.mock.calls.filter(([u, o]) => u === '/api/state' && o?.method === 'PATCH').map(([, o]) => JSON.parse(o.body));
const option = (name: string) => [...el.querySelectorAll('[role=radio].bg-opt')].find((b) => b.textContent === name) as HTMLElement;
const fileInput = () => el.querySelector('input[type=file]') as HTMLInputElement;

const mount = async (background?: unknown) => {
  await act(async () => { root.render(<BackgroundCard global={background ? { background } : {}} />); });
};
const pickFile = async (file: File) => {
  await act(async () => { Object.defineProperty(fileInput(), 'files', { value: [file], configurable: true }); fileInput().dispatchEvent(new Event('change', { bubbles: true })); });
  await act(async () => {});
};

beforeEach(() => {
  clicked = [];
  fetchMock = vi.fn(async (u: string) => (u.startsWith('/api/brand/upload') ? json(true, { file: 'background-9.webm' }) : json(true, {})));
  vi.stubGlobal('fetch', fetchMock);
  // jsdom opens no dialog: record what the file input was asked to accept when it was clicked
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) { if (this.type === 'file') clicked.push(this.accept); });
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
});
afterEach(() => { act(() => root.unmount()); el.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('BackgroundCard upload', () => {
  it('opens the file dialog at once when Eigenes Bild is chosen and no image exists yet', async () => {
    await mount();
    await act(async () => { option('Eigenes Bild').click(); });
    expect(clicked).toHaveLength(1);
    expect(clicked[0]).toContain('.png');
    expect(clicked[0]).not.toContain('.webm');
    expect(option('Eigenes Bild').getAttribute('aria-checked')).toBe('true'); // selected while it waits for a file
    expect(el.textContent).toContain('Bild wählen'); // and its controls are there, so a cancelled dialog can be reopened
    expect(patches()).toHaveLength(0); // nothing is saved before a file exists
  });

  it('opens the dialog for WebM only on Eigenes Video', async () => {
    await mount();
    await act(async () => { option('Eigenes Video').click(); });
    expect(clicked).toEqual(['.webm,video/webm']);
    expect(el.textContent).toContain('Video wählen');
    expect(el.textContent).toContain('Nur WebM');
  });

  it('lets the user ask again after cancelling the dialog', async () => {
    await mount();
    await act(async () => { option('Eigenes Video').click(); });
    const again = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Video wählen') as HTMLElement;
    await act(async () => { again.click(); });
    expect(clicked).toHaveLength(2);
  });

  it('uploads the chosen file and stores kind, file and veil', async () => {
    await mount();
    await act(async () => { option('Eigenes Video').click(); });
    const file = new File(['x'], 'loop.webm', { type: 'video/webm' });
    await pickFile(file);
    const up = fetchMock.mock.calls.find(([u]) => String(u).startsWith('/api/brand/upload')) as [string, { body: File }];
    expect(up[0]).toBe('/api/brand/upload?kind=background-video&name=loop.webm');
    expect(up[1].body).toBe(file);
    expect(patches().at(-1)).toMatchObject({ keyPath: 'background', value: { kind: 'video', file: 'background-9.webm', veil: 15 } });
  });

  it('shows a notice and stores nothing when the server refuses the file', async () => {
    fetchMock.mockImplementation(async (u: string) => (u.startsWith('/api/brand/upload') ? json(false, { error: 'file type not allowed' }) : json(true, {})));
    await mount();
    await act(async () => { option('Eigenes Bild').click(); });
    await pickFile(new File(['x'], 'bg.svg'));
    expect(el.querySelector('[role=alert]')?.textContent).toContain('PNG, JPG und WebP');
    expect(patches()).toHaveLength(0);
  });

  it('switches at once, without a dialog, when a fitting file is already stored', async () => {
    await mount({ kind: 'color', file: 'background-1.webp', veil: 30 });
    await act(async () => { option('Eigenes Bild').click(); });
    expect(clicked).toHaveLength(0);
    expect(patches().at(-1)).toMatchObject({ value: { kind: 'image', file: 'background-1.webp', veil: 30 } });
  });

  it('asks for a new file when the stored one is the other kind', async () => {
    await mount({ kind: 'video', file: 'background-1.webm' });
    await act(async () => { option('Eigenes Bild').click(); });
    expect(clicked).toHaveLength(1);
  });

  it('plain options never open a dialog', async () => {
    await mount();
    await act(async () => { option('Vorlage · Diagonal').click(); });
    expect(clicked).toHaveLength(0);
    expect(patches().at(-1)).toMatchObject({ value: { kind: 'diagonal' } });
  });
});
