import { useSyncExternalStore } from 'react';

// One short message in the top bar after a live action ("Test-Alert „Raid“ gesendet").
let text: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };

export function showToast(message: string): void {
  text = message;
  clearTimeout(timer);
  timer = setTimeout(() => { text = null; emit(); }, 3000);
  emit();
}

export const getToast = (): string | null => text;

export function useToast(): string | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => text, () => null);
}
