import type { CommandConfig } from '../../../../shared/types';
import { useDraft, useLatest } from '../../useDraft.ts';
import { useRowIds } from '../../useRowIds.ts';
import { Btn, Icon, Eyebrow } from '../../ui/ui.tsx';
import { hasOpenPlaceholder, openPlaceholders } from './placeholders.ts';

const NEW_ROW: CommandConfig = { trigger: '!', reply: '', cooldownSeconds: 30, enabled: true };

function Row({ n, cmd, update, remove }: { n: number; cmd: CommandConfig; update: (part: Partial<CommandConfig>) => void; remove: () => void }) {
  const [trigger, onTrigger] = useDraft(cmd.trigger, (v) => update({ trigger: v }), { accept: (v) => v.trim() !== '', debounceMs: 400 });
  const [reply, onReply] = useDraft(cmd.reply, (v) => update({ reply: v }), { debounceMs: 400 });
  const [cool, onCool] = useDraft(cmd.cooldownSeconds, (v) => update({ cooldownSeconds: Number(v) }), {
    accept: (v) => v.trim() !== '' && Number.isFinite(Number(v)) && Number(v) >= 0,
    toProp: (v) => Number(v),
    debounceMs: 400
  });
  const bad = trigger.trim() !== '' && !trigger.startsWith('!');
  const name = trigger.trim() || 'Befehl ' + n;
  return (
    <tr>
      <td className="td">
        <input className="in mono" value={trigger} onChange={onTrigger} aria-label={'Trigger ' + n} aria-invalid={bad ? 'true' : undefined} />
        {bad && <span className="hint warn">Trigger sollte mit ! beginnen, sonst reagiert der Chat nicht darauf.</span>}
      </td>
      <td className="td">
        <input className="in" value={reply} onChange={onReply} aria-label={'Antwort ' + n}
               style={hasOpenPlaceholder(reply) ? { borderColor: 'var(--warn)' } : undefined} />
      </td>
      <td className="td">
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input className="in" value={cool} onChange={onCool} inputMode="numeric" aria-label={'Cooldown in Sekunden ' + n} style={{ width: 72 }} />s
        </span>
      </td>
      <td className="td"><input type="checkbox" className="sw" checked={cmd.enabled} aria-label={'Aktiv ' + n} onChange={(e) => update({ enabled: e.target.checked })} /></td>
      <td className="td"><Btn variant="g" className="icon" aria-label={'Befehl ' + name + ' entfernen'} onClick={remove}><Icon name="trash" /></Btn></td>
    </tr>
  );
}

export default function CommandsTable({ list, onSave }: { list: CommandConfig[]; onSave: (next: CommandConfig[]) => unknown }) {
  const latest = useLatest(list);
  const save = (next: CommandConfig[]) => { latest.set(next); Promise.resolve(onSave(next)).catch(() => latest.fail(next)); };
  const rows = useRowIds(list.length);
  const open = openPlaceholders(list);
  return (
    <section aria-labelledby="h-cmd" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="inline" style={{ alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div style={{ flex: '1 1 300px' }}>
          <Eyebrow>Chat &amp; Twitch</Eyebrow>
          <h1 id="h-cmd" style={{ margin: 0 }}>Chat-Befehle</h1>
          <p className="crumb" style={{ margin: '4px 0 0' }}>Der Bot antwortet im Chat. <span className="mono">{'{user}'}</span> wird durch den Namen des Chatters ersetzt.</p>
        </div>
        <Btn onClick={() => { rows.append(); save([...latest.get(), { ...NEW_ROW }]); }} style={{ flex: '0 0 auto' }}><Icon name="plus" size={16} />Befehl hinzufügen</Btn>
      </div>
      <div className="card">
        <table className="ctable">
          <thead>
            <tr>
              <th className="th" style={{ width: 170 }}>TRIGGER</th><th className="th">ANTWORT</th>
              <th className="th" style={{ width: 130 }}>COOLDOWN</th><th className="th" style={{ width: 70 }}>AKTIV</th>
              <th className="th" style={{ width: 56 }}><span className="sr-only">Entfernen</span></th>
            </tr>
          </thead>
          <tbody>
            {list.map((cmd, i) => {
              const id = rows.ids[i] as number; // useRowIds keeps one id per row
              return (
                <Row key={id} n={i + 1} cmd={cmd}
                     update={(part) => {
                       const at = rows.indexOf(id);
                       if (at >= 0) save(latest.get().map((c, j) => (j === at ? { ...c, ...part } : c)));
                     }}
                     remove={() => { const at = rows.indexOf(id); if (at < 0) return; rows.removeAt(at); save(latest.get().filter((_, j) => j !== at)); }} />
              );
            })}
          </tbody>
        </table>
      </div>
      {open.length > 0 && (
        <p className="hint warn" style={{ margin: 0, fontSize: 13 }}>
          Platzhalter in Antworten noch offen: {open.map((p, i) => <span key={p}>{i ? ', ' : ''}<span className="mono">{p}</span></span>)}
        </p>
      )}
    </section>
  );
}
