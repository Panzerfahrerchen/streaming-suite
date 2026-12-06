import { savePatch } from '../../save.ts';
import { Card } from '../../ui/ui.tsx';
import CategoryPicker from '../../twitch/CategoryPicker.tsx';

// The game scene's caption, which is also the Twitch category while logged in: one value, two places to edit it.
export default function CategoryCard({ kicker }: { kicker: string | undefined }) {
  const write = (name: string) => { savePatch('game', 'text', { kicker: name }, true).catch(() => {}); };
  return (
    <Card title={<>Kategorie: <span style={{ color: 'var(--p-accent)' }}>{kicker || '–'}</span></>} sub="Gilt für Twitch und die Game-Szene">
      <CategoryPicker label="Spielname" value={kicker} showCurrent={false} onCommit={write} />
    </Card>
  );
}
