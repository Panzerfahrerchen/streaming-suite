import { useState } from 'react';
import type { ChatSettings } from '../../../../shared/types';
import { useChatStatus } from '../../../chat/useChat.ts';
import { useDraft, useLatest } from '../../useDraft.ts';
import { savePatch } from '../../save.ts';
import { Lbl } from '../../ui/ui.tsx';
import StatusHead from './StatusHead.tsx';
import { toUserList, fromUserList, addUsers } from './hiddenUsers.ts';

const MODE = { anonymous: 'anonym, nur lesen', token: 'mit Login' };

type DraftProps = { label: string; hint?: string } & (
  | { number: true; value: number; onCommit: (value: number) => void }
  | { number?: false; value: string; onCommit: (value: string) => void }
);

function Draft({ label, hint, value, onCommit, number }: DraftProps) {
  const commit = onCommit as (value: string | number) => void; // number says which of the two it is
  const [v, onChange] = useDraft(value, (x) => commit(number ? Number(x) : x.trim()), {
    accept: number ? (x) => x.trim() !== '' && Number.isFinite(Number(x)) && Number(x) >= 0 : (x) => x.trim() !== '',
    toProp: number ? Number : (x) => x.trim(),
    debounceMs: 400
  });
  return (
    <Lbl label={label} hint={hint}>
      <input className="in" value={v} onChange={onChange} inputMode={number ? 'numeric' : undefined} />
    </Lbl>
  );
}

// lockedChannel: the logged-in Twitch channel. The chat has to read exactly that one (commands only run there), so it is shown, not editable.
export default function ChatSetupCard({ settings, lockedChannel = null }: { settings: ChatSettings; lockedChannel?: string | null }) {
  const status = useChatStatus();
  const latest = useLatest(settings);
  const [draft, setDraft] = useState('');
  const save = (field: keyof ChatSettings, value: ChatSettings[keyof ChatSettings]) => {
    const next = { ...latest.get(), [field]: value };
    latest.set(next);
    savePatch('__global__', 'chat', next, false).catch(() => latest.fail(next));
  };
  const users = toUserList(settings.hiddenUsers);
  const saveUsers = (list: string[]) => save('hiddenUsers', fromUserList(list));
  const commit = () => { if (draft.trim()) { saveUsers(addUsers(toUserList(latest.get().hiddenUsers), draft)); setDraft(''); } };
  const ok = status.state === 'connected';
  const text = (ok ? 'Verbunden' : status.state === 'reconnecting' ? 'Verbindet neu …' : 'Offline')
    + ' · ' + (MODE[status.mode] || status.mode) + ' · für Just Chatting und das Chat-Overlay';

  return (
    <article id="chat" className="card">
      <StatusHead ok={ok} title="Chat" text={text} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
        {lockedChannel
          ? <Lbl label="Kanal" hint="Vom Twitch-Login vorgegeben"><input className="in" value={lockedChannel} readOnly aria-readonly="true" /></Lbl>
          : <Draft label="Kanal" value={settings.channel} onCommit={(v) => save('channel', v)} />}
        <Draft label="Max. Nachrichten" hint="Ältere blenden oben aus" number value={settings.maxMessages} onCommit={(v) => save('maxMessages', Math.min(30, Math.max(1, v)))} />
        <Draft label="Lebensdauer in Sekunden" hint="0 = bleibt stehen" number value={settings.lifetimeSeconds} onCommit={(v) => save('lifetimeSeconds', v)} />
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600, fontSize: 14, minHeight: 40 }}>
        <input type="checkbox" className="sw" checked={settings.hideCommands} onChange={(e) => save('hideCommands', e.target.checked)} />
        !Befehle im Overlay ausblenden
      </label>
      <div className="lbl">
        <span id="hidden-users-l">Ausgeblendete Nutzer</span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: 8, borderRadius: 8, border: '1px solid var(--ui-border)', background: 'var(--field)' }}>
          {users.map((name) => (
            <span className="tag" key={name}>{name}
              <button type="button" aria-label={name + ' entfernen'} onClick={() => saveUsers(toUserList(latest.get().hiddenUsers).filter((n) => n !== name))}>✕</button>
            </span>
          ))}
          <input aria-labelledby="hidden-users-l" placeholder="Name + Enter" value={draft} onChange={(e) => setDraft(e.target.value)}
                 onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit(); } }} onBlur={commit}
                 style={{ flex: '1 1 140px', minHeight: 30, border: 0, background: 'transparent', color: 'var(--text)', font: "400 14px 'Instrument Sans', system-ui, sans-serif", outline: 'none' }} />
        </div>
      </div>
    </article>
  );
}
