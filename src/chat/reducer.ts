// Pure state for the chat feed. Lines that are going away stay in the list, marked
// `leaving`, until their fade-out is done; only visible lines count against `max`.
import type { ChatMessage } from '../../shared/types';

export interface ChatState { messages: ChatMessage[] }
export type ChatAction =
  | { type: 'history'; messages: ChatMessage[]; max: number }
  | { type: 'message'; message: ChatMessage; max: number }
  | { type: 'delete' | 'remove'; id?: string | null }
  | { type: 'clearUser'; user?: string | null }
  | { type: 'clearAll' };

export const initialChat: ChatState = { messages: [] };

const visible = (messages: ChatMessage[]): ChatMessage[] => messages.filter((m) => !m.leaving);

function trim(messages: ChatMessage[], max: number): ChatMessage[] {
  let excess = visible(messages).length - max;
  if (excess <= 0) return messages;
  return messages.filter((m) => (m.leaving || excess-- <= 0));
}

const mark = (messages: ChatMessage[], pred: (m: ChatMessage) => boolean): ChatMessage[] => messages.map((m) => (pred(m) && !m.leaving ? { ...m, leaving: true } : m));

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'history':
      return { messages: trim(action.messages.slice(), action.max) };
    case 'message':
      if (state.messages.some((m) => m.id && m.id === action.message.id)) return state;
      return { messages: trim([...state.messages, action.message], action.max) };
    case 'delete':
      return { messages: mark(state.messages, (m) => m.id === action.id) };
    case 'clearUser':
      return { messages: mark(state.messages, (m) => m.user === action.user) };
    case 'clearAll':
      return { messages: mark(state.messages, () => true) };
    case 'remove':
      return state.messages.some((m) => m.id === action.id)
        ? { messages: state.messages.filter((m) => m.id !== action.id) }
        : state;
    default:
      return state;
  }
}
