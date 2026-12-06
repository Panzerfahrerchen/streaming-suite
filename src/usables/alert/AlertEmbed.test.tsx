// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { AlertEmbed } from './AlertEmbed.tsx';
import { embedBox } from '../../scenes/layouts/alertPlacement.ts';
import type { AlertPlacement } from '../../../shared/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root; let el: HTMLDivElement;
const render = (placement: AlertPlacement) => act(async () => { root.render(<AlertEmbed slot="full" rev={2} placement={placement} size={100} />); });
const frame = () => el.querySelector('iframe') as HTMLIFrameElement;

beforeEach(async () => {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await render('top-left');
});
afterEach(() => { act(() => root.unmount()); el.remove(); });

describe('AlertEmbed', () => {
  it('a changed spot only changes the style, the same iframe keeps its src (no reload)', async () => {
    const node = frame();
    const src = node.getAttribute('src');
    expect(src).toBe('/api/alerts/embed/full/frame?rev=2');
    expect(node.style.width).toBe('960px');
    await render('bottom-right');
    expect(frame()).toBe(node);
    expect(node.getAttribute('src')).toBe(src);
    expect(node.style.left).toBe(embedBox('bottom-right', 100).left + 'px');
    expect(node.style.width).toBe('1120px');
    expect(node.style.height).toBe('600px');
  });
  it('is a plain click-through frame without sandbox', () => {
    expect(frame().hasAttribute('sandbox')).toBe(false);
    expect(frame().style.pointerEvents).toBe('none');
  });
});
