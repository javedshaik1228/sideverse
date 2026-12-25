// Drives Chrome, Edge or another Chromium browser over the DevTools protocol,
// always with a new temporary profile.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const KNOWN = [
  process.env.CHROMIUM_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function launchChromium({ extension } = {}) {
  const program = KNOWN.find((file) => file && existsSync(file));
  if (!program) throw new Error('No Chromium browser found. Set CHROMIUM_PATH to one.');
  const profile = mkdtempSync(path.join(process.env.SMOKE_TMP ?? os.tmpdir(), 'sideverse-chromium-'));
  // Branded Chrome ignores --load-extension, so the extension is loaded over
  // the protocol, which the browser allows on a pipe but not on a port.
  const browser = spawn(program, [
    '--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
    '--no-first-run', '--no-default-browser-check', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--window-size=1600,900', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const exited = new Promise((resolve) => browser.once('exit', resolve));

  let lastId = 0;
  let received = '';
  const waiting = new Map();
  const errors = [];
  const requests = [];
  const [, , , input, output] = browser.stdio;
  input.on('error', () => {}); // the browser closed first
  output.setEncoding('utf8');
  output.on('data', (chunk) => {
    const messages = (received + chunk).split('\0');
    received = messages.pop();
    for (const message of messages) handle(JSON.parse(message));
  });
  function handle({ id, result, error, method, params }) {
    if (id) {
      const { resolve, reject } = waiting.get(id);
      waiting.delete(id);
      return error ? reject(new Error(error.message)) : resolve(result);
    }
    if (method === 'Network.requestWillBeSent') requests.push({ id: params.requestId, url: params.request.url, headers: params.request.headers });
    if (method === 'Network.requestWillBeSentExtraInfo') {
      const request = requests.findLast((r) => r.id === params.requestId);
      if (request) request.headers = params.headers;
    }
    const text = JSON.stringify(params ?? {});
    const isProblem = method === 'Runtime.exceptionThrown' || (method === 'Log.entryAdded' && params.entry.level === 'error') ||
      (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type));
    if (isProblem && /sideverse|chrome-extension:|lrclib/i.test(text)) errors.push(text.slice(0, 600));
  }
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    waiting.set(++lastId, { resolve, reject });
    input.write(`${JSON.stringify({ id: lastId, method, params, sessionId })}\0`);
  });

  async function close() {
    await Promise.race([send('Browser.close').catch(() => {}), sleep(3000)]);
    await Promise.race([exited, sleep(5000)]);
    browser.kill();
    await sleep(300);
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    } catch { /* still locked; it is only a temporary folder */ }
  }

  try {
    const { product } = await send('Browser.getVersion');
    if (extension) await send('Extensions.loadUnpacked', { path: path.resolve(extension) });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const page = (method, params) => send(method, params, sessionId);
    for (const domain of ['Page', 'Runtime', 'Log', 'Network']) await page(`${domain}.enable`);

    const mouse = (type, x, y, more) => page('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...more });
    return {
      name: product, errors, requests, page, close,
      goto: (url) => page('Page.navigate', { url }),
      resize: (width, height) => page('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }),
      async evaluate(code) {
        const { result, exceptionDetails } = await page('Runtime.evaluate', {
          expression: `(async () => {${code}})()`, awaitPromise: true, returnByValue: true,
        });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value;
      },
      async click(x, y) {
        await mouse('mouseMoved', x, y);
        await mouse('mousePressed', x, y);
        await mouse('mouseReleased', x, y);
      },
      async drag(fromX, toX, y) {
        await mouse('mouseMoved', fromX, y);
        await mouse('mousePressed', fromX, y);
        for (let i = 1; i <= 5; i++) await mouse('mouseMoved', fromX + ((toX - fromX) * i) / 5, y, { buttons: 1 });
        await mouse('mouseReleased', toX, y);
      },
      wheel: (x, y, deltaY) => page('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY }),
      type: (text) => page('Input.insertText', { text }),
      async press(key, { shift = false } = {}) {
        const known = { L: ['KeyL', 76], Escape: ['Escape', 27], Enter: ['Enter', 13], Tab: ['Tab', 9], ' ': ['Space', 32] }[key];
        const event = {
          key, code: known[0], windowsVirtualKeyCode: known[1], modifiers: shift ? 8 : 0,
          ...(key === 'Enter' ? { text: '\r' } : key.length === 1 ? { text: key } : {}),
        };
        await page('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
        await page('Input.dispatchKeyEvent', { type: 'keyUp', ...event, text: undefined });
      },
      screenshot: async (options) => Buffer.from((await page('Page.captureScreenshot', { format: 'png', ...options })).data, 'base64'),
    };
  } catch (error) {
    await close();
    throw error;
  }
}
