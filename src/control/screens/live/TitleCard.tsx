import { useEffect, useRef, useState } from 'react';
import { Link } from '../../../router/index.tsx';
import { on } from '../../../state/commandBus.ts';
import { postJson } from '../../post.ts';
import { hrefFor } from '../../routes.ts';
import { showToast } from '../../shell/toast.ts';
import { Btn, Card, Lbl } from '../../ui/ui.tsx';
import { useSharedTwitch } from '../../twitch/TwitchContext.ts';

const SCOPE = 'channel:manage:broadcast';
const MAX = 140; // Twitch's limit, in characters

// Twitch owns the title and the tool stores nothing: it is read on open and followed through the twitch.title event.
// `base` is the last title Twitch is known to have, `draft` what is in the field. A title from Twitch replaces the
// field only while the field is untouched; otherwise the person decides.
function Editor() {
  const [base, setBase] = useState<string | null>(null); // null until the first read
  const [draft, setDraft] = useState('');
  const [conflict, setConflict] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false); // the first read did not work
  const [attempt, setAttempt] = useState(0);
  const baseRef = useRef(base);
  const draftRef = useRef(draft);
  baseRef.current = base;
  draftRef.current = draft;

  useEffect(() => {
    let live = true;
    fetch('/api/twitch/title')
      .then((r) => (r.ok ? (r.json() as Promise<{ title?: unknown }>) : null)) // GET /api/twitch/title
      .then((d) => {
        if (!live || baseRef.current !== null) return; // an event that came first is newer than this read
        if (d && typeof d.title === 'string') { setBase(d.title); setDraft(d.title); setFailed(false); } else setFailed(true);
      })
      .catch(() => { if (live && baseRef.current === null) setFailed(true); });
    return () => { live = false; };
  }, [attempt]);

  useEffect(() => on('__global__', 'twitch.title', (payload) => {
    const t = (payload as { title?: unknown } | null)?.title; // the twitch.title event
    if (typeof t !== 'string' || !t) return;
    const b = baseRef.current;
    if (t === b) { setConflict(null); return; } // Twitch is back to what we know: nothing left to ask
    // untouched field, or the echo of our own save that beat the POST answer: just follow
    if (b === null || draftRef.current === b || draftRef.current === t) { setBase(t); setDraft(t); setConflict(null); setFailed(false); } else setConflict(t);
  }), []);

  const length = [...draft].length;
  const canSave = !busy && conflict === null && base !== null && draft.trim() !== '' && length <= MAX && draft !== base;
  const save = () => {
    if (!canSave) return;
    const sent = draft;
    setBusy(true);
    postJson('/api/twitch/title', { title: sent })
      .then(() => { setBase(sent); setConflict(null); })
      .catch(() => showToast('Titel konnte nicht gesetzt werden'))
      .then(() => setBusy(false));
  };

  return (
    <div>
      <div className="inline nowrap">
        <Lbl label="Titel" className="grow">
          <input type="text" className="in" value={draft} disabled={base === null}
                 onChange={(e) => setDraft(e.target.value)}
                 onKeyDown={(e) => { if (e.key === 'Enter') save(); }} />
        </Lbl>
        <Btn variant="p" disabled={!canSave} onClick={save}>Speichern</Btn>
      </div>
      {failed && base === null && (
        <div className="note" style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span>Der Titel konnte nicht von Twitch gelesen werden.</span>
          <div className="inline"><Btn onClick={() => { setFailed(false); setAttempt((a) => a + 1); }}>Erneut versuchen</Btn></div>
        </div>
      )}
      {base !== null && (
        <p className="note" style={{ margin: '6px 0 0', textAlign: 'right', color: length > MAX ? 'var(--warn)' : undefined }}>
          {length > MAX ? `${length - MAX} Zeichen zu viel` : `${MAX - length} Zeichen übrig`}
        </p>
      )}
      {conflict !== null && (
        <div role="status" className="banner col" style={{ marginTop: 12 }}>
          <span>Der Titel wurde auf Twitch geändert: „{conflict}“</span>
          <div className="banner-actions">
            <Btn onClick={() => { setBase(conflict); setConflict(null); }}>Meinen behalten</Btn>
            <Btn variant="p" onClick={() => { setBase(conflict); setDraft(conflict); setConflict(null); }}>Twitch übernehmen</Btn>
          </div>
        </div>
      )}
    </div>
  );
}

// The stream title on Twitch. Connected it is edited here; otherwise the card points to the connection setup.
export default function TitleCard() {
  const { status } = useSharedTwitch();
  let body;
  if (status.state !== 'connected') {
    body = (
      <div>
        <p className="note" style={{ marginTop: 0 }}>Zum Ändern des Titels muss das Tool mit Twitch verbunden sein.</p>
        <Link to={hrefFor('setup') + '#twitch'}>Mit Twitch verbinden</Link>
      </div>
    );
  } else if (!(status.scopes || []).includes(SCOPE)) {
    body = (
      <div>
        <p className="note" style={{ marginTop: 0 }}>Zum Ändern braucht das Tool ein neues Recht bei Twitch.</p>
        <a className="btn" href="/auth/twitch/start">Neu verbinden</a>
      </div>
    );
  } else {
    body = <Editor />;
  }
  return <Card title="Stream-Titel" sub="Gilt direkt auf Twitch">{body}</Card>;
}
