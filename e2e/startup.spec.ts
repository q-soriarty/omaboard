import { chromium, expect, test } from '@playwright/test';
import type { Browser, Worker } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The first tab of a browser start, which Playwright's own launch never shows: it opens every page itself and adds
// `about:blank`. Here the browser is started as the owner's flags file starts it, `--load-extension` and the start-up
// address on the command line and nothing else, and Playwright only attaches to it afterwards. A temporary home and
// profile, never the real ones. Headless Chromium takes one start-up address per launch (two addresses and it exits),
// so each case gets a launch; the mixed cases and the blocked board page, which this build never shows in headless
// Chromium, are in test/startup.test.ts.
const dist = fileURLToPath(new URL('../packages/host-extension/dist', import.meta.url));
const EXTENSION_ID = 'licldddiohffdlaabippnmkflcbgihmi';

interface Started {
  readonly browser: Browser;
  readonly worker: Worker;
  stop(): Promise<void>;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts the browser on `urls` with the extension loaded and attaches to it. */
async function start(urls: string[]): Promise<Started> {
  const profile = mkdtempSync(join(tmpdir(), 'omaboard-start-'));
  const home = mkdtempSync(join(tmpdir(), 'omaboard-start-home-'));
  const child = spawn(
    chromium.executablePath(),
    [
      `--user-data-dir=${profile}`,
      '--remote-debugging-port=0',
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      `--disable-extensions-except=${dist}`,
      `--load-extension=${dist}`,
      ...urls,
    ],
    {
      stdio: 'ignore',
      env: {
        ...process.env,
        HOME: home,
        XDG_CONFIG_HOME: join(home, '.config'),
        XDG_CACHE_HOME: join(home, '.cache'),
        XDG_DATA_HOME: join(home, '.local', 'share'),
        XDG_STATE_HOME: join(home, '.local', 'state'),
      },
    },
  );
  const remove = async (): Promise<void> => {
    child.kill();
    await sleep(500);
    rmSync(profile, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  };
  try {
    const portFile = join(profile, 'DevToolsActivePort');
    for (let waited = 0; !existsSync(portFile); waited += 100) {
      if (waited > 20000) throw new Error('the browser did not open its debugging port');
      await sleep(100);
    }
    const port = readFileSync(portFile, 'utf8').split('\n')[0];
    // the sweep opens and closes tabs in the first moments; an attach that meets one of them closing is tried again
    let browser: Browser | undefined;
    for (let attempt = 0; !browser; attempt += 1) {
      try {
        browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      } catch (error) {
        if (attempt >= 4) throw error;
        await sleep(300);
      }
    }
    const context = browser.contexts()[0];
    if (!context) throw new Error('the browser has no window');
    const ours = (): Worker | undefined => context.serviceWorkers().find((worker) => worker.url().includes(EXTENSION_ID));
    const worker = ours() ?? (await context.waitForEvent('serviceworker', { predicate: (w) => w.url().includes(EXTENSION_ID) }));
    return {
      browser,
      worker,
      stop: async () => {
        await browser.close().catch(() => undefined);
        await remove();
      },
    };
  } catch (error) {
    await remove();
    throw error;
  }
}

interface Seen {
  readonly url: string;
  readonly title: string;
}

/** The address and title of every tab, as the extension's own worker sees them. */
const tabsOf = (worker: Worker): Promise<Seen[]> =>
  worker.evaluate(`chrome.tabs.query({}).then((tabs) => tabs.map((tab) => ({ url: tab.url ?? '', title: tab.title ?? '' })))`);

const fileOf = (tab: Seen): string => tab.url.split('/').pop() ?? '';

/** Waits until the browser's one tab is the board, handed over to by the new tab page the sweep sent it to. */
async function expectBoardOnly(worker: Worker): Promise<void> {
  // and loaded: it is titled by its own title, not by its address as the browser's error page is
  await expect
    .poll(async () => (await tabsOf(worker)).map((tab) => [fileOf(tab), tab.title]), { timeout: 20000 })
    .toEqual([['board.html', 'New Tab']]);
}

test('a browser that opens on its own new tab page opens omaboard instead', async () => {
  const started = await start(['chrome://newtab/']);
  try {
    await expectBoardOnly(started.worker);
  } finally {
    await started.stop();
  }
});

test('a browser that opens on no address, as the flags file starts it, opens omaboard instead', async () => {
  const started = await start([]);
  try {
    await expectBoardOnly(started.worker);
  } finally {
    await started.stop();
  }
});

test('a browser that opens on a linked page leaves it as it is', async () => {
  const server: Server = createServer((_, response) => {
    response.setHeader('content-type', 'text/html');
    response.end('<!doctype html><title>a linked page</title><p>from a link</p>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/linked.html`;
  const started = await start([url]);
  try {
    await expect.poll(() => tabsOf(started.worker), { timeout: 20000 }).toEqual([{ url, title: 'a linked page' }]);
    // the sweep has run by now (the worker starts it on its install event, first thing); give a late one time to show
    await sleep(1500);
    expect(await tabsOf(started.worker)).toEqual([{ url, title: 'a linked page' }]);
  } finally {
    await started.stop();
    server.close();
  }
});
