import type { ReactNode } from 'react';

export default function StatusHead({ ok, title, text, actions }: { ok: boolean; title: ReactNode; text: ReactNode; actions?: ReactNode }) {
  return (
    <div className="inline" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: '1 1 260px' }}>
        <span className="dot" aria-hidden="true" style={{ width: 10, height: 10, background: ok ? 'var(--main)' : 'var(--warn)' }} />
        <div>
          <h3 className="ct" style={{ margin: 0 }}>{title}</h3>
          <p className="cs" style={{ margin: 0, color: ok ? 'var(--muted)' : 'var(--warn)' }}>{text}</p>
        </div>
      </div>
      {actions && <div style={{ display: 'flex', gap: 8, flex: '0 1 auto', flexWrap: 'wrap' }}>{actions}</div>}
    </div>
  );
}
