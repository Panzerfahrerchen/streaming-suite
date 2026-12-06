import { useEffect, useRef, useState } from 'react';
import type { CamUpdate, SceneEntry, TextSlice, TimerConfig } from '../../../shared/types';
import { Link } from '../../router/index.tsx';
import { useStore, getInstanceSlice } from '../../state/store.ts';
import { getScenes } from '../../state/useLive.ts';
import { LAYOUTS } from '../../scenes/layouts/index.ts';
import { layoutCopy } from '../../scenes/layouts/channel.ts';
import { savePatch } from '../save.ts';
import { showToast } from '../shell/toast.ts';
import { sceneLabel, hrefFor } from '../routes.ts';
import { Card, Btn, Icon, Eyebrow } from '../ui/ui.tsx';
import { FORMS, KEYPATH, resetScene } from './scene/sceneForms.ts';
import FieldInput from './scene/FieldInput.tsx';
import AlertSceneCard from './scene/AlertSceneCard.tsx';
import Preview from './scene/Preview.tsx';
import TimerStartButton from './scene/TimerStartButton.tsx';

// Every loaded scene holds one open connection and OBS allows about six, so scenes must unload when
// hidden. Alert and chat keep running in the background to catch alerts and chat.
const ALWAYS_ON = ['alert', 'chat'];

function ObsNote({ layout }: { layout?: string }) {
  const keepOn = ALWAYS_ON.includes(layout ?? '');
  return (
    <Card>
      <h2 className="sec">OBS-EINSTELLUNG DIESER QUELLE</h2>
      <p className="note" style={{ margin: 0 }}>
        {keepOn ? 'In den Eigenschaften der Browser-Quelle diese beiden Optionen nicht anhaken, damit die Quelle im Hintergrund weiterläuft:'
          : 'In den Eigenschaften der Browser-Quelle diese beiden Optionen anhaken:'}
      </p>
      <ul style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <li>„Deaktivieren, wenn Quelle nicht sichtbar ist“</li>
        <li>„Browser bei Szenenaktivierung aktualisieren“</li>
      </ul>
      {!keepOn && <p className="note" style={{ margin: 0 }}>Sonst laden Szenen ohne Schrift oder bleiben schwarz.</p>}
    </Card>
  );
}

// The merged slice of each usable the scene has.
export interface EditorSlices { text?: TextSlice; timer?: TimerConfig; cam?: CamUpdate }

