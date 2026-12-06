import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AlertsPanel } from './Alerts.tsx';

const render = (ready: boolean, source?: string) => renderToStaticMarkup(
  <AlertsPanel stored={{}} defaults={{}} connected={false} save={() => Promise.resolve()} source={source} ready={ready} />
);

describe('Alerts screen before the Twitch data has arrived', () => {
  it('draws only the title: no subheading, no "not connected" banner, no alert rows', () => {
    const html = render(false);
    expect(html).toContain('<h1>Alerts</h1>');
    expect(html).not.toContain('Echte Alerts kommen erst');
    expect(html).not.toContain('Ein Eintrag pro Ereignis');
    expect(html).not.toContain('alist');
    expect(html).toContain('aria-busy="true"');
  });

  it('does not show the third-party notice early either', () => {
    expect(render(false, 'thirdparty')).not.toContain('Alerts kommen jetzt vom Drittanbieter');
  });

  it('draws everything once ready', () => {
    const html = render(true);
    expect(html).toContain('Ein Eintrag pro Ereignis');
    expect(html).toContain('Echte Alerts kommen erst');
    expect(html).toContain('alist');
    expect(html).not.toContain('aria-busy');
  });

  it('shows the notice instead of the subheading in third-party mode once ready', () => {
    const html = render(true, 'thirdparty');
    expect(html).toContain('Alerts kommen jetzt vom Drittanbieter');
    expect(html).not.toContain('Ein Eintrag pro Ereignis');
  });
});
