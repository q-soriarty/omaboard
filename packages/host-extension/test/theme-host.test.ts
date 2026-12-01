import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOST_NAME, nativeTheme } from '../src/index';
import type { NativeApi } from '../src/index';

afterEach(() => {
  vi.useRealTimers();
});

const THEME = { type: 'theme', name: 'tokyo-night', mode: 'dark', colors: { accent: '#7aa2f7' }, font: 'JetBrainsMono Nerd Font' };

function fake(reply: () => Promise<unknown>): NativeApi & { calls: [string, object][] } {
  const calls: [string, object][] = [];
  return {
    calls,
    sendNativeMessage: (host, message) => {
      calls.push([host, message]);
      return reply();
    },
  };
}

describe('nativeTheme', () => {
  it('asks the host com.omaboard.theme for the theme, and hands over its reply as it came', async () => {
    const runtime = fake(() => Promise.resolve(THEME));
    expect(await nativeTheme(runtime).ask()).toBe(THEME);
    expect(HOST_NAME).toBe('com.omaboard.theme');
    expect(runtime.calls).toEqual([['com.omaboard.theme', { type: 'theme' }]]);
  });

  it('asks again on every question', async () => {
    const runtime = fake(() => Promise.resolve(THEME));
    const host = nativeTheme(runtime);
    await host.ask();
    await host.ask();
    expect(runtime.calls).toHaveLength(2);
  });

  it('rejects with the host\'s own message when it replies with an error', async () => {
    const host = nativeTheme(fake(() => Promise.resolve({ type: 'error', message: 'no active Omarchy theme with a colors.toml was found' })));
    await expect(host.ask()).rejects.toThrow('no active Omarchy theme with a colors.toml was found');
  });

  it('rejects with the browser\'s reason when no host is installed or the host exits', async () => {
    const missing = nativeTheme(fake(() => Promise.reject(new Error('Specified native messaging host not found.'))));
    await expect(missing.ask()).rejects.toThrow('Specified native messaging host not found.');
  });

  it('rejects when sending throws at once', async () => {
    const host = nativeTheme({
      sendNativeMessage: () => {
        throw new Error('Extension context invalidated.');
      },
    });
    await expect(host.ask()).rejects.toThrow('Extension context invalidated.');
  });

  it('rejects with a reason for anything else the host says', async () => {
    for (const reply of [undefined, null, 'theme', {}, { type: 'other' }, { type: 'error' }, { type: 'error', message: 4 }]) {
      await expect(nativeTheme(fake(() => Promise.resolve(reply))).ask(), JSON.stringify(reply)).rejects.toThrow('not a theme');
    }
  });

  it('gives up on a host that never answers', async () => {
    vi.useFakeTimers();
    const asked = nativeTheme(fake(() => new Promise<never>(() => undefined)), 1000).ask();
    const outcome = expect(asked).rejects.toThrow('did not answer in time');
    await vi.advanceTimersByTimeAsync(1000);
    await outcome;
  });

  it('leaves no timer behind once the host has answered', async () => {
    vi.useFakeTimers();
    await nativeTheme(fake(() => Promise.resolve(THEME)), 1000).ask();
    expect(vi.getTimerCount()).toBe(0);
  });
});
