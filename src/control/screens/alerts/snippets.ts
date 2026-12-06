import { EMBED_FRAME_W, EMBED_FRAME_H, MARGIN } from '../../../scenes/layouts/alertPlacement.ts';
import { resolveLook, type Look } from '../../../theme/look.ts';

// Theme snippets a streamer pastes into the custom CSS box of a third-party alert box,
// so those alerts look like the built-in card. The colours are the user's own (main, accent, ground, via theme/colors.ts),
// the fonts are fixed (theme/fonts.css).
// The fonts come from Google Fonts because the alert page runs on the provider's server and
// cannot reach this tool's own font files.

// Streamlabs: the selectors and the structure below were taken from the default Custom HTML and CSS tabs of the
// Streamlabs alert box editor (2026-12-05). #alert-box is the full-canvas container, #alert-image-wrap and
// #alert-text-wrap are its two children, #alert-message / #alert-user-message hold the texts.
// Flip to true after the user has approved the look of a Test Alert made with this CSS in the real editor. Until
// then the card must not claim the snippet was tested.
export const STREAMLABS_VERIFIED = false;

export const STREAMLABS_SELECTORS = {
  box: '#alert-box',
  image: '#alert-image-wrap',
  textWrap: '#alert-text-wrap',
  text: '#alert-text',
  message: '#alert-message',
  userMessage: '#alert-user-message',
} as const;

// UNTESTED: taken from the example markup in StreamElements' custom code docs:
// https://docs.streamelements.com/overlays/custom-code-alertboxes
export const STREAMELEMENTS_SELECTORS = {
  box: '#alertbox',
  wrap: '.alertbox-message',
  text: '.alertbox-message-text',
  name: '.alertbox-message-name',
  announcement: '.alertbox-message-announcement',
  message: '.alertbox-message-message',
} as const;

// A CSS @import only works as the very first rule of a stylesheet: the card tells the user to paste the snippet at the top.
const FONT_IMPORT = "@import url('https://fonts.googleapis.com/css2?family=Unbounded:wght@800&family=Caveat+Brush&family=Instrument+Sans:wght@400;700&display=swap');";

const HEAD_FONT = "'Unbounded', system-ui, sans-serif";
const BODY_FONT = "'Instrument Sans', system-ui, sans-serif";
const NOTE_FONT = "'Caveat Brush', cursive";
const BLOCK_W = 96; // the ring block, as in the native card

// What the snippets draw with, from the user's look.
function palette(look: Look) {
  const t = look.theme;
  return { ground: t.ground, text: t.text, line: t.line, main: t.main, mainText: t.mainText, accent: t.accentText, ringsOnMain: t.ringsOnMain };
}
type Palette = ReturnType<typeof palette>;

// A string of everything the snippet draws with: when it differs from the one at the last copy, the card warns.
export function snippetInputs(look: Look): string {
  const p = palette(look);
  return [p.ground, p.text, p.line, p.main, p.mainText, p.accent, p.ringsOnMain, HEAD_FONT, BODY_FONT, NOTE_FONT].join('|');
}

function build(t: Palette, parts: { box: string; wrap: string; head: string[]; body: string }): string {
  return `${FONT_IMPORT}

${parts.box} {
  font-family: ${BODY_FONT};
  color: ${t.text};
}

${parts.wrap} {
  background: ${t.ground};
  border: 1px solid ${t.line};
  border-left: ${BLOCK_W}px solid ${t.main};
  padding: 20px 40px 20px 28px;
  text-align: left;
}

${parts.head.join(',\n')} {
  font-family: ${HEAD_FONT};
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: -0.01em;
  line-height: 0.92;
  color: ${t.text};
}

${parts.head[0]} span {
  color: ${t.mainText};
}

${parts.body} {
  font-family: ${NOTE_FONT};
  font-weight: 400;
  text-transform: none;
  letter-spacing: 0;
  color: ${t.accent};
  transform: rotate(-3deg);
}
`;
}

