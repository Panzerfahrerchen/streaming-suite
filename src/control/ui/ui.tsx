import type { ComponentProps, KeyboardEvent, MouseEventHandler, ReactNode } from 'react';
import { Link } from '../../router/index.tsx';

// Shared building blocks of the panel. Class names match the stylesheet in panel.css.
const cx = (...c: (string | false | null | undefined)[]): string => c.filter(Boolean).join(' ');

export function Card({ title, sub, actions, className, children, ...rest }: { title?: ReactNode; sub?: ReactNode; actions?: ReactNode } & Omit<ComponentProps<'section'>, 'title'>) {
  return (
    <section className={cx('card', className)} {...rest}>
      {(title || actions) && (
        <div className="ch">
          <div>
            {title && <h2 className="ct">{title}</h2>}
            {sub && <p className="cs">{sub}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

// Button rule: primary (variant="p") = critical / progress / step-dependent actions (Weiter, Speichern, Verbinden, Testen);
// it never changes look with the active step and, until its condition is met, is a real `disabled` button with a `title` saying why.
// Secondary (no variant) = copy and other non-critical actions (Kopieren, Anzeigen, Zurück, Schließen, Ändern).
// Small label above a page title naming the sidebar section the page belongs to (Szenen, Chat & Twitch, Einrichtung).
export function Eyebrow({ children }: { children?: ReactNode }) {
  return <p className="crumb" style={{ margin: 0 }}>{children}</p>;
}

export function Btn({ variant, className, type = 'button', ...rest }: { variant?: string } & ComponentProps<'button'>) {
  return <button type={type} className={cx('btn', variant, className)} {...rest} />;
}

// label on one line, then the control, then the optional hint (never between label and control)
export function Lbl({ label, hint, className, children }: { label: ReactNode; hint?: ReactNode; className?: string; children?: ReactNode }) {
  return (
    <label className={cx('lbl', className)}>
      <span>{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function Tile({ pressed, className, type = 'button', ...rest }: { pressed?: boolean } & ComponentProps<'button'>) {
  return <button type={type} aria-pressed={pressed ? 'true' : 'false'} className={cx('pos', pressed && 'sel', className)} {...rest} />;
}

// Radio groups: arrows move the selection (wrapping), Home/End jump; null for other keys.
export function nextRadioIndex(key: string, i: number, n: number): number | null {
  if (key === 'ArrowRight' || key === 'ArrowDown') return (i + 1) % n;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (i - 1 + n) % n;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  return null;
}

export function radioKeyDown(e: KeyboardEvent<HTMLElement>): void {
  const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
  const next = nextRadioIndex(e.key, radios.indexOf(document.activeElement as HTMLElement), radios.length); // activeElement may be null: indexOf then gives -1, as before
  if (next == null || radios.length === 0) return;
  e.preventDefault();
  const target = radios[next] as HTMLElement; // next is within 0..n-1
  target.focus();
  target.click();
}

// fill: the options share the full width evenly (for a switch that spans a card); without it they keep their natural width.
export function Seg({ label, value, options, onChange, fill = false }: { label: string; value: string; options: { value: string; label: ReactNode }[]; onChange: (value: string) => void; fill?: boolean }) {
  const selected = options.some((o) => o.value === value) ? value : (options[0] as { value: string }).value; // a Seg always has options
  return (
    <div className={fill ? 'seg fill' : 'seg'} role="radiogroup" aria-label={label} onKeyDown={radioKeyDown}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value ? 'true' : 'false'}
                tabIndex={o.value === selected ? 0 : -1}
                className={o.value === value ? 'sel' : undefined} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chip({ className, type = 'button', ...rest }: ComponentProps<'button'>) {
  return <button type={type} className={cx('chip', className)} {...rest} />;
}

export function Pill({ tone = 'ok', href, onClick, children }: { tone?: 'ok' | 'warn'; href?: string; onClick?: MouseEventHandler<HTMLElement>; children?: ReactNode }) {
  const dot = <span className="dot" aria-hidden="true" style={{ background: tone === 'ok' ? 'var(--main)' : 'var(--warn)' }} />;
  // data-tone drives the pulse in panel.css: connected pulses its dot, a missing one pulses the whole pill
  if (href && href.startsWith('/control/')) return <Link className="pill" data-tone={tone} to={href}>{dot}{children}</Link>;
  if (href) return <a className="pill" data-tone={tone} href={href} onClick={onClick}>{dot}{children}</a>;
  return <span className="pill" data-tone={tone} onClick={onClick}>{dot}{children}</span>;
}

export type IconName = 'copy' | 'open' | 'play' | 'trash' | 'plus' | 'chevron' | 'send' | 'clear' | 'check';

const PATHS: Record<IconName, string> = {
  copy: 'M9 9h10v10H9zM5 15V5h10',
  open: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
  play: 'M7 5l12 7-12 7z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  plus: 'M12 5v14M5 12h14',
  chevron: 'M6 9l6 6 6-6',
  send: 'M4 12l16-8-6 16-3-7z',
  clear: 'M5 5l14 14M19 5L5 19',
  check: 'M5 12l5 5 9-10'
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
         strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
