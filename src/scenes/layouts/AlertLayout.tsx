import type { LayoutProps } from './types.ts';
import { AlertEmbed } from '../../usables/alert/AlertEmbed.tsx';
import { nativeBox, slideFrom, activeSlot, resolvePlacement, resolveEmbedSize } from './alertPlacement.ts';

export const ground = 'transparent';
export const copy = {};

export function Layout({ slots, globals }: Pick<LayoutProps, 'slots' | 'globals'>) {
  const placement = resolvePlacement(globals.alertPlacement);
  const size = resolveEmbedSize(globals.alertEmbedSize);
  const embed = globals.alertEmbed;
  const rev = Number(embed?.rev) || 0;

  // One alert source at a time: third-party shows only the full embed, native may add the donation embed.
  if (activeSlot(globals.alertSource) === 'full') {
    return embed?.full ? <AlertEmbed slot="full" rev={rev} placement={placement} size={size} /> : null;
  }
  const { left, right, top, bottom, transform } = nativeBox(placement);
  return (
    <>
      <div style={{ position: 'absolute', left, right, top, bottom, transform }} data-from={slideFrom(placement)}>{slots.alert}</div>
      {embed?.donation && <AlertEmbed slot="donation" rev={rev} placement={placement} size={size} />}
    </>
  );
}
