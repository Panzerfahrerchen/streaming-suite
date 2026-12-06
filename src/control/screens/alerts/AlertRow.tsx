import { useRef } from 'react';
import type { AlertConfig, AlertKind } from '../../../../shared/types';
import { Btn, Chip, Icon, Lbl } from '../../ui/ui.tsx';
import DraftField, { type DraftFieldHandle } from './DraftField.tsx';
import { useDraft } from '../../useDraft.ts';
import { CHIPS, fillSample } from './chips.ts';

// The slider fires on every pixel of a drag; save once it settles.
function VolumeField({ value, onCommit }: { value: number; onCommit: (value: number) => void }) {
  const [v, onChange] = useDraft(value, (x) => onCommit(Number(x)), { toProp: Number, debounceMs: 250 });
  return (
    <Lbl label={'Lautstärke · ' + Math.round(Number(v) * 100) + ' %'}>
      <input type="range" min="0" max="1" step="0.05" value={v} style={{ accentColor: 'var(--main)', minHeight: 40 }} onChange={onChange} />
    </Lbl>
  );
}

const HEAD = { display: 'flex', alignItems: 'center', gap: 16, padding: '10px 16px', flexWrap: 'wrap' };

export type AlertSetter = (kind: AlertKind, field: keyof AlertConfig, value: string | number | boolean) => void;

// thirdParty: the provider draws the alerts, so only the texts (label, extra, note) are edited here; on/off, Test and
// sound belong to the provider and stay off, and the placeholders are lost in the theme CSS.
export default function AlertRow({ kind, title, c, sounds, open, thirdParty, onOpen, onSet, onTest }: {
  kind: AlertKind; title: string; c: AlertConfig; sounds: string[]; open: boolean; thirdParty?: boolean;
  onOpen: () => void; onSet: AlertSetter; onTest: (kind: AlertKind, name: string) => void;
}) {
  const refs = useRef<Record<string, DraftFieldHandle | null>>({});
  const last = useRef('label');
  const files = c.sound && !sounds.includes(c.sound) ? [...sounds, c.sound] : sounds;
  const field = (key: 'label' | 'extra' | 'note', label: string, placeholder?: string) => (
    <DraftField ref={(r) => { refs.current[key] = r; }} label={label} value={c[key]} placeholder={placeholder}
                onCommit={(v) => onSet(kind, key, v)} onFocus={() => { last.current = key; }} />
  );
  return (
    <div className={'ar' + (open ? ' open' : '')}>
      <div style={HEAD}>
        <input type="checkbox" className="sw" checked={c.enabled} aria-label={title + ': aktiviert'} disabled={thirdParty} onChange={(e) => onSet(kind, 'enabled', e.target.checked)} />
        <button type="button" aria-expanded={open ? 'true' : 'false'} onClick={onOpen} className="ar-sum">
          <span style={{ fontWeight: 700, width: 150, flex: '0 0 auto' }}>{title}</span>
          <span className="ar-label">{c.label}</span>
          {c.note && <span className="ar-note">{c.note}</span>}
        </button>
        {!thirdParty && <span className="note" style={{ width: 120 }}>{c.sound || 'kein Sound'}</span>}
        <span style={{ display: 'flex', gap: 4, width: 132, justifyContent: 'flex-end' }}>
          <Btn aria-label={title + ': Test'} disabled={thirdParty} onClick={() => onTest(kind, title)} style={{ minHeight: 36, padding: '6px 12px' }}><Icon name="play" size={12} />Test</Btn>
          <Btn variant="g" aria-label={title + (open ? ' zuklappen' : ' bearbeiten')} onClick={onOpen} style={{ minHeight: 36, padding: '6px 10px' }}>
            <span style={{ display: 'inline-flex', transform: open ? 'rotate(180deg)' : 'none' }}><Icon name="chevron" /></span>
          </Btn>
        </span>
      </div>
      {open && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, padding: '4px 16px 20px 54px' }}>
          <div style={{ flex: '1 1 380px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {field('label', 'Überschrift (Label)')}
            {field('extra', 'Zeile darunter (Extra)', 'leer lassen')}
            {field('note', 'Marker-Notiz')}
            {thirdParty ? (
              <>
                <p className="hint" style={{ margin: 0 }}>Platzhalter wie {'{n}'} gehen im Theme-CSS verloren, dort steht der Text fest.</p>
                <p className="hint" style={{ margin: 0 }}>Ton macht der Drittanbieter.</p>
              </>
            ) : (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                  <span className="hint" style={{ marginRight: 4 }}>Einfügen:</span>
                  {CHIPS.map(([chip, hint]) => (
                    <Chip key={chip} title={hint} onMouseDown={(e) => e.preventDefault()}
                          onClick={() => { const r = refs.current[last.current] || refs.current.label; if (r) r.insert(chip); }}>{chip}</Chip>
                  ))}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
                  <Lbl label="Sound">
                    <select className="in" value={c.sound} onChange={(e) => onSet(kind, 'sound', e.target.value)}>
                      <option value="">kein Sound</option>
                      {files.map((f) => <option key={f} value={f}>{f}</option>)}
                    </select>
                  </Lbl>
                  <VolumeField value={c.volume} onCommit={(v) => onSet(kind, 'volume', v)} />
                </div>
              </>
            )}
          </div>
          <div style={{ flex: '1 1 280px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="th" style={{ padding: 0 }}>SO SIEHT ES AUS</span>
            <div role="img" aria-label="Vorschau des Alerts" style={{ borderRadius: 10, padding: 20, background: 'var(--ground)', border: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="sec">{fillSample(c.label)}</span>
              <span style={{ fontSize: 30, fontWeight: 900, fontStretch: '112%', textTransform: 'uppercase', lineHeight: 1 }}>TestViewer</span>
              {c.extra && <span style={{ color: 'var(--body)', fontSize: 14 }}>{fillSample(c.extra)}</span>}
              {c.note && <span style={{ fontFamily: "'Caveat Brush', cursive", color: 'var(--p-accent)', fontSize: 16, transform: 'rotate(-3deg)', alignSelf: 'flex-start', marginTop: 6 }}>{fillSample(c.note)}</span>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
