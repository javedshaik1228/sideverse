// Drives Firefox over WebDriver BiDi, always with a new temporary profile.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';

const KNOWN = [
  process.env.FIREFOX_PATH,
  'C:/Program Files/Mozilla Firefox/firefox.exe',
  '/Applications/Firefox.app/Contents/MacOS/firefox',
  '/usr/bin/firefox',
];
const KEYS = { Escape: '\uE00C', Enter: '\uE007', Shift: '\uE008', Tab: '\uE004' };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const freePort = () => new Promise((resolve) => {
  const server = createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

/** extension: path of the packaged .zip. */
export async function launchFirefox({ extension, privateWindows = false }) {
  const program = KNOWN.find((file) => file && existsSync(file));
  if (!program) throw new Error('Firefox not found. Set FIREFOX_PATH to it.');
  const profile = mkdtempSync(path.join(process.env.SMOKE_TMP ?? os.tmpdir(), 'sideverse-firefox-'));
  const prefs = {
    'media.autoplay.default': 0, 'media.volume_scale': '0.0', 'browser.shell.checkDefaultBrowser': false,
    'datareporting.policy.dataSubmissionEnabled': false, 'browser.privatebrowsing.autostart': privateWindows,
  };
  writeFileSync(path.join(profile, 'user.js'), Object.entries(prefs).map(([k, v]) => `user_pref("${k}", ${JSON.stringify(v)});\n`).join(''));
  const port = await freePort();
  const browser = spawn(program, ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', String(port)], {
    stdio: 'ignore', env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
  });
  const exited = new Promise((resolve) => browser.once('exit', resolve));

  let socket;
  let lastId = 0;
  const waiting = new Map();
  const errors = [];
  const requests = [];
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    waiting.set(++lastId, { resolve, reject });
    socket.send(JSON.stringify({ id: lastId, method, params }));
  });

  async function close() {
    if (socket?.readyState === WebSocket.OPEN) await Promise.race([send('browser.close').catch(() => {}), sleep(3000)]);
    await Promise.race([exited, sleep(5000)]);
    browser.kill();
    await sleep(300);
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    } catch { /* still locked; it is only a temporary folder */ }
  }

  try {
    for (let i = 0; i < 100 && socket?.readyState !== WebSocket.OPEN; i++) {
      await sleep(300);
      socket = new WebSocket(`ws://127.0.0.1:${port}/session`);
      await new Promise((resolve) => { socket.onopen = resolve; socket.onerror = resolve; });
    }
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.id) {
        const { resolve, reject } = waiting.get(message.id);
        waiting.delete(message.id);
        return message.type === 'error' ? reject(new Error(`${message.error}: ${message.message}`)) : resolve(message.result);
      }
      if (message.method === 'network.beforeRequestSent') {
        const { url, headers } = message.params.request;
        requests.push({ url, headers: Object.fromEntries(headers.map((h) => [h.name, h.value.value])) });
      } else if (message.method === 'log.entryAdded' && ['error', 'warn'].includes(message.params.level)) {
        const text = JSON.stringify(message.params);
        if (/sideverse|moz-extension:|lrclib/i.test(text)) errors.push(text.slice(0, 600));
      }
    };
    const { capabilities } = await send('session.new', { capabilities: {} });
    await send('session.subscribe', { events: ['log.entryAdded', 'network.beforeRequestSent'] });
    await send('webExtension.install', {
      extensionData: { type: 'archivePath', path: path.resolve(extension) },
      ...(privateWindows && { 'moz:permitPrivateBrowsing': true }),
    });
    const { context } = await send('browsingContext.create', { type: 'tab' });
    const act = (type, actions) => send('input.performActions', { context, actions: [{ type, id: type, actions }] });
    const down = { type: 'pointerDown', button: 0 };
    const up = { type: 'pointerUp', button: 0 };

    return {
      name: `Firefox/${capabilities.browserVersion}`, errors, requests, close,
      goto: (url) => send('browsingContext.navigate', { context, url, wait: 'interactive' }),
      resize: (width, height) => send('browsingContext.setViewport', { context, viewport: { width, height } }),
      async evaluate(code) {
        const reply = await send('script.evaluate', {
          expression: `(async () => JSON.stringify(await (async () => {${code}})()))()`, target: { context }, awaitPromise: true,
        });
        if (reply.type === 'exception') throw new Error(reply.exceptionDetails.text);
        return reply.result.value === undefined ? undefined : JSON.parse(reply.result.value);
      },
      click: (x, y) => act('pointer', [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y) }, down, up]),
      drag: (fromX, toX, y) => act('pointer', [
        { type: 'pointerMove', x: fromX, y }, down, { type: 'pointerMove', x: Math.round((fromX + toX) / 2), y, duration: 100 },
        { type: 'pointerMove', x: toX, y, duration: 100 }, up,
      ]),
      wheel: (x, y, deltaY) => act('wheel', [{ type: 'scroll', x: Math.round(x), y: Math.round(y), deltaX: 0, deltaY }]),
      type: (text) => act('key', [...text].flatMap((value) => [{ type: 'keyDown', value }, { type: 'keyUp', value }])),
      press(key, { shift = false } = {}) {
        const value = KEYS[key] ?? key;
        const tap = [{ type: 'keyDown', value }, { type: 'keyUp', value }];
        return act('key', shift ? [{ type: 'keyDown', value: KEYS.Shift }, ...tap, { type: 'keyUp', value: KEYS.Shift }] : tap);
      },
      screenshot: async () => Buffer.from((await send('browsingContext.captureScreenshot', { context })).data, 'base64'),
    };
  } catch (error) {
    await close();
    throw error;
  }
}
