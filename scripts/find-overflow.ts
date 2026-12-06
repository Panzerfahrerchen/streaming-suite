// Selectors (tag.class.class) of whatever scrolls sideways. Self-contained: it is also sent into the page as text.
export function findOverflow(doc: Document): string[] {
  const out: string[] = [];
  const root = doc.documentElement;
  if (root.scrollWidth > root.clientWidth) out.push('html');
  const win = doc.defaultView as Window;
  for (const el of Array.from(doc.body.querySelectorAll('*'))) {
    const ox = win.getComputedStyle(el).overflowX;
    if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth) {
      out.push(el.tagName.toLowerCase() + Array.from(el.classList).map((c) => '.' + c).join(''));
    }
  }
  return out;
}
