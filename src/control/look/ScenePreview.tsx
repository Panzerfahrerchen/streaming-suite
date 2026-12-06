import './look.css';

// A live preview of a scene: the real scene page in a scaled-down frame, so a change of colour, ground, logo or
// background shows up as it will in OBS (the page follows the state over SSE like any browser source).
export default function ScenePreview({ scene = 'starting', label = 'VORSCHAU · STARTING' }: { scene?: string; label?: string }) {
  return (
    <aside className="look-preview" aria-label="Vorschau">
      <span className="sec" style={{ margin: 0 }}>{label}</span>
      <div className="frame-box">
        <iframe title={'Vorschau ' + scene} src={`/scenes/${scene}/`} tabIndex={-1} loading="lazy" />
      </div>
      <span className="hint">Änderungen erscheinen sofort in OBS.</span>
    </aside>
  );
}
