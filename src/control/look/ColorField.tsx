import { useState } from 'react';
import { isHex } from '../../theme/colors.ts';
import { radioKeyDown } from '../ui/ui.tsx';

export interface Preset { key: string; name: string; hex: string }

// Four presets (radiogroup, swatch + name), a native colour input and a hex field; a valid #RRGGBB applies at once.
export default function ColorField({ label, presets, value, onChange }: { label: string; presets: readonly Preset[]; value: string; onChange: (hex: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null); // what is being typed, until it is a valid hex
  const preset = presets.find((p) => p.hex.toLowerCase() === value.toLowerCase());
  const type = (v: string) => {
    const text = v.startsWith('#') ? v : '#' + v;
    setDraft(text);
    if (isHex(text)) { onChange(text.toUpperCase()); setDraft(null); }
  };
  return (
    <>
      <div role="radiogroup" aria-label={label} onKeyDown={radioKeyDown} className="accents">
        {presets.map((p) => {
          const on = preset === p;
          return (
            <button key={p.key} type="button" role="radio" aria-checked={on ? 'true' : 'false'} tabIndex={on || (!preset && p === presets[0]) ? 0 : -1}
                    className={'acc' + (on ? ' on' : '')} onClick={() => onChange(p.hex)}>
              <span className="sw" style={{ background: p.hex }} />{p.name}
            </button>
          );
        })}
      </div>
      <span className="color-custom">
        <input type="color" aria-label={label + ': eigene Farbe'} value={value.toLowerCase()} onChange={(e) => onChange(e.target.value.toUpperCase())} />
        <input className="in mono hex" aria-label={label + ' als Hex'} value={draft ?? value} spellCheck={false} maxLength={7}
               aria-invalid={draft !== null && !isHex(draft)} onChange={(e) => type(e.target.value)} onBlur={() => setDraft(null)} />
      </span>
    </>
  );
}
