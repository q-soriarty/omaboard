import type { ThemeHost } from '@omaboard/ui-omarchy';

/** The name the installer gives the native messaging host (`packages/host-native`), in its manifest and here. */
export const HOST_NAME = 'com.omaboard.theme';

/** The part of `chrome.runtime` the theme host needs; there only with the `nativeMessaging` permission. */
export interface NativeApi {
  sendNativeMessage(host: string, message: object): Promise<unknown>;
}

/** How long the page waits for the host, in milliseconds: the host's own limits are shorter. */
const WAIT = 5000;

/**
 * The page's theme host: one native message to `com.omaboard.theme` per question, `{"type":"theme"}`. The host replies
 * `{"type":"theme", name, mode, colors, font}`, or `{"type":"error", message}` when it cannot read the theme. What the
 * theme means is the page's to judge (`themeFromReport`); this hands over the reply of a `theme` and turns every other
 * outcome (an error reply, no host installed, a host that exits or hangs) into a rejection with a reason to show.
 */
export function nativeTheme(runtime: NativeApi, wait = WAIT): ThemeHost {
  return {
    ask: () => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('the host did not answer in time')), wait);
      });
      const answer = Promise.resolve()
        .then(() => runtime.sendNativeMessage(HOST_NAME, { type: 'theme' }))
        .then((reply) => {
          const { type, message } = (reply ?? {}) as { type?: unknown; message?: unknown };
          if (type === 'theme') return reply;
          if (type === 'error' && typeof message === 'string') throw new Error(message);
          throw new Error('the host answered with something that is not a theme');
        });
      return Promise.race([answer, late]).finally(() => clearTimeout(timer));
    },
  };
}
