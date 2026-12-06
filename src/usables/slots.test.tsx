import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Slots as TextSlots, defaults as textDefaults } from './text/Text.tsx';
import { Slots as TimerSlots, defaults as timerDefaults } from './timer/Timer.tsx';

const html = (node) => renderToStaticMarkup(<div>{node}</div>);

describe('text slots', () => {
  it('turns \\n in the headline into <br>', () => {
    const s = TextSlots({ slice: { ...textDefaults, headline: "Gleich\ngeht's los" } });
    expect(html(s.headline)).toContain('Gleich<br/>');
    expect(html(s.headline)).toContain('los');
  });
  it('renders a single line without <br>', () => {
    const s = TextSlots({ slice: { ...textDefaults, headline: 'Danke' } });
    expect(html(s.headline)).not.toContain('<br');
  });
  it('survives trailing and double newlines', () => {
    const s = TextSlots({ slice: { ...textDefaults, headline: 'a\n\nb\n' } });
    expect(html(s.headline).match(/<br\/>/g)).toHaveLength(3);
  });
  it('exposes kicker and note', () => {
    const s = TextSlots({ slice: { ...textDefaults, kicker: 'Pause', note: 'hi' } });
    expect(s.kicker).toBe('Pause');
    expect(s.note).toBe('hi');
  });
});

describe('timer slot', () => {
  const row = (slice) => html(TimerSlots({ scene: 's', slice: { ...timerDefaults, ...slice } }).timer);
  it('shows doneText and doneNote when seconds is 0', () => {
    const out = row({ seconds: 0 });
    expect(out).toContain('LIVE');
    expect(out).toContain('jeden Moment!');
  });
  it('still renders a non-empty chip when doneText is empty', () => {
    expect(row({ seconds: 0, doneText: '' })).toContain('LIVE');
  });
  it('shows mm:ss and the running note while counting down', () => {
    const out = row({ seconds: 300 });
    expect(out).toContain('05:00');
    expect(out).toContain('Snacks holen!');
  });
});
