import { describe, it, expect, vi } from 'vitest';

import { CommandRunner, DEFAULT_COMMANDS, resolveCommands } from './commands.js';

const msg = (text, user = 'alice', displayName = 'Alice') => ({ user, displayName, text });

function setup(over = {}) {
  let t = 1000000;
  const send = vi.fn(() => Promise.resolve());
  const commands = over.commands || resolveCommands(null);
  const r = new CommandRunner({ getCommands: () => commands, send, getOwnLogin: () => 'owner', now: () => t });
  return { r, send, advance: (ms) => { t += ms; } };
}

describe('resolveCommands', () => {
  it('falls back to defaults when not an array', () => {
    expect(resolveCommands(undefined)).toEqual(DEFAULT_COMMANDS);
    expect(DEFAULT_COMMANDS.map((c) => c.trigger)).toEqual(['!discord', '!socials', '!lurk']);
  });
  it('fills defaults and drops entries without a trigger', () => {
    expect(resolveCommands([{ trigger: '!a', reply: 'x' }, { reply: 'y' }, null])).toEqual([
      { trigger: '!a', reply: 'x', cooldownSeconds: 30, enabled: true }
    ]);
  });
});

describe('CommandRunner', () => {
  it('replies case-insensitively with trailing text', () => {
    const { r, send } = setup();
    r.handle(msg('!Discord please'));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toContain('Discord');
  });
  it('does not match a longer word', () => {
    const { r, send } = setup();
    r.handle(msg('!discordx'));
    expect(send).not.toHaveBeenCalled();
  });
  it('enforces the per-command cooldown', () => {
    const { r, send, advance } = setup();
    r.handle(msg('!discord'));
    advance(10000); r.handle(msg('!discord'));
    expect(send).toHaveBeenCalledTimes(1);
    advance(21000); r.handle(msg('!discord'));
    expect(send).toHaveBeenCalledTimes(2);
  });
  it('caps replies globally to 1 per 2 s; the loser keeps no cooldown', () => {
    const { r, send, advance } = setup();
    r.handle(msg('!discord'));
    advance(500); r.handle(msg('!socials'));
    expect(send).toHaveBeenCalledTimes(1);
    advance(2000); r.handle(msg('!socials'));
    expect(send).toHaveBeenCalledTimes(2);
  });
  it('lets the owner trigger commands', () => {
    const { r, send } = setup();
    r.handle(msg('!discord', 'owner', 'Owner'));
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('ignores the echo of its own reply from the owner, only within 60 s', () => {
    const cmds = [{ trigger: '!ping', reply: '!ping', cooldownSeconds: 0, enabled: true }];
    const a = setup({ commands: cmds });
    a.r.handle(msg('!ping', 'alice'));
    expect(a.send).toHaveBeenCalledTimes(1);
    a.advance(3000);
    a.r.handle(msg('!ping', 'owner', 'Owner'));
    expect(a.send).toHaveBeenCalledTimes(1);
    const b = setup({ commands: cmds });
    b.r.handle(msg('!ping', 'alice'));
    b.advance(61000);
    b.r.handle(msg('!ping', 'owner', 'Owner'));
    expect(b.send).toHaveBeenCalledTimes(2);
  });
  it('echo guard needs an exact owner message; non-owners are unaffected', () => {
    const cmds = [{ trigger: '!ping', reply: '!ping', cooldownSeconds: 0, enabled: true }];
    const { r, send, advance } = setup({ commands: cmds });
    r.handle(msg('!ping', 'alice'));
    advance(3000);
    r.handle(msg('!ping', 'bob'));
    expect(send).toHaveBeenCalledTimes(2);
    advance(3000);
    r.handle(msg('!ping extra', 'owner'));
    expect(send).toHaveBeenCalledTimes(3);
  });
  it('replaces {user} with the display name, all occurrences, no $ patterns', () => {
    const { r, send } = setup({ commands: [{ trigger: '!x', reply: '{user} and {user} {other}', cooldownSeconds: 30, enabled: true }] });
    r.handle(msg('!x', 'a', "$& $1 $'"));
    expect(send).toHaveBeenCalledWith("$& $1 $' and $& $1 $' {other}");
  });
  it('lurk greets the user and never echoes other input', () => {
    const { r, send } = setup();
    r.handle(msg('!lurk secret stuff'));
    expect(send.mock.calls[0][0]).toContain('Alice');
    expect(send.mock.calls[0][0]).not.toContain('secret');
  });
  it('ignores disabled commands and empty replies', () => {
    const { r, send } = setup({ commands: [
      { trigger: '!a', reply: 'x', enabled: false }, { trigger: '!b', reply: '' }
    ] });
    r.handle(msg('!a')); r.handle(msg('!b'));
    expect(send).not.toHaveBeenCalled();
  });
  it('does not throw when send rejects or throws', async () => {
    const send = vi.fn(() => Promise.reject(new Error('x')));
    const r = new CommandRunner({ getCommands: () => resolveCommands(), send, getOwnLogin: () => null });
    expect(() => r.handle(msg('!discord'))).not.toThrow();
    await new Promise((res) => setTimeout(res, 0));
    const r2 = new CommandRunner({ getCommands: () => resolveCommands(), send: () => { throw new Error('y'); }, getOwnLogin: () => null });
    expect(() => r2.handle(msg('!discord'))).not.toThrow();
    expect(() => r2.handle(null)).not.toThrow();
  });
});
