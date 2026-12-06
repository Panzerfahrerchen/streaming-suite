// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SceneEntry } from '../../../../shared/types';
import { setTree } from '../../../state/store.ts';
import { SceneEditor } from '../Scene.tsx';

vi.mock('../alerts/useAlertEmbed.ts', () => ({ useAlertEmbed: () => ({ info: null, save: vi.fn(), remove: vi.fn() }) }));

const scene = (layout: string): SceneEntry => ({ name: layout, url: 'http://localhost:4000/scenes/' + layout + '/', layout, usables: [] }) as unknown as SceneEntry;
const out = (layout: string) => renderToStaticMarkup(<SceneEditor id={layout} scene={scene(layout)} slices={{}} origin="http://localhost:4000" />);

describe('alert scene editor', () => {
  it('shows the source card instead of "Keine bearbeitbaren Teile." and keeps the OBS note', () => {
    setTree({ __global__: { alertSource: 'thirdparty', alertPlacement: 'bottom-right' } });
    const html = out('alert');
    expect(html).toContain('Alert-Quelle');
    expect(html).toContain('Position der Alerts');
    expect(html).not.toContain('Keine bearbeitbaren Teile.');
    expect(html).toContain('OBS-EINSTELLUNG DIESER QUELLE');
    expect(html).toMatch(/aria-checked="true"[^>]*>Unten rechts/);
  });
  it('other scenes are unchanged', () => {
    const html = out('chat');
    expect(html).toContain('Keine bearbeitbaren Teile.');
    expect(html).not.toContain('Alert-Quelle');
  });
});
