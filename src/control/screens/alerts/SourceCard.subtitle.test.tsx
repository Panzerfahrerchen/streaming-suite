import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SourceCard from './SourceCard.tsx';
import { SOURCE_HINT } from './AlertSourceFields.tsx';

const noop = () => Promise.resolve('ok' as const);

describe('SourceCard subtitle', () => {
  const html = renderToStaticMarkup(<SourceCard source="native" info={null} hasEmbed={false} onSave={noop} onRemove={noop} />);

  it('explains the two modes in the card subtitle', () => {
    expect(html).toContain('Woher die Alerts kommen.');
    expect(html).toContain(SOURCE_HINT);
  });

  it('shows the explanation only once, not again under the source switch', () => {
    expect(html.split(SOURCE_HINT).length - 1).toBe(1);
  });
});
