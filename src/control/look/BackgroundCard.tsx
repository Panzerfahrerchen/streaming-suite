import { useRef, useState } from 'react';
import type { BackgroundKind, Global } from '../../../shared/types';
import { Btn, Seg, radioKeyDown } from '../ui/ui.tsx';
import { savePatch, trackSave } from '../save.ts';
import { MAX_VEIL, VEIL_STEP, backgroundUrl, resolveLook } from '../../theme/look.ts';
import { IMAGE_ACCEPT, VIDEO_ACCEPT, removeBrand, uploadBrand, type BrandKind } from './upload.ts';
import './look.css';

const OPTIONS: { kind: BackgroundKind; name: string }[] = [
  { kind: 'color', name: 'Farbe' },
  { kind: 'diagonal', name: 'Vorlage · Diagonal' },
  { kind: 'grid', name: 'Vorlage · Raster' },
  { kind: 'image', name: 'Eigenes Bild' },
  { kind: 'video', name: 'Eigenes Video' }
];

// A tiny stand-in of each option, drawn from the same tokens as the scenes.
function Thumb({ kind, file }: { kind: BackgroundKind; file: string }) {
  return (
    <span className="thumb" aria-hidden="true">
      {kind === 'diagonal' && <span style={{ inset: 0, background: 'repeating-linear-gradient(135deg, var(--rings) 0 1px, transparent 1px 8px)' }} />}
      {kind === 'grid' && <span style={{ inset: 0, backgroundImage: 'radial-gradient(var(--rings) 1px, transparent 1.4px)', backgroundSize: '8px 8px' }} />}
      {kind === 'image' && (file ? <img src={backgroundUrl(file)} alt="" style={{ inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ inset: 0, background: 'var(--surface)' }} />)}
      {kind === 'video' && <span style={{ inset: 0, background: 'var(--surface)' }} />}
    </span>
  );
}

// The one background for Starting, Intermission, Just Chatting and Ending.
export default function BackgroundCard({ global }: { global: Global }) {
  const look = resolveLook(global);
  const bg = look.background;
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');
  // The option the user clicked while no file fits it yet: shown as selected, with its upload controls, until a file arrives.
  const [wanted, setWanted] = useState<'image' | 'video' | null>(null);
  const shown: BackgroundKind = wanted ?? bg.kind;

  const save = (key: string, value: unknown) => { setNotice(''); savePatch('__global__', key, value, false).catch(() => setNotice('Speichern fehlgeschlagen')); };
  // Opens the file dialog for a media kind. Called straight from the click, so the browser allows it.
  const openPicker = (kind: 'image' | 'video') => {
    const el = input.current;
    if (!el) return;
    el.accept = kind === 'video' ? VIDEO_ACCEPT : IMAGE_ACCEPT;
    el.click();
  };
  const choose = (kind: BackgroundKind) => {
    setNotice('');
    if (kind !== 'image' && kind !== 'video') { setWanted(null); save('background', { kind, file: bg.file, veil: bg.veil }); return; }
    // image and video share one file slot: a stored file is only reused for the kind it fits
    const fits = bg.file !== '' && (kind === 'video') === /\.webm$/i.test(bg.file);
    if (fits) { setWanted(null); save('background', { kind, file: bg.file, veil: bg.veil }); return; }
    setWanted(kind); // nothing to show yet: ask for a file right away
    openPicker(kind);
  };
  const upload = async (f: File | undefined) => {
    const kind = wanted ?? (bg.kind === 'video' ? 'video' : 'image');
    if (!f) return; // dialog cancelled: the option stays selected, its button can ask again
    setNotice('');
    const brand: BrandKind = kind === 'video' ? 'background-video' : 'background-image';
    try {
      const file = await trackSave(uploadBrand(brand, f));
      await savePatch('__global__', 'background', { kind, file, veil: bg.veil }, false);
      setWanted(null);
    } catch (e) { setNotice(kind === 'video' ? 'Das Video wurde nicht angenommen. Erlaubt ist nur WebM.' : 'Das Bild wurde nicht angenommen. Erlaubt sind PNG, JPG und WebP.'); }
  };
  const remove = async () => {
    try { await trackSave(removeBrand('background-image')); setWanted(null); await savePatch('__global__', 'background', { kind: 'color', file: '', veil: bg.veil }, false); }
    catch (e) { setNotice('Die Datei konnte nicht entfernt werden.'); }
  };
  const veilLabel = look.ground === 'light' ? 'Aufhellen' : 'Abdunkeln';

  return (
    <div className="card look">
      <p className="hint" style={{ margin: 0 }}>Gilt für Starting, Intermission, Just Chatting und Ending. Game, Alert und Chat bleiben durchsichtig.</p>
      {notice && <p role="alert" className="hint warn">{notice}</p>}
      <div className="lbl">Grund
        <Seg label="Grund" value={look.ground} onChange={(g) => save('ground', g)} options={[{ value: 'dark', label: 'Dunkel' }, { value: 'light', label: 'Hell' }]} />
        <span className="hint">Schrift, Ringe und Akzente passen sich an.</span>
      </div>
      <div className="lbl ruled">Hintergrund
        <div className="bg-options" role="radiogroup" aria-label="Hintergrund" onKeyDown={radioKeyDown}>
          {OPTIONS.map((o) => (
            <button key={o.kind} type="button" role="radio" className="bg-opt" aria-checked={shown === o.kind ? 'true' : 'false'} tabIndex={shown === o.kind ? 0 : -1} onClick={() => choose(o.kind)}>
              <Thumb kind={o.kind} file={bg.kind === o.kind ? bg.file : ''} />{o.name}
            </button>
          ))}
        </div>
      </div>
      <input ref={input} type="file" hidden aria-label="Hintergrund-Datei" accept={IMAGE_ACCEPT}
             onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
      {(shown === 'image' || shown === 'video') && (
        <div className="lbl ruled">
          <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <Btn onClick={() => openPicker(shown as 'image' | 'video')}>{shown === 'video' ? 'Video wählen' : 'Bild wählen'}</Btn>
            {bg.file && !wanted && <Btn variant="g" onClick={remove}>Entfernen</Btn>}
            <span className="hint">{bg.file && !wanted ? bg.file : shown === 'video' ? 'WebM, läuft stumm in Dauerschleife' : 'PNG, JPG oder WebP'}</span>
          </span>
          {shown === 'video' && <span className="hint">Das Video läuft stumm in Dauerschleife. Nur WebM.</span>}
          <span className="slider-row">
            <span style={{ minWidth: 90 }}>{veilLabel}</span>
            <input type="range" aria-label={veilLabel} min={0} max={MAX_VEIL} step={VEIL_STEP} value={bg.veil}
                   onChange={(e) => save('background', { kind: bg.kind, file: bg.file, veil: Number(e.target.value) })} />
            <output>{bg.veil} %</output>
          </span>
          <span className="hint">Damit Überschrift und Countdown auf unruhigen Bildern lesbar bleiben.</span>
        </div>
      )}
    </div>
  );
}
