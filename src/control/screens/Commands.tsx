import type { CommandConfig, InfoCardConfig } from '../../../shared/types';
import { useStore } from '../../state/store.ts';
import { useTwitch } from '../twitch/useTwitch.ts';
import { resolveInfocard } from '../../usables/infocard/InfoCard.tsx';
import { savePatch } from '../save.ts';
import CommandsTable from './commands/CommandsTable.tsx';
import InfoCardGrid from './commands/InfoCardGrid.tsx';

export function CommandsView({ commands, info, onCommands, onInfo }: {
  commands: CommandConfig[]; info: InfoCardConfig; onCommands: (next: CommandConfig[]) => unknown; onInfo: (next: InfoCardConfig) => unknown;
}) {
  return (
    <div className="page" style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
      <CommandsTable list={commands} onSave={onCommands} />
      <InfoCardGrid config={info} onSave={onInfo} />
    </div>
  );
}

export const title = 'Befehle & Info-Karten';

export function Screen() {
  const twitch = useTwitch();
  const globals = useStore().__global__ || {};
  const stored = globals.twitchCommands as CommandConfig[] | undefined; // stored entries may be partial (a stored array replaces the defaults entirely)
  const dflt = twitch.defaults.commands;
  const commands = Array.isArray(stored) ? stored : (Array.isArray(dflt) ? dflt : []);
  return (
    <CommandsView
      commands={commands}
      info={resolveInfocard(globals.infocard)}
      onCommands={(next) => savePatch('__global__', 'twitchCommands', next, false)}
      onInfo={(next) => savePatch('__global__', 'infocard', next, false)}
    />
  );
}
