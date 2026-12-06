// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import ObsCard from './ObsCard.tsx';
import { obsErrorText } from './obsErrors.ts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root; let el;
async function mount(info) {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root.render(<ObsCard info={info} refresh={vi.fn()} />); });
}
afterEach(() => { if (root) act(() => root.unmount()); if (el) el.remove(); root = null; el = null; });

const KEYSTORE = 'Der Schlüsselspeicher ist nicht verfügbar oder gesperrt. Das OBS-Passwort kann nicht gespeichert werden';

describe('OBS keystore message', () => {
  it('maps the 503 keystore unavailable error to German', () => {
    expect(obsErrorText('keystore unavailable')).toBe(KEYSTORE);
  });
  it('shows the keystore message instead of "OBS braucht ein Passwort" while the keystore is unavailable', async () => {
    await mount({ state: 'error', error: 'OBS needs a password', config: { host: 'h', port: 1, source: 's' }, hasPassword: false, secrets: { state: 'unavailable', backend: 'keychain' } });
    expect(el.textContent).toContain(KEYSTORE);
    expect(el.textContent).not.toContain('OBS braucht ein Passwort');
  });
  it('still shows "OBS braucht ein Passwort" when the keystore works', async () => {
    await mount({ state: 'error', error: 'OBS needs a password', config: { host: 'h', port: 1, source: 's' }, hasPassword: false, secrets: { state: 'ready', backend: 'keychain' } });
    expect(el.textContent).toContain('OBS braucht ein Passwort');
  });
});

describe('OBS host', () => {
  it('shows 127.0.0.1 as a read-only field, so it can be copied', async () => {
    await mount({ state: 'offline', config: { host: '127.0.0.1', port: 4455, source: 's' }, hasPassword: false, secrets: { state: 'ready', backend: 'keychain' } });
    await act(async () => { [...el.querySelectorAll('button')].find((b) => b.textContent === 'Bearbeiten').click(); });
    const host = [...el.querySelectorAll('label')].find((l) => l.textContent.startsWith('Host')).querySelector('input');
    expect(host.value).toBe('127.0.0.1');
    expect(host.readOnly).toBe(true);
  });
});

describe('OBS password required', () => {
  it('no longer calls the password optional', async () => {
    await mount2(info(false));
    expect(el.querySelector('input[type="password"]').placeholder).toBe('Passwort aus OBS eintragen');
    expect(el.textContent).not.toContain('falls gesetzt');
    expect(el.textContent).toContain('Authentifizierung');
  });
  const info = (hasPassword) => ({ state: 'offline', config: { host: 'h', port: 1, source: 's' }, hasPassword, secrets: { state: 'ready', backend: 'keychain' } });
  const saveBtn = () => [...el.querySelectorAll('button')].find((b) => b.textContent.includes('Speichern'));
  const type = async (v) => {
    const input = el.querySelector('input[type="password"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    await act(async () => { setter.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })); });
  };
  it('maps the error to German', () => {
    expect(obsErrorText('password required')).toBe('Aus Sicherheitsgründen ist ein Passwort nötig.');
  });
  it('disables save with nothing typed and nothing stored, enables once typed', async () => {
    await mount2(info(false));
    expect(saveBtn().disabled).toBe(true);
    expect(saveBtn().title).toBe('Erst das Passwort eintragen');
    await type('pw');
    expect(saveBtn().disabled).toBe(false);
  });
  it('is enabled with nothing typed when a password is stored', async () => {
    await mount2(info(true));
    expect(saveBtn().disabled).toBe(false);
  });
  async function mount2(i) {
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => { root.render(<ObsCard info={i} refresh={vi.fn()} initialOpen />); });
  }
});
