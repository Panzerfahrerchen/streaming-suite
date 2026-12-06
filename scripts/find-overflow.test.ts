// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { findOverflow } from './find-overflow.ts';

const size = (el: Element, scrollWidth: number, clientWidth: number) => {
  Object.defineProperty(el, 'scrollWidth', { configurable: true, value: scrollWidth });
  Object.defineProperty(el, 'clientWidth', { configurable: true, value: clientWidth });
};

describe('findOverflow', () => {
  it('finds nothing in a plain document', () => {
    document.body.innerHTML = '<main><p>hi</p></main>';
    expect(findOverflow(document)).toEqual([]);
  });
  it('names the page when it is wider than the window', () => {
    document.body.innerHTML = '<main></main>';
    size(document.documentElement, 500, 320);
    expect(findOverflow(document)).toEqual(['html']);
    size(document.documentElement, 320, 320);
  });
  it('names an element that scrolls sideways, with its classes', () => {
    document.body.innerHTML = '<div class="card scroll" style="overflow-x: auto"></div><div class="fine" style="overflow-x: auto"></div>';
    size(document.querySelector('.card')!, 700, 300);
    size(document.querySelector('.fine')!, 300, 300);
    expect(findOverflow(document)).toEqual(['div.card.scroll']);
  });
  it('ignores an element that is wider inside but does not scroll (overflow visible)', () => {
    document.body.innerHTML = '<div class="x"></div>';
    size(document.querySelector('.x')!, 700, 300);
    expect(findOverflow(document)).toEqual([]);
  });
});
