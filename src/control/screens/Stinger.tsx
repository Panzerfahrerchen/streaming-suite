import StingerCard from './setup/StingerCard.tsx';
import { Eyebrow } from '../ui/ui.tsx';

export function StingerView() {
  return (
    <div className="page">
      <Eyebrow>Einrichtung</Eyebrow>
      <h1>Stinger-Übergang</h1>
      <p className="crumb">Das Übergangsvideo für OBS: Datei wählen, Pfad kopieren, einbinden.</p>

      <section aria-labelledby="h-st" className="stack">
        <h2 className="sec" id="h-st">STINGER-ÜBERGANG</h2>
        <StingerCard />
      </section>
    </div>
  );
}

export const title = 'Stinger-Übergang';

export function Screen() {
  return <StingerView />;
}
