import type { ReactNode } from 'react';
import { Btn, Icon } from '../ui/ui.tsx';
import AppMark from '../ui/AppMark.tsx';
import type { FootButton } from './types.ts';
import './wizard.css';

const STEPS = ['Twitch', 'OBS', 'Ausgabe & Look', 'Alerts'];

function Arrow({ dir }: { dir: 'left' | 'right' }) {
  const d = dir === 'left' ? 'M19 12H5M11 6l-6 6 6 6' : 'M5 12h14M13 6l6 6-6 6';
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
         strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
  );
}

export { Arrow };

// Header, stepper (steps 1-4) and footer shared by every wizard screen.
// step: null (Willkommen/Fertig) | 1 | 2 | 3. back/next: { label, onClick, disabled?, title? }.
interface WizardShellProps {
  step: 1 | 2 | 3 | 4 | null;
  onClose?: () => void;
  back?: FootButton;
  next?: FootButton;
  extra?: ReactNode;
  footLeft?: ReactNode;
  below?: ReactNode;
  subtitle?: string;
  children?: ReactNode;
}

export default function WizardShell({ step, onClose, back, next, extra, footLeft, below, subtitle = 'Ersteinrichtung', children }: WizardShellProps) {
  const inSteps = step === 1 || step === 2 || step === 3 || step === 4;
  return (
    <div className="wiz">
      <header className="wiz-head">
        <span className="wiz-brand">
          <AppMark />
          <b>STREAMING SUITE</b>
          <span className="wiz-sub">{subtitle}</span>
        </span>
        {inSteps && <Btn className="wiz-close" onClick={onClose}>Assistent schließen</Btn>}
      </header>
      <main className={'wiz-main' + (inSteps ? '' : ' wide-top')}>
        <div className="wiz-col">
          {inSteps && (
            <ol className="stepper" aria-label="Fortschritt">
              {STEPS.map((name, i) => {
                const n = i + 1;
                const state = n === step ? 'on' : n < step ? 'done' : '';
                return [
                  i > 0 && <li key={'b' + n} className="stp-bar" aria-hidden="true" />,
                  <li key={n} className={'stp ' + state} aria-current={n === step ? 'step' : undefined}>
                    <span className="num">{state === 'done' ? <Icon name="check" size={14} /> : n}</span>
                    {name}
                  </li>
                ];
              })}
            </ol>
          )}
          {children}
          {(back || next || footLeft) && (
            <div className={'wiz-foot' + (below ? ' has-below' : '')}>
              {footLeft || (back ? (
                <Btn onClick={back.onClick} disabled={back.disabled} title={back.title}>
                  <Arrow dir="left" />{back.label}
                </Btn>
              ) : <span />)}
              {(next || extra) && (
                <span className={'wiz-foot-r' + (below ? ' col' : '')}>
                  <span className="wiz-foot-row">
                    {extra}
                    {next && (
                      <Btn variant="p" onClick={next.onClick} disabled={next.disabled} title={next.title}>
                        {next.label}{next.arrow !== false && <Arrow dir="right" />}
                      </Btn>
                    )}
                  </span>
                  {below}
                </span>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
