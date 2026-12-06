import { startTimer } from '../../../state/useLive.ts';
import { useCountdown } from '../../../usables/timer/useCountdown.ts';
import { showToast } from '../../shell/toast.ts';
import { Btn } from '../../ui/ui.tsx';

// Starts the scene's countdown with its default duration; reads "neu starten" while one is running.
export default function TimerStartButton({ id, seconds }: { id: string; seconds: number }) {
  const { running } = useCountdown(id, seconds);
  const go = () => (!(seconds >= 1)
    ? showToast('Erst eine Standarddauer eintragen')
    : startTimer(id, seconds)
    .then(() => showToast(running ? 'Timer neu gestartet' : 'Timer gestartet'))
    .catch(() => showToast('Timer konnte nicht gestartet werden')));
  return <Btn style={{ flex: '0 0 auto' }} onClick={go}>{running ? 'Timer neu starten' : 'Timer starten'}</Btn>;
}
