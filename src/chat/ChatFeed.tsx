import type { ChatMessage, ChatPart, ChatRole, ChatSettings } from '../../shared/types';
import { useChat } from './useChat.ts';
import './chat.css';

const SAFE_ID = /^[a-zA-Z0-9_]+$/;
type TagRole = 'broadcaster' | 'moderator' | 'vip' | 'subscriber';
const TAGS: Record<TagRole, [string, string]> = { broadcaster: ['host', 'Host'], moderator: ['mod', 'Mod'], vip: ['vip', 'VIP'], subscriber: ['sub', 'Sub'] };

const TAG_ROLES = Object.keys(TAGS) as TagRole[]; // Object.keys is string[]; TAGS has exactly these keys

// The highest role decides the name colour: host > mod > vip > sub > viewer.
function primaryRole(roles: ChatRole[]): string {
  if (roles.includes('broadcaster')) return 'host';
  if (roles.includes('moderator')) return 'mod';
  if (roles.includes('vip')) return 'vip';
  if (roles.includes('subscriber')) return 'sub';
  return 'viewer';
}

// Chat text is untrusted: everything goes through React text nodes (never innerHTML), and
// an emote id must be plain [a-zA-Z0-9_] before it is allowed into an image URL.
function Part({ part }: { part: ChatPart }) {
  if (part.type === 'emote' && SAFE_ID.test(String(part.id))) {
    return <img className="emote" src={`https://static-cdn.jtvnw.net/emoticons/v2/${part.id}/default/dark/2.0`} alt={part.alt} height="28" />;
  }
  return part.type === 'emote' ? part.alt : part.text;
}

function ChatLine({ m }: { m: ChatMessage }) {
  const roles = Array.isArray(m.roles) ? m.roles : [];
  return (
    <div className={'chat-line' + (m.leaving ? ' leaving' : '')}>
      <span className="chat-head">
        {TAG_ROLES.filter((r) => roles.includes(r)).map((r) => (
          <span key={r} className={'chat-tag tag-' + TAGS[r][0]}>{TAGS[r][1]}</span>
        ))}
        <span className={'chat-name name-' + primaryRole(roles)}>{m.displayName}:</span>
      </span>{' '}
      <span className={'chat-text' + (m.action ? ' action name-' + primaryRole(roles) : '')}>
        {(m.parts || []).map((part, i) => <Part key={i} part={part} />)}
      </span>
    </div>
  );
}

// The lines only (no data): newest at the bottom, clipped at the top with a soft fade.
export function ChatList({ messages, boxed = false }: { messages: ChatMessage[]; boxed?: boolean }) {
  return (
    <div className={'chat-feed' + (boxed ? ' boxed' : '')} role="log" aria-label="Chat">
      {messages.map((m, i) => <ChatLine key={m.id || i} m={m} />)}
    </div>
  );
}

// Live chat: history + SSE events, rendered with the user's look.
export default function ChatFeed({ settings, boxed }: { settings: ChatSettings; boxed?: boolean }) {
  const messages = useChat(settings);
  return <ChatList messages={messages} boxed={boxed} />;
}
