import type { ChatMessage, ChatRole } from '../../shared/types.js';

// Fake chat lines for the panel's "Test message" button: rotates Viewer / Sub 6 / VIP / Mod,
// each with one Twitch emote (Kappa, id 25), so the look can be checked offline.
const KINDS: { user: string; displayName: string; roles: ChatRole[]; subMonths: number; text: string }[] = [
  { user: 'zuschauer42', displayName: 'Zuschauer42', roles: [], subMonths: 0, text: 'Moin zusammen' },
  { user: 'kettenfett', displayName: 'Kettenfett', roles: ['subscriber'], subMonths: 6, text: 'Was geht heute' },
  { user: 'tankwart', displayName: 'Tankwart', roles: ['vip'], subMonths: 0, text: 'Starker Stream' },
  { user: 'modmaus', displayName: 'ModMaus', roles: ['moderator'], subMonths: 0, text: 'Willkommen im Chat' }
];

function testMessage(n: number): ChatMessage {
  const k = KINDS[n % KINDS.length] as (typeof KINDS)[number]; // the index is always in range
  return {
    id: 'test-' + n + '-' + Date.now(),
    user: k.user,
    displayName: k.displayName,
    color: '',
    roles: k.roles,
    subMonths: k.subMonths,
    parts: [{ type: 'text', text: k.text + ' ' }, { type: 'emote', id: '25', alt: 'Kappa' }],
    text: k.text + ' Kappa',
    action: false
  };
}

export { testMessage };
