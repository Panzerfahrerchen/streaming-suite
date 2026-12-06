import { useEffect, useState } from 'react';
import type { TwitchCategory } from '../../../shared/types';
import { postJson } from '../post.ts';
import { showToast } from '../shell/toast.ts';
import { useDraft } from '../useDraft.ts';
import { Btn, Lbl } from '../ui/ui.tsx';
import { useSharedTwitch } from './TwitchContext.ts';

const SCOPE = 'channel:manage:broadcast';
const SEARCH_DELAY = 250;
const ROW = 40; // px, one result row

// showCurrent: print the current category under the field (the Live card shows it in its header instead)
interface PickerProps { label: string; hint?: string; value: string | undefined; showCurrent?: boolean; onCommit: (name: string) => void }

function FreeText({ label, hint, value, onCommit }: PickerProps) {
  const [v, onChange] = useDraft(value || '', onCommit, { debounceMs: 400 });
  return <Lbl label={label} hint={hint}><input type="text" className="in" value={v} onChange={onChange} /></Lbl>;
}

// Logged in before the category right existed: the token has to be issued again once.
function Reconnect({ label, hint, value }: PickerProps) {
  return (
    <div>
      <Lbl label={label} hint={hint}><input type="text" className="in" value={value || ''} readOnly /></Lbl>
      <p className="note">Zum Ändern braucht das Tool ein neues Recht bei Twitch.</p>
      <a className="btn" href="/auth/twitch/start">Neu verbinden</a>
    </div>
  );
}

// A click on a result only selects it; "Übernehmen" sets it. The server writes the caption once Twitch has taken the
// change, so `value` follows by itself. The list box is always there at one fixed height (five rows, the rest scrolls),
// so the card never changes size: before anything is typed it holds the most popular categories.
function Search({ label, hint, value, showCurrent = true }: PickerProps) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<TwitchCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<TwitchCategory | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    setLoading(true);
    const t = setTimeout(() => {
      fetch('/api/twitch/categories?q=' + encodeURIComponent(q.trim()))
        .then((r) => (r.ok ? (r.json() as Promise<TwitchCategory[]>) : []))
        .catch(() => [] as TwitchCategory[])
        .then((list) => { if (live) { setFound(list); setLoading(false); } });
    }, q.trim() ? SEARCH_DELAY : 0);
    return () => { live = false; clearTimeout(t); };
  }, [q]);

  const apply = () => {
    if (!selected || busy) return;
    setBusy(true);
    postJson('/api/twitch/category', selected)
      .then(() => { setSelected(null); setQ(''); })
      .catch(() => showToast('Kategorie konnte nicht gesetzt werden'))
      .then(() => setBusy(false));
  };

  return (
    <div>
      {showCurrent && <p className="ct" style={{ marginBottom: 12 }}>Kategorie: <span style={{ color: 'var(--p-accent)' }}>{value || '–'}</span></p>}
      <div className="inline nowrap">
        <Lbl label={label} className="grow">
          <input type="text" className="in" value={q} placeholder="Kategorie suchen"
                 onChange={(e) => { setQ(e.target.value); setSelected(null); }}
                 onKeyDown={(e) => { if (e.key === 'Enter') apply(); }} />
        </Lbl>
        <Btn variant="p" disabled={!selected || busy} onClick={apply}>Übernehmen</Btn>
      </div>
      {hint && <p className="note" style={{ margin: '6px 0 0' }}>{hint}</p>}
      <div role="listbox" aria-label="Kategorien" style={{ height: 5 * ROW, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 10, marginTop: 8 }}>
        {found.map((c) => {
          const on = selected?.id === c.id;
          return (
            <button key={c.id} type="button" role="option" aria-selected={on} className={on ? 'btn p' : 'btn g'} title={c.name} onClick={() => setSelected(c)}
                    style={{ display: 'flex', width: '100%', justifyContent: 'flex-start', minHeight: ROW, borderRadius: 0, border: 0, textAlign: 'left' }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
            </button>
          );
        })}
        {!loading && found.length === 0 && <p className="note" style={{ margin: 12 }}>Keine Kategorie gefunden</p>}
      </div>
    </div>
  );
}

// The stream category. Logged in to Twitch it is picked from Twitch's own list (free text could not be sent);
// without a login it is plain text for the game scene's caption.
export default function CategoryPicker(props: PickerProps) {
  const { status } = useSharedTwitch();
  if (status.state !== 'connected') return <FreeText {...props} />;
  if (!(status.scopes || []).includes(SCOPE)) return <Reconnect {...props} />;
  return <Search {...props} />;
}
