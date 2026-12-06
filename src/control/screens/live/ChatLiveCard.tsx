import { Link } from '../../../router/index.tsx';
import { useChatStatus } from '../../../chat/useChat.ts';
import { showToast } from '../../shell/toast.ts';
import { postJson } from '../../post.ts';
import { hrefFor } from '../../routes.ts';
import { Card, Btn, Icon, Pill } from '../../ui/ui.tsx';
import { useSharedTwitch } from '../../twitch/TwitchContext.ts';
import { activeCommands, activityLabel, chatSubtitle } from './chatSummary.ts';

// commands: the stored chat commands (Global.twitchCommands), infoCards: how many info cards have a title.
export default function ChatLiveCard({ commands, infoCards }: { commands: unknown; infoCards: number }) {
  const status = useChatStatus();
  const twitch = useSharedTwitch();
  const login = twitch.status.state === 'connected' ? twitch.status.login : null;
  const post = (path: string, ok: string, fail: string) => postJson(path).then(() => showToast(ok)).catch(() => showToast(fail));
  const ok = status.state === 'connected';
  return (
    <Card title="Chat" sub={chatSubtitle({ mode: status.mode, channel: status.channel, login })}
          actions={<Pill tone={ok ? 'ok' : 'warn'}>{ok ? 'live' : status.state === 'reconnecting' ? 'verbindet' : 'offline'}</Pill>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Btn onClick={() => post('/api/chat/test', 'Testnachricht gesendet', 'Testnachricht fehlgeschlagen')} style={{ justifyContent: 'flex-start' }}><Icon name="send" />Testnachricht senden</Btn>
        <Btn variant="w" onClick={() => post('/api/chat/clear', 'Chat geleert', 'Chat leeren fehlgeschlagen')} style={{ justifyContent: 'flex-start' }}><Icon name="trash" />Chat auf dem Bildschirm leeren</Btn>
      </div>
      <p className="pushdown" style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{activityLabel(activeCommands(commands, twitch.loaded ? twitch.defaults.commands : undefined), infoCards)}</p>
      <p className="note" style={{ margin: 0, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
        Filter für Bots und !Befehle: <Link to={hrefFor('setup') + '#chat'}>Einrichtung › Chat</Link>
      </p>
    </Card>
  );
}
