// Insert a placeholder chip at the cursor (or replace the selection). No selection = append.
export function insertAtCursor(value: string, selection: { start: number; end: number } | null, chip: string): { value: string; cursor: number } {
  const start = selection ? selection.start : value.length;
  const end = selection ? selection.end : value.length;
  return { value: value.slice(0, start) + chip + value.slice(end), cursor: start + chip.length };
}

export const CHIPS: [string, string][] = [
  ['{n}', 'Anzahl, Monate, Bits oder Zuschauer'], ['{tier}', 'Sub-Stufe'],
  ['{recipient}', 'Empfänger eines Geschenks'], ['{message}', 'Nachricht des Zuschauers']
];

const SAMPLE: Record<string, string> = { '{n}': '6', '{tier}': '1', '{recipient}': 'Empfänger', '{message}': 'Hallo!' };

// For the preview: show the placeholders as example values.
export function fillSample(text: unknown): string {
  return String(text || '').replace(/\{(n|tier|recipient|message)\}/g, (m) => SAMPLE[m] as string); // the pattern only matches the four keys
}
