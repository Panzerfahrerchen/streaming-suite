import { useMemo, useState, type ReactNode } from 'react';
import { Btn, Icon } from '../../ui/ui.tsx';
import { Link } from '../../../router/index.tsx';
import { hrefFor } from '../../routes.ts';
import { streamlabsCss, streamelementsCss, snippetInputs, STREAMLABS_VERIFIED } from './snippets.ts';
import { resolveLook, type Look } from '../../../theme/look.ts';
import { ALERT_KINDS } from '../../alertKinds.ts';
import { snippetTexts, variationNote, DEFAULT_ALERT_TEXTS, type SnippetKind, type SnippetText } from './snippetTexts.ts';

const KIND_OPTIONS: [SnippetKind, string][] = [...ALERT_KINDS, ['donation', 'Spende']];
const PRESETS = snippetTexts(DEFAULT_ALERT_TEXTS);

const STREAMLABS_STEPS = [
  'Unten den Alert-Typ wählen und die Box kopieren.',
  'In Streamlabs: Alert Box, Alert-Typ öffnen, „Custom HTML/CSS“ aktivieren, Reiter CSS: das CSS ganz oben einfügen (die @import-Zeile muss die erste sein, sonst laden die Schriften nicht).',
  'Message Template: nur {name} (bei Spenden: {name} · {amount}).',
  'Text Animation: Keine, Alert Animation: Fade In und Fade Out. Layout, Position, Bild und Font Settings sind egal, das CSS übernimmt sie.',
  'Das für jeden Alert-Typ einmal wiederholen.',
];
const STREAMELEMENTS_HELP = 'StreamElements: Overlay, Alertbox, Alert-Typ öffnen, „Enable custom CSS“ aktivieren und das CSS ganz oben einfügen (die @import-Zeile muss die erste sein).';

function CopyBox({ text, label, onCopied }: { text: string; label: string; onCopied?: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); onCopied?.(); } catch (_) { /* clipboard unavailable */ }
  };
  return (
    <>
      <textarea readOnly className="in mono snip-code" rows={8} value={text} aria-label={label} spellCheck={false} />
      <div><Btn onClick={copy}><Icon name={copied ? 'check' : 'copy'} /> {copied ? 'Kopiert' : 'Kopieren'}</Btn></div>
    </>
  );
}

function Block({ name, badge, help, css, form, onCopied }: { name: string; badge: string; help: ReactNode; css: string; form?: ReactNode; onCopied?: () => void }) {
  return (
    <section style={{ display: 'grid', gap: 10 }}>
      <div className="snip-head">
        <h4 style={{ margin: 0 }}>{name}</h4>
        <span className="badge">{badge}</span>
      </div>
      <details className="howto">
        <summary>So richtest du es ein</summary>
        {help}
      </details>
      {form}
      <CopyBox text={css} label={name + ' CSS'} onCopied={onCopied} />
    </section>
  );
}

// Streamlabs: the CSS draws label and note per alert type. The texts are not edited here: they come from the Alerts
// screen (the alert settings), shown read-only under the type select, with a link to change them there.
function StreamlabsBlock({ texts, verified, look, onCopied }: { texts: Record<SnippetKind, SnippetText>; verified: boolean; look: Look; onCopied?: () => void }) {
  const [kind, setKind] = useState<SnippetKind>('follow');
  const cur = texts[kind];
  const variation = variationNote(kind);
  const css = useMemo(() => streamlabsCss({ label: cur.label, note: cur.note, look }), [cur.label, cur.note, look]);
  const form = (
    <div style={{ display: 'grid', gap: 8 }}>
      <select className="in" aria-label="Alert-Typ" value={kind} onChange={(e) => setKind(e.target.value as SnippetKind)}>
        {KIND_OPTIONS.map(([k, title]) => <option key={k} value={k}>{title}</option>)}
      </select>
      <p className="note" style={{ margin: 0 }}>
        {'Zeile: ' + cur.label + ' · Notiz: ' + cur.note}
        {kind !== 'donation' && <>{' '}<Link to={hrefFor('alerts')}>Texte in den Alerts bearbeiten</Link></>}
      </p>
      {variation && <p className="note" style={{ margin: 0 }}>{variation}</p>}
    </div>
  );
  const help = <ol className="note">{STREAMLABS_STEPS.map((t) => <li key={t}>{t}</li>)}</ol>;
  return <Block name="Streamlabs" badge={verified ? 'getestet' : 'noch nicht im Editor bestätigt'} help={help} css={css} form={form} onCopied={onCopied} />;
}

// `look`: the user's colours (the CSS is generated from them). `copiedInputs`: what the last "Kopieren" was made from (see
// snippetInputs), so the card can tell that the colours changed since; `onCopy` stores it.
export default function SnippetCard({ streamlabsVerified = STREAMLABS_VERIFIED, texts = PRESETS, look, copiedInputs = null, onCopy }: { streamlabsVerified?: boolean; texts?: Record<SnippetKind, SnippetText>; look?: Look; copiedInputs?: string | null; onCopy?: (inputs: string) => void }) {
  const current = useMemo(() => look ?? resolveLook({}), [look]);
  const inputs = snippetInputs(current);
  const seElements = useMemo(() => streamelementsCss(current), [current]);
  const changed = !!copiedInputs && copiedInputs !== inputs;
  const copied = () => onCopy?.(inputs);
  return (
    <div className="card" style={{ display: 'grid', gap: 20 }}>
      <h3 style={{ margin: 0 }}>Theme für deinen Alert-Anbieter</h3>
      {changed && (
        <div role="status" className="snip-changed">
          <span className="dot" aria-hidden="true" />
          <span><b>Farben geändert seit dem letzten Kopieren.</b> Das eingefügte CSS in Streamlabs zeigt noch die alten Farben. Kopiere es neu und füge es für jeden Alert-Typ wieder ein.</span>
        </div>
      )}
      <StreamlabsBlock texts={texts} verified={streamlabsVerified} look={current} onCopied={copied} />
      <Block name="StreamElements" badge="nicht getestet: nur Streamlabs wurde bisher geprüft"
        help={<p className="note" style={{ margin: 0 }}>{STREAMELEMENTS_HELP}</p>} css={seElements} onCopied={copied} />
    </div>
  );
}