// The card's ring block as CSS backgrounds, like the native alert: a main-colour block on the left and the rings (outer
// group only, in the colour the native block uses) centred on the card's left edge, so the right half opens toward the text.
function ringBlockBackground(t: Palette): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-100 -100 200 200" fill="none" stroke="${t.ringsOnMain}"><circle r="96" stroke-width=".8"/><circle r="84" stroke-width="6" stroke-dasharray=".8 4.4"/><circle r="66" stroke-width=".8" stroke-dasharray="40 12"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") -100px 50% / 200px 200px no-repeat,
    linear-gradient(${t.main}, ${t.main}) 0 0 / ${BLOCK_W}px 100% no-repeat,
    ${t.ground}`;
}

function cssString(text: string): string {
  return '"' + text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\A ') + '"';
}

// The editor's Layout, Positioning Mode and image settings decide where the alert sits inside the box and how much room
// the (optional) image reserves, so the CSS does not depend on any of it: the image area is hidden, the ring block
// is the card's background instead of a logo, and the card sizes itself. Without a spot match it is centred on the box
// (#alert-box is position:absolute and full size in the editor's default CSS); the spot media queries below move it.
// The editor sets fonts and colours with its own rules and inline styles, hence !important. The editor also gives the
// text block its own width and height, so the card's size is forced too.
// The card itself is the native two-column layout as a grid on #alert-text: the label (::before) over the name
// (#alert-message) over the viewer's message (#alert-user-message) on the left, the note (::after) on the right.
// label / note are static texts (one paste per alert type); an empty one leaves that part out.
//
// The spot, without any script: Streaming Suite shows the alert box in a frame whose SHAPE encodes the spot (width by column,
// height by row, see embedBox), so the six aspect ratios differ. The CSS below reads the frame's aspect ratio with
// media queries (an iframe's viewport is the frame) and anchors the card 48px (the native alert's margin) from the
// matching corner or edge. A resized frame re-evaluates the queries at once, so the spot changes on the fly without
// reloading the page. Each band is the exact ratio +-0.02 (pasted snippets depend on these numbers, see alertPlacement.ts); outside all six (the editor's own preview, other
// providers) the card stays centred.
const EMBED_TOLERANCE = 0.02;
const EMBED_BANDS = (['top', 'bottom'] as const).flatMap((v) => (['left', 'center', 'right'] as const).map((h) => {
  const ratio = EMBED_FRAME_W[h] / EMBED_FRAME_H[v];
  return { v, h, ratio, min: Math.round((ratio - EMBED_TOLERANCE) * 1000), max: Math.round((ratio + EMBED_TOLERANCE) * 1000) };
}));
function anchorRules(): string {
  const out = EMBED_BANDS.map(({ v, h, min, max }) => {
    const horizontal = h === 'center'
      ? 'left: 50% !important;\n    right: auto !important;'
      : `${h}: ${MARGIN}px !important;\n    ${h === 'left' ? 'right' : 'left'}: auto !important;`;
    const opposite = v === 'top' ? 'bottom' : 'top';
    return `@media (min-aspect-ratio: ${min}/1000) and (max-aspect-ratio: ${max}/1000) {
  ${STREAMLABS_SELECTORS.textWrap} {
    ${v}: ${MARGIN}px !important;
    ${opposite}: auto !important;
    ${horizontal}
    transform: ${h === 'center' ? 'translateX(-50%)' : 'none'} !important;
  }
}
`;
  });
  return '\n/* Streaming Suite: die Position steckt in der Form des Bildausschnitts (Seitenverhältnis), kein Skript nötig. */\n' + out.join('\n');
}

export function streamlabsCss(opts: { label?: string; note?: string; look?: Look } = {}): string {
  const t = palette(opts.look ?? resolveLook({}));
  const s = STREAMLABS_SELECTORS;
  const label = opts.label ?? 'Neuer Follower';
  const note = opts.note ?? 'danke!';
  const labelRule = label ? `
${s.text}::before {
  content: ${cssString(label)};
  grid-column: 1;
  grid-row: 1;
  font-family: ${BODY_FONT};
  font-weight: 700;
  font-size: 20px;
  text-transform: uppercase;
  letter-spacing: 0.14em;
  color: ${t.mainText};
  margin-bottom: 6px;
}
` : '';
  const noteRule = note ? `
${s.text}::after {
  content: ${cssString(note)};
  grid-column: 2;
  grid-row: 1 / span 3;
  align-self: center;
  font-family: ${NOTE_FONT};
  font-weight: 400;
  font-size: 36px;
  line-height: 1.2;
  text-transform: none;
  letter-spacing: 0;
  white-space: nowrap;
  color: ${t.accent};
  padding: 6px 12px;
  transform: rotate(-4deg);
}
` : '';
  return `${FONT_IMPORT}

${s.box} {
  font-family: ${BODY_FONT};
}

${s.image} {
  display: none !important;
}

${s.textWrap} {
  position: absolute !important;
  left: 50% !important;
  top: 50% !important;
  transform: translate(-50%, -50%) !important;
  right: auto !important;
  bottom: auto !important;
  margin: 0 !important;
  width: max-content !important;
  min-width: 0 !important;
  max-width: 86% !important;
  height: auto !important;
  min-height: 0 !important;
  background: ${ringBlockBackground(t)};
  border: 1px solid ${t.line};
}

/* Das native Alert setzt keine Ausrichtung und steht linksbündig, der Editor zentriert diesen Block aber bei manchen
   Alert-Typen (Bits, Raid): die Grundausrichtung einmal zurückzusetzen reicht, Zeile, Notiz und Rest erben das native Aussehen. */
${s.text} {
  display: grid !important;
  grid-template-columns: ${note ? 'auto auto' : 'auto'};
  column-gap: 24px;
  align-items: start;
  text-align: left !important;
  padding: 20px 40px 20px ${BLOCK_W + 28}px !important;
  text-shadow: none !important;
}
${labelRule}
${s.message},
${s.message} span {
  font-family: ${HEAD_FONT} !important;
  font-weight: 800 !important;
  font-size: 36px !important;
  text-transform: uppercase !important;
  letter-spacing: -0.01em !important;
  line-height: 0.92 !important;
  color: ${t.text} !important;
  overflow-wrap: break-word;
}

/* Streamlabs packt Buchstaben in eigene Kästchen (inline-block): dazwischen darf die Zeile überall umbrechen und
   zerreißt Wörter und Zahlen (X10 / 000). Als normaler Text bricht sie nur noch an Leerzeichen. */
${s.message} span {
  display: inline !important;
}

${s.message} {
  grid-column: 1;
  grid-row: 2;
  margin: 0 !important;
  text-align: left !important;
}

${s.userMessage} {
  grid-column: 1;
  grid-row: 3;
  margin: 6px 0 0 !important;
  text-align: left !important;
  font-family: ${BODY_FONT} !important;
  font-weight: 400 !important;
  font-size: 26px !important;
  text-transform: none !important;
  letter-spacing: 0 !important;
  color: ${t.text} !important;
}

${s.userMessage}:empty {
  display: none !important;
}
${noteRule}${anchorRules()}`;
}

export function streamelementsCss(look: Look = resolveLook({})): string {
  const s = STREAMELEMENTS_SELECTORS;
  return build(palette(look), {
    box: s.box,
    wrap: s.wrap,
    head: [s.text, s.name, s.announcement],
    body: s.message,
  });
}
