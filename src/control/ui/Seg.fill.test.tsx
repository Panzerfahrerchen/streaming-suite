import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Seg } from './ui.tsx';
import PlacementCard from '../screens/alerts/PlacementCard.tsx';
import SourceCard from '../screens/alerts/SourceCard.tsx';

const options = [{ value: '100', label: '100 %' }, { value: '75', label: '75 %' }, { value: '50', label: '50 %' }];
const noop = () => Promise.resolve('ok' as const);

describe('Seg fill', () => {
  it('keeps its natural width by default and spreads the options evenly with fill', () => {
    expect(renderToStaticMarkup(<Seg label="x" value="100" options={options} onChange={() => {}} />)).toContain('class="seg"');
    expect(renderToStaticMarkup(<Seg label="x" value="100" options={options} onChange={() => {}} fill />)).toContain('class="seg fill"');
  });
  it('the stylesheet gives every option of a filled Seg the same share of the width', () => {
    const css = readFileSync(new URL('./panel.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.seg\.fill \{[^}]*display: flex/);
    expect(css).toMatch(/\.seg\.fill button \{[^}]*flex: 1 1 0/);
  });
  it('the two switches that span a card use it: the size choice and the alert source', () => {
    expect(renderToStaticMarkup(<PlacementCard placement="top-left" size={100} hasEmbed />)).toContain('class="seg fill"');
    expect(renderToStaticMarkup(<SourceCard source="native" info={null} hasEmbed={false} onSave={noop} onRemove={noop} />)).toContain('class="seg fill"');
  });
});
