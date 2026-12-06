import { useMemo, type ReactNode } from 'react';
import { useStore } from '../../../state/store.ts';
import { activeSlot } from '../../../scenes/layouts/alertPlacement.ts';
import SourceCard from '../alerts/SourceCard.tsx';
import PlacementCard from '../alerts/PlacementCard.tsx';
import SnippetCard from '../alerts/SnippetCard.tsx';
import { useSharedTwitch } from '../../twitch/TwitchContext.ts';
import { snippetTexts, DEFAULT_ALERT_TEXTS, type SnippetText } from '../alerts/snippetTexts.ts';
import { ALERT_KINDS, mergeAlerts, type AlertSettings } from '../../alertKinds.ts';
import type { AlertKind } from '../../../../shared/types';
import { useAlertEmbed } from '../alerts/useAlertEmbed.ts';
import { resolveLook } from '../../../theme/look.ts';
import { savePatch } from '../../save.ts';

// The alert scene's settings, read from the global state, as the two columns of the scene page: source and position
// on the left; the theme snippets above the OBS note (`children`) on the right. The embed info is fetched here once
// and handed to the cards that need it.
// Stored alert settings over the defaults, the same merge as the Alerts panel; only label and note are needed.
function mergedTexts(defaults: AlertSettings | null | undefined, stored: AlertSettings | null | undefined): Record<AlertKind, SnippetText> {
  const merged = mergeAlerts((k) => DEFAULT_ALERT_TEXTS[k], defaults, stored);
  return Object.fromEntries(ALERT_KINDS.map(([k]) => [k, { label: merged[k].label, note: merged[k].note }])) as Record<AlertKind, SnippetText>;
}

export default function AlertSceneCard({ children }: { children?: ReactNode }) {
  const global = useStore().__global__;
  const twitch = useSharedTwitch();
  const { info, save, remove } = useAlertEmbed();
  const hasEmbed = info ? info[activeSlot(global?.alertSource)].set : false;
  const anyUrl = !!info && (info.donation.set || info.full.set);
  const look = useMemo(() => resolveLook(global), [global?.mainColor, global?.accentColor, global?.ground]); // eslint-disable-line react-hooks/exhaustive-deps -- only these three decide the snippet's look
  const copiedInputs = global?.snippetCopied ?? null;
  const defaults = twitch.defaults.alerts;
  const stored = global?.twitchAlerts;
  const texts = useMemo(() => (anyUrl ? snippetTexts(mergedTexts(defaults, stored)) : undefined), [anyUrl, defaults, stored]); // only the snippet card needs them
  return (
    <>
      <div style={{ flex: '1 1 380px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
        <SourceCard source={global?.alertSource} info={info} hasEmbed={hasEmbed} onSave={save} onRemove={remove} />
        <PlacementCard placement={global?.alertPlacement} size={global?.alertEmbedSize} hasEmbed={hasEmbed} />
      </div>
      <div style={{ flex: '1 1 460px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
        {texts && <SnippetCard texts={texts} look={look} copiedInputs={copiedInputs} onCopy={(v) => { savePatch('__global__', 'snippetCopied', v, false).catch(() => {}); }} />}
        {children}
      </div>
    </>
  );
}
