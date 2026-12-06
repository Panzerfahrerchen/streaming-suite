import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { toUserList, fromUserList, addUsers } from './setup/hiddenUsers.ts';
import TwitchCard from './setup/TwitchCard.tsx';
import ObsCard from './setup/ObsCard.tsx';
import ChatSetupCard from './setup/ChatSetupCard.tsx';
import LookCard from './setup/LookCard.tsx';
import StingerCard, { standIn } from './setup/StingerCard.tsx';
import { SetupView, redirectOldAnchor } from './Setup.tsx';
import { LookView } from './Look.tsx';
import { StingerView } from './Stinger.tsx';

describe('hidden users', () => {
  it('reads the stored comma string and the array form the same way', () => {
    expect(toUserList('nightbot, streamelements')).toEqual(['nightbot', 'streamelements']);
    expect(toUserList(['nightbot', 'streamelements'])).toEqual(['nightbot', 'streamelements']);
    expect(toUserList('')).toEqual([]);
    expect(toUserList(undefined)).toEqual([]);
  });
  it('saves as a comma string, which the server filter reads', () => {
    expect(fromUserList(['a', 'b'])).toBe('a, b');
    expect(fromUserList([])).toBe('');
  });
  it('adds names split on commas, ignoring blanks and case-insensitive duplicates', () => {
    expect(addUsers(['a'], 'B, a,, c')).toEqual(['a', 'B', 'c']);
  });
});

const twitch = (over = {}) => ({
  status: { state: 'setup', login: null, scopes: [] }, eventsub: { state: 'off', since: null, lastEventAt: null },
  config: { clientId: 'cid', redirectUri: 'http://localhost:4000/auth/twitch/callback', scopes: [] },
  hasSecret: false, defaults: { alerts: {}, commands: {} }, loaded: true, refresh: () => {}, ...over
});

describe('TwitchCard', () => {
  it('shows two numbered steps with step 1 disabled while the secret field is empty, and step 2 locked', () => {
    const html = renderToStaticMarkup(<TwitchCard twitch={twitch()} />);
    expect(html).toContain('Client Secret');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Secret speichern/);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Bei Twitch verbinden/);
    expect(html).toContain('Client ID');
    expect(html).not.toContain('Client ID ändern');
    expect(html).toContain('http://localhost:4000/auth/twitch/callback');
    expect(html).toContain('card warn');
  });
  it('unlocks step 2 once a secret is saved', () => {
    const html = renderToStaticMarkup(<TwitchCard twitch={twitch({ hasSecret: true })} />);
    expect(html).toContain('href="/auth/twitch/start"');
  });
  it('connected: shows the account, scopes and disconnect, no warning border', () => {
    const html = renderToStaticMarkup(<TwitchCard twitch={twitch({ hasSecret: true, status: { state: 'connected', login: 'moritz', scopes: ['chat:read'] } })} />);
    expect(html).toContain('Verbunden als moritz');
    expect(html).toContain('chat:read');
    expect(html).toContain('Trennen');
    expect(html).not.toContain('card warn');
  });
});

describe('ObsCard', () => {
  const connected = { state: 'connected', hasPassword: true, config: { host: '127.0.0.1', port: 4455, source: 'Cam' } };
  it('is collapsed by default with a summary line and the two actions', () => {
    const html = renderToStaticMarkup(<ObsCard info={connected} refresh={() => {}} />);
    expect(html).toContain('127.0.0.1:4455');
    expect(html).toContain('Kamera-Quelle „Cam“');
    expect(html).toContain('Kamera jetzt platzieren');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('Speichern &amp; verbinden');
  });
  it('expanded shows the fields and the saved-password placeholder', () => {
    const html = renderToStaticMarkup(<ObsCard info={connected} refresh={() => {}} initialOpen />);
    expect(html).toContain('gespeichert – leer lassen zum Behalten');
    expect(html).toContain('Speichern &amp; verbinden');
    expect(html).toContain('Schritt für Schritt');
  });
});

describe('ChatSetupCard', () => {
  const chat = { channel: 'foo', maxMessages: 20, lifetimeSeconds: 0, hideCommands: true, hiddenUsers: '', maxLength: 300 };
  it('shows the logged-in channel read-only, with the reason, instead of an editable field', () => {
    const html = renderToStaticMarkup(<ChatSetupCard settings={chat} lockedChannel="examplechannel" />);
    const field = html.match(/<input[^>]*value="examplechannel"[^>]*>/)[0];
    expect(field).toMatch(/readonly/i);
    expect(html).not.toContain('value="foo"');
    expect(html).toContain('Vom Twitch-Login vorgegeben');
  });
  it('keeps the channel editable without a login', () => {
    const html = renderToStaticMarkup(<ChatSetupCard settings={chat} lockedChannel={null} />);
    const field = html.match(/<input[^>]*value="foo"[^>]*>/)[0];
    expect(field).not.toMatch(/readonly/i);
    expect(html).not.toContain('Vom Twitch-Login vorgegeben');
  });
  it('has the three setting fields, the commands checkbox and hidden-user chips with remove buttons', () => {
    const html = renderToStaticMarkup(<ChatSetupCard settings={{ channel: 'foo', maxMessages: 20, lifetimeSeconds: 0, hideCommands: true, hiddenUsers: 'nightbot, fossabot', maxLength: 300 }} />);
    expect(html).toContain('Kanal');
    expect(html).toContain('Max. Nachrichten');
    expect(html).toContain('Lebensdauer in Sekunden');
    expect(html).toContain('!Befehle im Overlay ausblenden');
    expect(html).toContain('aria-label="nightbot entfernen"');
    expect(html).toContain('aria-label="fossabot entfernen"');
  });
});

