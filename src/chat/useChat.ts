import { useEffect, useReducer, useRef, useState } from 'react';
import type { ChatMessage, ChatSettings, ChatSnapshot, ChatStatus } from '../../shared/types';
import { on } from '../state/commandBus.ts';
import { chatReducer, initialChat } from './reducer.ts';

const FADE_MS = 200;

// Chat events arrive over the existing SSE as __global__ commands (see state/useLive.js);
// the recent history comes from GET /api/chat so a reloaded browser source is not empty.
export function useChat(settings: ChatSettings): ChatMessage[] {
  const [state, dispatch] = useReducer(chatReducer, initialChat);
  const max = useRef(settings.maxMessages);
  max.current = settings.maxMessages;
  const lifetimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    let live = true;
    fetch('/api/chat')
      .then((r) => (r.ok ? (r.json() as Promise<ChatSnapshot>) : null)) // GET /api/chat
      .then((d) => { if (live && d && Array.isArray(d.messages)) dispatch({ type: 'history', messages: d.messages, max: max.current }); })
      .catch(() => {});
    const offs = [
      on('__global__', 'chat.message', (message) => dispatch({ type: 'message', message: message as ChatMessage, max: max.current })), // the server's chat.message payload
      on('__global__', 'chat.delete', (v) => dispatch({ type: 'delete', id: (v && (v as { id?: string }).id) as string | null | undefined })), // chat.delete payload: normally {id}; a falsy payload passes through as before
      on('__global__', 'chat.clearUser', (v) => dispatch({ type: 'clearUser', user: (v && (v as { user?: string }).user) as string | null | undefined })), // chat.clearUser payload: normally {user}; a falsy payload passes through as before
      on('__global__', 'chat.clearAll', () => dispatch({ type: 'clearAll' }))
    ];
    const timers = lifetimers.current;
    return () => { live = false; offs.forEach((off) => off()); timers.forEach(clearTimeout); timers.clear(); };
  }, []);

  // lines that are going away are removed once their fade-out has played
  useEffect(() => {
    const ids = state.messages.filter((m) => m.leaving).map((m) => m.id);
    if (!ids.length) return undefined;
    const t = setTimeout(() => ids.forEach((id) => dispatch({ type: 'remove', id })), FADE_MS);
    return () => clearTimeout(t);
  }, [state.messages]);

  // optional lifetime: each line fades out N seconds after it first appeared
  useEffect(() => {
    const seconds = settings.lifetimeSeconds;
    const timers = lifetimers.current;
    if (!(seconds > 0)) { timers.forEach(clearTimeout); timers.clear(); return; }
    for (const m of state.messages) {
      if (m.leaving || timers.has(m.id)) continue;
      timers.set(m.id, setTimeout(() => { timers.delete(m.id); dispatch({ type: 'delete', id: m.id }); }, seconds * 1000));
    }
  }, [state.messages, settings.lifetimeSeconds]);

  return state.messages;
}

// Connection status for the panel: from GET /api/chat, then live from chat.status.
export function useChatStatus(): ChatStatus {
  const [status, setStatus] = useState<ChatStatus>({ state: 'offline', mode: 'anonymous', channel: '' });
  useEffect(() => {
    let live = true;
    fetch('/api/chat').then((r) => (r.ok ? (r.json() as Promise<ChatSnapshot>) : null)).then( // GET /api/chat
     (d) => { if (live && d && d.status) setStatus(d.status); }).catch(() => {});
    const off = on('__global__', 'chat.status', (s) => setStatus((prev) => ({ ...prev, ...(s as Pick<ChatStatus, 'state' | 'mode'>) }))); // chat.status payload
    return () => { live = false; off(); };
  }, []);
  return status;
}
