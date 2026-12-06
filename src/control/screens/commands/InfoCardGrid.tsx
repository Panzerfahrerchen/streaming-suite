import type { InfoCard, InfoCardConfig } from '../../../../shared/types';
import { useDraft, useLatest } from '../../useDraft.ts';
import { useRowIds } from '../../useRowIds.ts';
import { Btn, Icon, Lbl } from '../../ui/ui.tsx';

const EMPTY: InfoCard = { command: '', title: '', sub: '', note: '' };

function Field({ label, value, onCommit, mono, wide, placeholder }: { label: string; value: string | undefined; onCommit: (value: string) => void; mono?: boolean; wide?: boolean; placeholder?: string }) {
  const [v, onChange] = useDraft(value || '', onCommit, { debounceMs: 400 });
  return (
    <Lbl label={label} className={wide ? 'wide' : undefined}>
      <input className={'in' + (mono ? ' mono' : '')} value={v} onChange={onChange} placeholder={placeholder} />
    </Lbl>
  );
}

function NumField({ label, value, onCommit }: { label: string; value: number; onCommit: (value: number) => void }) {
  const [v, onChange] = useDraft(value, (x) => onCommit(Number(x)), {
    accept: (x) => x.trim() !== '' && Number.isFinite(Number(x)) && Number(x) > 0, toProp: Number, debounceMs: 400
  });
  return (
    <Lbl label={label}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <input className="in" value={v} onChange={onChange} inputMode="numeric" style={{ width: 72 }} />s
      </span>
    </Lbl>
  );
}

function CardTile({ n, card, set, remove }: { n: number; card: InfoCard; set: (field: keyof InfoCard, value: string) => void; remove: () => void }) {
  const empty = !card.title;
  return (
    <article className="card" style={{ padding: 16, gap: 12, borderColor: empty ? 'var(--warn)' : undefined }}>
      <div className="ch" style={{ alignItems: 'center' }}>
        <span style={{ fontWeight: 700 }}>Karte {n}{empty && <span style={{ fontWeight: 500, color: 'var(--warn)', fontSize: 13 }}> · noch leer</span>}</span>
        <Btn variant="g" className="icon" aria-label={'Karte ' + n + ' entfernen'} onClick={remove}><Icon name="trash" size={16} /></Btn>
      </div>
      <div style={{ borderRadius: 8, background: 'var(--ground)', border: '1px ' + (empty ? 'dashed var(--ui-border)' : 'solid var(--line)'), padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 2, minHeight: 104, justifyContent: 'center' }}>
        <span className="mono" style={{ color: 'var(--p-main)' }}>{card.command}</span>
        {empty ? <span className="note">Titel fehlt</span> : (
          <>
            <span style={{ fontSize: 20, fontWeight: 800, textTransform: 'uppercase', fontStretch: '110%' }}>{card.title}</span>
            {card.sub && <span style={{ fontSize: 13, color: 'var(--body)' }}>{card.sub}</span>}
            {card.note && <span style={{ fontFamily: "'Caveat Brush', cursive", color: 'var(--p-accent)', fontSize: 14, transform: 'rotate(-3deg)', alignSelf: 'flex-end' }}>{card.note}</span>}
          </>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        <Field label="Befehl" mono value={card.command} onCommit={(v) => set('command', v)} />
        <Field label="Marker-Notiz" value={card.note} onCommit={(v) => set('note', v)} />
        <Field label="Titel" wide placeholder="z. B. Folg mir auf …" value={card.title} onCommit={(v) => set('title', v)} />
        <Field label="Untertitel" wide value={card.sub} onCommit={(v) => set('sub', v)} />
      </div>
    </article>
  );
}

export default function InfoCardGrid({ config, onSave }: { config: InfoCardConfig; onSave: (next: InfoCardConfig) => unknown }) {
  const latest = useLatest(config);
  const save = (next: InfoCardConfig) => { latest.set(next); Promise.resolve(onSave(next)).catch(() => latest.fail(next)); };
  const put = (part: Partial<InfoCardConfig>) => save({ ...latest.get(), ...part });
  const rows = useRowIds(config.cards.length);
  const setCard = (id: number) => (field: keyof InfoCard, value: string) => {
    const at = rows.indexOf(id);
    if (at >= 0) put({ cards: latest.get().cards.map((c, j) => (j === at ? { ...c, [field]: value } : c)) });
  };
  return (
    <section aria-labelledby="h-info" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="inline" style={{ alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <div style={{ flex: '1 1 300px' }}>
          <h2 id="h-info" style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Info-Karten</h2>
          <p className="crumb" style={{ margin: '4px 0 0' }}>Laufen nacheinander auf Starting, Pause, Ending und Just Chatting.</p>
        </div>
        {/* plain flex, not .inline: .inline > * gives each field a 140px basis, so the pair wrapped into a tall stack */}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flex: '0 0 auto' }}>
          <NumField label="Sichtbar für" value={config.showSeconds} onCommit={(v) => put({ showSeconds: v })} />
          <NumField label="Pause dazwischen" value={config.gapSeconds} onCommit={(v) => put({ gapSeconds: v })} />
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(340px, 100%), 1fr))', gap: 16 }}>
        {config.cards.map((card, i) => {
          const id = rows.ids[i] as number; // useRowIds keeps one id per row
          return (
            <CardTile key={id} n={i + 1} card={card} set={setCard(id)}
                      remove={() => { const at = rows.indexOf(id); if (at < 0) return; rows.removeAt(at); put({ cards: latest.get().cards.filter((_, j) => j !== at) }); }} />
          );
        })}
        <button type="button" className="card add-tile" onClick={() => { rows.append(); put({ cards: [...latest.get().cards, { ...EMPTY }] }); }}>
          <Icon name="plus" />Karte hinzufügen
        </button>
      </div>
    </section>
  );
}
