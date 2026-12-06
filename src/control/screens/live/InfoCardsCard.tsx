import type { InfoCard, InfoCardConfig } from '../../../../shared/types';
import { Link } from '../../../router/index.tsx';
import { command } from '../../../state/useLive.ts';
import { showToast } from '../../shell/toast.ts';
import { hrefFor } from '../../routes.ts';
import { Card, Btn } from '../../ui/ui.tsx';
import { INFOCARD_SCENES } from './helpers.ts';

export default function InfoCardsCard({ config }: { config: InfoCardConfig }) {
  const show = (index: number, card: InfoCard) => {
    INFOCARD_SCENES.forEach((id) => command(id, 'infocard.show', { index }));
    showToast('Info-Karte ' + card.command + ' wird gezeigt');
  };
  return (
    <Card className="full" title="Info-Karten"
          sub={`Laufen nacheinander auf Starting, Pause, Ending und Just Chatting · je ${config.showSeconds} s, alle ${config.gapSeconds} s`}
          actions={<Link className="btn g" to={hrefFor('commands')}>Bearbeiten</Link>}>
      <div>
        {config.cards.length === 0 && <p className="note" style={{ margin: 0 }}>Noch keine Karten.</p>}
        {config.cards.map((c, i) => {
          const empty = !c.title;
          return (
            <div className="row" key={i}>
              <span style={{ display: 'flex', gap: 12, alignItems: 'center', minWidth: 0, flexWrap: 'wrap' }}>
                <span className="kbd">{c.command || '(kein Befehl)'}</span>
                {empty
                  ? <span style={{ color: 'var(--warn)' }}>Titel fehlt – Karte ist leer</span>
                  : <><span>{c.title}</span>{c.sub && <span className="note">{c.sub}</span>}</>}
              </span>
              {empty
                ? <Link className="btn g" to={hrefFor('commands')} style={{ minHeight: 32 }}>Ausfüllen</Link>
                : <Btn variant="g" style={{ minHeight: 32 }} onClick={() => show(i, c)}>Jetzt zeigen</Btn>}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