describe('LookCard', () => {
  const html = (global, open = false) => renderToStaticMarkup(<LookCard global={global} open={open} onToggle={() => {}} />);
  it('shows the stored resolution, both colours by name, the ground and the logo state', () => {
    const out = html({ resolution: { label: '1440p', width: 2560, height: 1440 }, mainColor: '#A994E0', accentColor: '#F5CF6B', ground: 'light' });
    expect(out).toContain('1440p');
    expect(out).toContain('Haupt: Flieder');
    expect(out).toContain('Akzent: Sonne');
    expect(out).toContain('Hell');
    expect(out).toContain('Kein Logo');
  });
  it('shows the defaults for missing or invalid values, and a custom colour as its hex', () => {
    const out = html({ mainColor: 'nope', accentColor: '#123456', ground: 'sepia' });
    expect(out).toContain('Haupt: Messing');
    expect(out).toContain('Akzent: #123456');
    expect(out).toContain('Dunkel');
    expect(out).toContain('1080p');
  });
  it('says so when a logo is set, and offers Ändern / Schließen', () => {
    expect(html({ logo: { file: 'logo-1.png' } })).toContain('Logo gesetzt');
    expect(html({})).toContain('>Ändern<');
    expect(html({}, true)).toContain('>Schließen<');
  });
  it('has no host field for scene links: the tool is only reachable on its own computer', () => {
    const out = html({});
    expect(out).not.toContain('Host für kopierte Szenen-Links');
    expect(out).not.toContain('Vorsicht beim Ändern.');
  });
});

describe('StingerCard', () => {
  it('switches the stand-in scene at the cut point', () => {
    expect(standIn(100, 380)).toBe('A');
    expect(standIn(380, 380)).toBe('B');
  });
  it('shows the OBS steps in a details box', () => {
    const html = renderToStaticMarkup(<StingerCard />);
    expect(html).toContain('In OBS einrichten');
    expect(html).toContain('Vorschau abspielen');
  });
});

describe('SetupView', () => {
  it('puts the Twitch card first while not connected, with the anchors', () => {
    const html = renderToStaticMarkup(<SetupView twitch={twitch()} obs={{ state: 'offline' }} refreshObs={() => {}} globals={{}} />);
    expect(html.indexOf('id="twitch"')).toBeGreaterThan(-1);
    expect(html.indexOf('id="twitch"')).toBeLessThan(html.indexOf('id="obs"'));
    expect(html).toContain('id="chat"');
    expect(html).toMatch(/<p class="crumb"[^>]*>Einrichtung<\/p><h1>Verbindungen<\/h1>/);
    expect(html).not.toContain('id="look"');
  });
  it('draws no cards until the Twitch status is known, because their order depends on it', () => {
    const html = renderToStaticMarkup(<SetupView twitch={twitch()} obs={{ state: 'offline' }} refreshObs={() => {}} globals={{}} ready={false} />);
    expect(html).toMatch(/<p class="crumb"[^>]*>Einrichtung<\/p><h1>Verbindungen<\/h1>/);
    expect(html).toContain('aria-busy="true"');
    for (const id of ['twitch', 'obs', 'chat']) expect(html).not.toContain('id="' + id + '"');
  });
  it('moves the Twitch card below OBS once connected', () => {
    const html = renderToStaticMarkup(<SetupView twitch={twitch({ hasSecret: true, status: { state: 'connected', login: 'm', scopes: [] } })} obs={{ state: 'offline' }} refreshObs={() => {}} globals={{}} />);
    expect(html.indexOf('id="obs"')).toBeLessThan(html.indexOf('id="twitch"'));
  });
});

describe('Einrichtung sub pages', () => {
  it('Ausgabe & Look has its own h1 and the look card', () => {
    const html = renderToStaticMarkup(<LookView globals={{}} />);
    expect(html).toMatch(/<p class="crumb"[^>]*>Einrichtung<\/p><h1>Ausgabe &amp; Look<\/h1>/);
    expect(html).toContain('1080p');
  });
  it('Stinger has its own h1 and the stinger card', () => {
    const html = renderToStaticMarkup(<StingerView />);
    expect(html).toMatch(/<p class="crumb"[^>]*>Einrichtung<\/p><h1>Stinger-Übergang<\/h1>/);
  });
});

describe('old anchor links', () => {
  it.each([['#look', '/control/setup/look/'], ['#stinger', '/control/setup/stinger/']])('%s is replaced by %s', (hash, to) => {
    const calls = [];
    redirectOldAnchor(hash, (...a) => calls.push(a));
    expect(calls).toEqual([[to, true]]);
  });
  it.each(['', '#twitch', '#obs', '#verbindungen'])('%j stays on Verbindungen', (hash) => {
    const calls = [];
    redirectOldAnchor(hash, (...a) => calls.push(a));
    expect(calls).toEqual([]);
  });
});
