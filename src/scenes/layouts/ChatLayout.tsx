import ChatFeed from '../../chat/ChatFeed.tsx';
import { resolveChat } from '../../chat/settings.ts';
import type { LayoutProps } from './types.ts';

export const ground = 'transparent';
export const copy = {};

// Standalone overlay: drop /scenes/chat/ onto a game scene as its own browser source.
export function Layout({ globals }: Pick<LayoutProps, 'globals'>) {
  return (
    <div className="chat-standalone" style={{ right: 48, bottom: 48, width: 496, height: 676 }}>
      <ChatFeed settings={resolveChat(globals.chat)} boxed />
    </div>
  );
}
