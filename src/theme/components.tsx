import type { CSSProperties, ReactNode } from 'react';
import { useMarkerPhase, type MarkerOptions, type MarkerPhase } from './motion.ts';
import { backgroundUrl, logoUrl, type Look } from './look.ts';
import './theme.css';

// The rings motif ("Orbit"): colour comes from `color` (currentColor), the dot on the outer ring is the main colour
// and only drawn on the ground (`dot`). `inner` = false leaves out the counter-rotating dot ring (the alert block).
export function Rings({ color, dot = true, inner = true, className = '', style }: { color?: string; dot?: boolean; inner?: boolean; className?: string; style?: CSSProperties }) {
  return (
    <svg className={'rings ' + className} viewBox="-100 -100 200 200" aria-hidden="true" stroke="currentColor" style={{ color, ...style }}>
      <g className="cw">
        <circle r="96" strokeWidth=".8" />
        {dot && <circle cx="96" cy="0" r="2.2" fill="var(--main)" stroke="none" />}
        <circle r="84" strokeWidth="6" strokeDasharray=".8 4.4" />
        <circle r="66" strokeWidth=".8" strokeDasharray="40 12" />
      </g>
      {inner && (
        <g className="ccw">
          <circle r="54" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="0 8.48" />
        </g>
      )}
    </svg>
  );
}

export function TopBars() {
  return <div className="topbars"><i /><i /><i /></div>;
}

// `left` / `right` are the final texts; an empty one leaves that side out.
export function Footer({ left, right }: { left: string; right: string }) {
  return (
    <div className="footer m">
      <span>{left}</span>
      <span>{right}</span>
    </div>
  );
}

// The slash before a kicker text. `onMain`: the scene ground is the main colour, so the slash takes the text colour.
export function Kicker({ children, onMain = false, style }: { children: ReactNode; onMain?: boolean; style?: CSSProperties }) {
  return (
    <div className={'m kicker kicker-line' + (onMain ? ' on-main' : '')} style={style}>
      <span className="slash" />
      <span>{children}</span>
    </div>
  );
}

// `phase` (optional) drives the note from outside so it can share one cycle with an
// arrow or a tape strip; otherwise the note runs its own staggered cycle.
export function MarkerNote({ children, size = 44, rotate = -5, className = '', style, options, phase: controlled }: { children?: ReactNode; size?: number; rotate?: number; className?: string; style?: CSSProperties; options?: MarkerOptions; phase?: MarkerPhase }) {
  const own = useMarkerPhase(options, controlled === undefined);
  const phase = controlled === undefined ? own : controlled;
  if (!children) return null;
  return (
    <span
      className={'mk ' + className}
      data-phase={phase}
      style={{ fontSize: size + 'px', '--rot': rotate + 'deg', ...style } as CSSProperties} // '--rot' is a CSS custom property, which CSSProperties does not list
    >
      {children}
    </span>
  );
}

// Rings + the logo ring (or, without a logo, a solid disc) around the single centre (1400, 540).
export function Hero({ logo }: { logo: string | null }) {
  return (
    <div className="hero">
      <Rings color="var(--rings)" />
      {logo
        ? <div className="logo-ring"><img src={logoUrl(logo)} alt="" /></div>
        : <div className="logo-disc" />}
    </div>
  );
}

// Two L-shaped brackets (top-left, bottom-right) 16 px outside a frame; `single` draws only the small top-left one (game cam).
export function CamBrackets({ single = false }: { single?: boolean }) {
  const size = single ? 28 : 40;
  const stroke = single ? 6 : 8;
  const out = single ? 12 : 16;
  const corner = (pos: CSSProperties, borders: CSSProperties): CSSProperties => ({ position: 'absolute', width: size, height: size, ...pos, ...borders });
  const line = `${stroke}px solid var(--main)`;
  return (
    <>
      <span className="cam-bracket" style={corner({ left: -out, top: -out }, { borderLeft: line, borderTop: line })} />
      {!single && <span className="cam-bracket" style={corner({ right: -out, bottom: -out }, { borderRight: line, borderBottom: line })} />}
    </>
  );
}

// The scene background. Farbe: the ground (or the main colour on `onMain`, the Intermission); Vorlage: Diagonal / Raster;
// Bild / Video: cover-fit with a veil in the ground colour. Fills the 1920x1080 stage; the stage's first child.
// The rings' centre and the radius their pattern keeps clear of (outer circle plus a gap), in the 1920x1080 box.
export interface RingsHole { x: number; y: number; r: number }
const RING_GAP = 24;
// A rings graphic of `size` px centred at (x, y): the pattern lines stop short of its outer circle (r 96 of 100).
export const ringsHole = (x: number, y: number, size: number): RingsHole => ({ x, y, r: Math.round((size / 2) * 0.96 + RING_GAP) });

export function SceneBackground({ look, onMain = false, hole }: { look: Look; onMain?: boolean; hole?: RingsHole }) {
  const { kind, file, veil } = look.background;
  const media = kind === 'image' || kind === 'video';
  return (
    <div className={'scene-bg' + (onMain ? ' on-main' : '')} data-kind={kind} style={{ '--veil': veil / 100, ...(hole ? { '--hx': hole.x + 'px', '--hy': hole.y + 'px', '--hr': hole.r + 'px' } : {}) } as CSSProperties}>
      {kind === 'diagonal' && <div className="bg-diagonal" />}
      {kind === 'grid' && <div className="bg-grid" />}
      {kind === 'image' && <img className="bg-media" src={backgroundUrl(file)} alt="" />}
      {kind === 'video' && <video className="bg-media" src={backgroundUrl(file)} autoPlay muted loop playsInline />}
      {media && <div className="bg-veil" />}
      {media && onMain && <div className="bg-edge" />}
    </div>
  );
}