export function SceneEditor({ id, scene, slices, origin }: { id: string; scene: SceneEntry; slices: EditorSlices; origin: string }) {
  const [copied, setCopied] = useState(false);
  const [armed, setArmed] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const url = origin + new URL(scene.url, origin).pathname; // the scene's own path on the origin the panel was opened from
  const name = sceneLabel(id, scene);
  const cards = FORMS[scene.layout ?? ''] || [];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      timers.current.push(setTimeout(() => setCopied(false), 2000));
    } catch (_) { showToast('Kopieren nicht möglich'); }
  };
  // two-step so a stray click cannot wipe a scene's wording
  const reset = () => {
    if (!armed) { setArmed(true); timers.current.push(setTimeout(() => setArmed(false), 4000)); return; }
    setArmed(false);
    resetScene(id, scene, savePatch)
      .then(() => showToast('Szene auf Standard zurückgesetzt'))
      .catch(() => showToast('Zurücksetzen fehlgeschlagen'));
  };
  const write = (usable: 'text' | 'timer' | 'cam', key: string) => (value: unknown) => {
    if (value == null) return;
    savePatch(id, KEYPATH[usable], { [key]: value }, true).catch(() => {});
  };

  return (
    <div className="page">
      <div className="inline" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ flex: '1 1 200px' }}>
          <Eyebrow>Szenen</Eyebrow>
          <h1 style={{ margin: 0 }}>{name}</h1>
        </div>
        <div className="srcrow">
          <label className="lbl" style={{ flex: '1 1 auto', minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <span className="note">Browser-Quelle</span>
            <input className="in mono" readOnly value={url} />
          </label>
          <Btn onClick={copy}><Icon name="copy" size={16} /><span className="btn-text">{copied ? 'Kopiert' : 'URL kopieren'}</span></Btn>
          <Btn aria-label="Öffnen in neuem Tab" onClick={() => window.open(url, '_blank', 'noopener')}><Icon name="open" size={16} /><span className="btn-text">Öffnen</span></Btn>
        </div>
      </div>

      {cards.length === 0 ? (
        <div className="cols">
          {scene.layout === 'alert' ? (
            <AlertSceneCard><ObsNote layout={scene.layout} /></AlertSceneCard>
          ) : (
            <>
              <Card className="stack-card" title="Keine bearbeitbaren Teile." style={{ flex: '1 1 380px' }}>
                <p className="note" style={{ margin: 0 }}>Diese Szene hat nichts zum Einstellen. Nimm einfach die URL oben als Browser-Quelle.</p>
              </Card>
              <div style={{ flex: '1 1 460px', minWidth: 0 }}><ObsNote layout={scene.layout} /></div>
            </>
          )}
        </div>
      ) : (
        <div className="cols">
          <div style={{ flex: '1 1 380px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
            {cards.map((c) => (
              <Card key={c.title}><h2 className="sec">{c.title}</h2>
                <div className={c.grid ? 'fgrid' : undefined} style={c.grid ? undefined : { display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {c.fields.map((f) => (
                    <FieldInput key={f.usable + f.key} field={f} value={((slices[f.usable] || {}) as Record<string, string | number | undefined>)[f.key]} onCommit={write(f.usable, f.key)} />
                  ))}
                </div>
              </Card>
            ))}
            <div className="inline" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <p className="note" style={{ margin: 0 }}>Änderungen gehen sofort auf die Szene. Kein Speichern-Knopf nötig.</p>
              <Btn variant="g" style={{ color: 'var(--warn)', flex: '0 0 auto' }} onClick={reset}>
                {armed ? 'Wirklich zurücksetzen?' : 'Auf Standard zurücksetzen…'}
              </Btn>
            </div>
          </div>

          <div style={{ flex: '1 1 460px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
            <Card className="preview">
              <h2 className="sec">VORSCHAU</h2>
              <Preview id={id} name={name} layout={scene.layout} slices={slices} />
              <div className="inline" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <p className="note" style={{ margin: 0 }}>Vereinfachte Vorschau; das echte Layout kommt aus der Szene selbst.</p>
                {slices.timer && <TimerStartButton id={id} seconds={slices.timer.seconds || 0} />}
              </div>
            </Card>
            <ObsNote layout={scene.layout} />
          </div>
        </div>
      )}
    </div>
  );
}

export const title = 'Szene bearbeiten';

export function Screen({ id }: { id: string }) {
  const state = useStore();
  const scene = getScenes()[id];
  if (!scene) {
    return (
      <div className="page">
        <h1>Szene nicht gefunden</h1>
        <p className="note">Die Szene „{id}“ gibt es nicht. <Link to={hrefFor('live')}>Zur Live-Steuerung</Link></p>
      </div>
    );
  }
  const layout = (LAYOUTS as Record<string, (typeof LAYOUTS)[keyof typeof LAYOUTS] | undefined>)[scene.layout ?? '']; // scenes.json may name a layout that does not exist
  const globals = state.__global__ || {};
  const copy = (layout ? layoutCopy(layout as Parameters<typeof layoutCopy>[0], globals) : undefined) as Record<string, Record<string, unknown>> | undefined; // a layout's default copy per usable; src/scenes is still untyped JS
  const slices: EditorSlices = {};
  for (const raw of scene.usables || []) {
    const e = raw instanceof Object ? raw : { usable: raw };
    (slices as Record<string, unknown>)[e.usable] = getInstanceSlice(id, e, copy); // each usable's merged slice, typed by EditorSlices
  }
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
  return <SceneEditor key={id} id={id} scene={scene} slices={slices} origin={origin} />;
}
