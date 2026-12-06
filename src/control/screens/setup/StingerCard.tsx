import { useEffect, useRef, useState } from 'react';
import { useBrand } from '../../useBrand.ts';
import { Btn, Icon } from '../../ui/ui.tsx';

const CUT_MS = 380;

// Which stand-in scene the preview shows: A before the cut point, B from it on.
export function standIn(ms: number, cutMs = CUT_MS) {
  return ms < cutMs ? 'A' : 'B';
}

// The stinger has to stay a video *file* (OBS can't use a URL here), so the panel
// previews it and shows the path to put into the transition settings.
export default function StingerCard() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const brand = useBrand();
  const [playing, setPlaying] = useState(false);
  const [side, setSide] = useState<'A' | 'B'>('A');
  const [copied, setCopied] = useState(false);
  const cut = brand ? brand.transitionPointMs : CUT_MS;

  useEffect(() => {
    const id = setInterval(() => {
      const v = videoRef.current;
      if (v) setSide(standIn(v.currentTime * 1000, cut));
    }, 50);
    return () => clearInterval(id);
  }, [cut]);

  const toggle = () => {
    const v = videoRef.current;
    if (!v) return;
    if (playing) { v.pause(); setPlaying(false); return; }
    const p = v.play();
    if (p && p.catch) p.catch(() => {});
    setPlaying(true);
  };
  const copy = async () => {
    if (!brand) return; // the button is disabled until the brand info is there
    try { await navigator.clipboard.writeText(brand.stingerPath); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch (_) { /* clipboard unavailable */ }
  };

  return (
    <div className="card">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center' }}>
        <div className="stinger-preview" data-side={side} style={{ flex: '0 0 240px', aspectRatio: '16 / 9', borderRadius: 8, border: '1px solid var(--line)', overflow: 'hidden', position: 'relative', background: side === 'A' ? 'var(--stand-a)' : 'var(--stand-b)' }}>
          <span aria-hidden="true" className="note" style={{ position: 'absolute', left: 8, top: 6, zIndex: 1, color: 'var(--text)' }}>Szene {side}</span>
          <video ref={videoRef} src="/stinger/stinger.webm" aria-label="Vorschau des Stinger-Übergangs" muted loop playsInline style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        </div>
        <div style={{ flex: '1 1 320px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Btn onClick={toggle} style={{ alignSelf: 'flex-start' }}><Icon name="play" size={12} />{playing ? 'Vorschau anhalten' : 'Vorschau abspielen'}</Btn>
          <p className="note" style={{ margin: 0 }}>Der Hintergrund wechselt bei {cut} ms von Szene A zu Szene B (Schnittpunkt).</p>
        </div>
      </div>
      <div className="lbl">
        <span>Videodatei</span>
        <span style={{ display: 'flex', gap: 8 }}>
          <input className="in mono" readOnly value={brand ? brand.stingerPath : 'lädt …'} aria-label="Pfad zur Stinger-Datei" style={{ flex: '1 1 auto', minWidth: 0 }} />
          {/* the button keeps its own width and one line; the path field gives way, never the button */}
          <Btn disabled={!brand} onClick={copy} style={{ flex: '0 0 auto', whiteSpace: 'nowrap' }}>{copied ? 'Kopiert' : 'Pfad kopieren'}</Btn>
        </span>
        {brand && !brand.stingerExists && <span className="hint warn">Die Stinger-Datei fehlt am Pfad oben. Starte <code>npm run render:stinger</code>.</span>}
      </div>
      <details>
        <summary>In OBS einrichten (4 Schritte)</summary>
        <ol style={{ margin: '10px 0 0', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 4, color: 'var(--body)', fontSize: 14 }}>
          <li>Im Dock <strong>Szenenübergänge</strong> auf <strong>+</strong> klicken.</li>
          <li>Typ <strong>Stinger</strong> wählen.</li>
          <li><strong>Videodatei</strong> auf den Pfad oben setzen.</li>
          <li><strong>Übergangspunkt</strong> (Typ <strong>Zeit</strong>) auf <strong>{cut} ms</strong> setzen.</li>
        </ol>
        <p className="note" style={{ margin: '10px 0 0' }}>Blitzt die alte Szene noch einmal auf oder springt das Bild zu früh, ist meist der Übergangspunkt falsch gesetzt.</p>
      </details>
    </div>
  );
}
