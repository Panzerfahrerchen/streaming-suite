import type { SceneEntry } from '../../../../shared/types';
import { registry } from '../../../usables/registry.ts';

export type FieldKind = 'text' | 'textarea' | 'duration' | 'position' | 'obsScene' | 'category';
export interface FormField { usable: 'text' | 'timer' | 'cam'; key: string; kind: FieldKind; label: string; hint?: string; placeholder?: string }
export interface FormCard { title: string; grid?: boolean; fields: FormField[] }
type Copy = { label: string; hint?: string };

// Which fields each scene layout offers in the editor. `usable` picks the state slice
// (text -> 'text', timer -> 'timer.config', cam -> 'cam.update'); `key` is the field in it.
// kinds: text | textarea | duration | position | obsScene | category
const TEXT = (kicker: Copy | null, headline: Copy | null, note: Copy | null, kickerKind: FieldKind = 'text', extra: FormField[] = []): FormCard => ({
  title: 'TEXT',
  fields: [
    kicker && { usable: 'text', key: 'kicker', kind: kickerKind, ...kicker },
    headline && { usable: 'text', key: 'headline', kind: 'textarea', ...headline },
    note && { usable: 'text', key: 'note', kind: 'text', ...note },
    ...extra
  ].filter((x): x is FormField => !!x)
});

// The footer line of Starting and Ending; the left side follows the channel until it is edited.
const FOOTER: FormField[] = [
  { usable: 'text', key: 'footerLeft', kind: 'text', label: 'Fußzeile links', hint: 'Leer lassen blendet die Seite aus' },
  { usable: 'text', key: 'footerRight', kind: 'text', label: 'Fußzeile rechts' }
];

const KICKER = { label: 'Kicker', hint: 'Kleine Zeile über der Überschrift' };
const HEADLINE = { label: 'Überschrift', hint: 'Zeilenumbruch = neue Zeile im Bild' };

export const FORMS: Record<string, FormCard[]> = {
  starting: [
    TEXT(KICKER, HEADLINE, { label: 'Marker-Notiz', hint: 'Handschriftlich, oben rechts' }, 'text', FOOTER),
    {
      title: 'COUNTDOWN',
      grid: true,
      fields: [
        { usable: 'timer', key: 'seconds', kind: 'duration', label: 'Standarddauer', placeholder: 'mm:ss' },
        { usable: 'timer', key: 'note', kind: 'text', label: 'Notiz zum Timer' },
        { usable: 'timer', key: 'doneText', kind: 'text', label: 'Text bei Ablauf' },
        { usable: 'timer', key: 'doneNote', kind: 'text', label: 'Notiz bei Ablauf' }
      ]
    }
  ],
  intermission: [TEXT(KICKER, HEADLINE, { label: 'Marker-Notiz', hint: 'Auf dem Klebeband' }, 'text', [{ usable: 'text', key: 'slot', kind: 'text', label: 'Text unter der Überschrift', hint: 'Zum Beispiel ein Chat-Befehl' }])],
  ending: [TEXT(KICKER, HEADLINE, { label: 'Marker-Notiz' }, 'text', FOOTER)],
  talk: [
    TEXT({ label: 'Kategorie-Chip' }, { label: 'Namensschild', hint: 'Zeilenumbruch = neue Zeile im Bild' }, { label: 'Marker-Notiz' }),
    { title: 'KAMERA', fields: [{ usable: 'cam', key: 'obsScene', kind: 'obsScene', label: 'OBS-Szene', placeholder: 'wie der Szenenname' }] }
  ],
  game: [
    TEXT({ label: 'Spielname' }, { label: 'Namensschild', hint: 'Zeilenumbruch = neue Zeile im Bild' }, null, 'category'),
    {
      title: 'KAMERA',
      fields: [
        { usable: 'cam', key: 'position', kind: 'position', label: 'Position' },
        { usable: 'cam', key: 'obsScene', kind: 'obsScene', label: 'OBS-Szene', placeholder: 'wie der Szenenname' }
      ]
    }
  ],
  chat: [],
  alert: []
};

// state event (the patch keyPath) per usable
export const KEYPATH: Record<FormField['usable'], string> = { text: 'text', timer: 'timer.config', cam: 'cam.update' };

// Write an empty slice for every usable of a scene: the scene falls back to the
// layout/usable defaults (the German copy) again.
export function resetScene(id: string, scene: SceneEntry, patchFn: (scene: string, keyPath: string, value: unknown, merge?: boolean) => Promise<unknown>): Promise<unknown[]> {
  const writes: Promise<unknown>[] = [];
  for (const raw of scene.usables || []) {
    const u = registry[raw instanceof Object ? raw.usable : raw];
    if (u) writes.push(patchFn(id, u.stateEvent, {}, false));
  }
  return Promise.all(writes);
}
