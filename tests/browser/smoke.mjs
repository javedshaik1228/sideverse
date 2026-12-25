// Loads a built package into a real browser and uses it on real YouTube videos.
//   node tests/browser/smoke.mjs firefox|chromium [screenshot folder]
// Needs a network connection. YouTube, its ads or LRCLIB can make it fail
// without the extension being at fault, so it is run by hand rather than in CI.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from '../../scripts/build.mjs';
import { unzip } from '../unzip.js';
import { launchChromium } from './chromium.mjs';
import { launchFirefox } from './firefox.mjs';

// YouTube only lets an automated browser play about the first minute, so the
// first song needs several sung lines between 0:20 and 0:55.
const FIRST = { id: 'knU9gRUWCno', artist: 'The Strokes', title: 'Someday' };
const SECOND = { id: 'b8-tXG8KrWs', artist: 'The Strokes', title: 'Reptilia' };
const START = 20;

const [target, shots] = process.argv.slice(2);
if (!['firefox', 'chromium'].includes(target)) throw new Error('Say which browser: firefox or chromium');
const { version } = JSON.parse(readFileSync(path.join(ROOT, 'extension', 'manifest.json'), 'utf8'));
const archive = path.join(ROOT, 'dist', `sideverse-${target}-${version}.zip`);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
function check(name, passed, detail) {
  results.push(passed);
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}${passed || detail === undefined ? '' : `  ${JSON.stringify(detail)}`}`);
}

// Read inside the page. Never returns lyrics, only positions and counts.
const STATE = `
  const box = (el) => { const r = el?.getBoundingClientRect(); return r && r.width ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; };
  const panel = document.querySelector('#sideverse-panel');
  const video = document.querySelector('#movie_player video');
  const lines = [...panel?.querySelectorAll('.sv-line') ?? []];
  const holder = document.querySelector('ytd-player');
  return {
    view: panel?.dataset.view ?? null, song: panel?.querySelector('.sv-title').textContent, artist: panel?.querySelector('.sv-artist').textContent,
    first: panel?.parentElement?.firstElementChild === panel, parent: panel?.parentElement?.id || panel?.parentElement?.localName,
    synced: panel?.classList.contains('sv-synced'), moving: panel?.classList.contains('sv-moving'),
    lines: lines.length, now: lines.findIndex((l) => l.classList.contains('sv-now')), offset: panel?.querySelector('.sv-offset')?.textContent,
    current: lines.filter((l) => l.hasAttribute('aria-current')).length,
    art: panel?.style.getPropertyValue('--sv-image'), results: panel?.querySelectorAll('.sv-result').length,
    resume: Boolean(box(panel?.querySelector('.sv-resume'))),
    toggles: document.querySelectorAll('#sideverse-toggle').length, pressed: document.querySelector('#sideverse-toggle')?.getAttribute('aria-pressed'),
    font: [...document.fonts].some((f) => f.family.includes('Sideverse Figtree') && f.status === 'loaded'),
    stage: document.documentElement.classList.contains('sideverse-stage'), full: document.fullscreenElement?.localName ?? null,
    split: document.documentElement.style.getPropertyValue('--sv-split'),
    raised: Boolean(holder?.matches(':popover-open')), panelBox: box(panel), playerBox: box(holder), width: innerWidth,
    time: video?.currentTime, paused: video?.paused, ad: Boolean(document.querySelector('#movie_player.ad-showing')),
  };`;

async function run(page) {
  const state = () => page.evaluate(STATE);
  async function until(test, ms = 15000) {
    const deadline = Date.now() + ms;
    let last;
    while (Date.now() < deadline) {
      try {
        last = await state();
        if (test(last)) return { ok: true, last };
      } catch { /* the page is still loading */ }
      await sleep(200);
    }
    return { ok: false, last };
  }
  const expect = async (name, test, ms) => {
    const { ok, last } = await until(test, ms);
    check(name, ok, last);
    return last;
  };
  const middle = (selector) => page.evaluate(`
    const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];`);
  const click = async (selector) => page.click(...(await middle(selector)));
  const shot = async (name) => shots && writeFileSync(path.join(shots, `${target}-${name}.png`), await page.screenshot());
  const pastAds = () => until((s) => {
    if (s.ad) page.evaluate(`document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern')?.click();`).catch(() => {});
    return !s.ad && s.time > 3; // an ad can cut in just after the start
  }, 60000);
  const seek = (time) => page.evaluate(`document.querySelector('#movie_player video').currentTime = ${time};`);
  // The same request YouTube's own links make, so the page isn't reloaded.
  const navigateInPage = (id) => page.evaluate(`
    window.sameDocument = true;
    document.querySelector('ytd-app').dispatchEvent(new CustomEvent('yt-navigate', { bubbles: true, composed: true, detail: { endpoint: {
      commandMetadata: { webCommandMetadata: { url: '/watch?v=${id}', webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } },
      watchEndpoint: { videoId: '${id}' } } } }));`);

  await page.resize(1600, 900);
  await page.goto(`https://www.youtube.com/watch?v=${FIRST.id}`);
  const ready = await expect('opens by itself with synced lyrics', (s) => s.view === 'lyrics' && s.synced && s.lines > 10, 45000);
  check('shows the right song', ready?.song?.includes(FIRST.title) && ready?.artist?.includes(FIRST.artist), ready);
  await expect('sits on top of the right column, next to one player button', (s) => s.first && s.parent === 'secondary-inner' && s.toggles === 1);
  await expect('uses the bundled font', (s) => s.font);

  const played = await pastAds();
  check('video plays', played.ok, played.last);
  await seek(START);
  const start = await expect('marks one current line', (s) => s.now > 0 && s.current === 1 && s.moving);
  await shot('panel');
  await expect('advances with the song', (s) => s.now > start.now);

  // Clicking a line further on.
  await sleep(800);
  const wanted = await page.evaluate(`
    const lines = [...document.querySelectorAll('#sideverse-panel .sv-line')];
    const index = lines.findIndex((l) => l.classList.contains('sv-now')) + 2;
    const r = lines[index].getBoundingClientRect();
    return { index, x: r.x + 30, y: r.y + r.height / 2, time: document.querySelector('#movie_player video').currentTime };`);
  await page.click(wanted.x, wanted.y);
  await expect('jumps to a clicked line', (s) => s.now === wanted.index && s.time > wanted.time, 4000);

  await page.wheel(...(await middle('#sideverse-panel .sv-lines')), 300);
  await expect('scrolling pauses sync', (s) => s.resume, 4000);
  await click('#sideverse-panel .sv-resume');
  await expect('resumes sync', (s) => !s.resume, 4000);

  await click('#sideverse-panel .sv-step:last-child');
  await expect('timing moves by half a second', (s) => s.offset === '+0.5 s', 4000);
  await page.press('Tab', { shift: true });
  await page.press(' ');
  await expect('space presses a panel button instead of pausing', (s) => s.offset === '0.0 s' && !s.paused, 3000);

  await click('#sideverse-panel .sv-round');
  await expect('opens search', (s) => s.view === 'search', 4000);
  await page.evaluate(`document.querySelector('#sideverse-panel .sv-input').select();`);
  await page.type(`${FIRST.artist} ${FIRST.title}`);
  await page.press('Enter');
  await expect('search finds results without setting off YouTube shortcuts', (s) => s.results > 0 && !s.stage && !s.paused, 35000);
  await click('#sideverse-panel .sv-result');
  await expect('picking a result shows it', (s) => s.view === 'lyrics' && s.lines > 10, 5000);

  await page.press('L', { shift: true });
  await expect('Shift+L fills the screen', (s) => s.stage && s.full === 'body' && s.raised && s.panelBox?.w === s.width && s.playerBox?.w > s.width / 2, 8000);
  await sleep(800);
  await shot('lyric-mode');
  const { x: handleX, w: handleW } = await page.evaluate(`const r = document.querySelector('.sv-divider').getBoundingClientRect(); return { x: r.x, w: r.width };`);
  const width = await page.evaluate('return innerWidth;');
  await page.drag(Math.round(handleX + handleW / 2), Math.round(width * 0.45), 400);
  await expect('the divider resizes both sides', (s) => Math.abs(parseFloat(s.split) - 45) < 1.5 && s.playerBox?.w < width * 0.46, 4000);
  await page.press('L', { shift: true });
  await expect('Shift+L again leaves', (s) => !s.stage && !s.full && !s.raised && s.parent === 'secondary-inner' && s.view === 'lyrics', 8000);

  await navigateInPage(SECOND.id);
  await expect('follows YouTube to another video', (s) => s.art?.includes(SECOND.id) && s.song?.includes(SECOND.title) && s.synced && s.lines > 10 && s.toggles === 1 && s.first, 45000);
  check('without a page reload', await page.evaluate('return window.sameDocument === true;'));

  await click('#sideverse-panel .sv-header .sv-round:last-child');
  await expect('closes', (s) => s.view === null && s.pressed === 'false', 4000);
  await navigateInPage(FIRST.id);
  await sleep(5000);
  await expect('stays closed on the next video', (s) => s.view === null, 1000);

  await page.goto(`https://www.youtube.com/watch?v=${FIRST.id}`);
  await expect('still closed after a reload', (s) => s.toggles === 1 && s.view === null, 30000);
  await sleep(1500);
  await page.evaluate(`document.querySelector('#sideverse-toggle').click();`);
  await expect('the player button opens it, with the picked lyrics', (s) => s.view === 'lyrics' && s.lines > 10, 10000);
  await page.press('L', { shift: true });
  await expect('the divider position is remembered', (s) => s.stage && Math.abs(parseFloat(s.split) - 45) < 1.5, 8000);
  await page.press('L', { shift: true });
  await expect('and lyric mode can be left again', (s) => !s.stage, 5000);

  const outside = new Set(page.requests.filter((r) => /lrclib/.test(r.url)).map((r) => new URL(r.url).origin));
  check('lyrics requests go to LRCLIB only', [...outside].join() === 'https://lrclib.net', [...outside]);
  check('no errors from the extension', page.errors.length === 0, page.errors);
}

const temporary = mkdtempSync(path.join(process.env.SMOKE_TMP ?? os.tmpdir(), 'sideverse-package-'));
let page;
const limit = setTimeout(async () => {
  console.log('FAIL  gave up after five minutes');
  await page?.close();
  process.exit(1);
}, 5 * 60000);
try {
  if (shots) mkdirSync(shots, { recursive: true });
  if (target === 'firefox') {
    page = await launchFirefox({ extension: archive });
  } else {
    for (const { name, data } of unzip(readFileSync(archive))) {
      mkdirSync(path.dirname(path.join(temporary, name)), { recursive: true });
      writeFileSync(path.join(temporary, name), data);
    }
    page = await launchChromium({ extension: temporary });
  }
  console.log(`${page.name} with ${path.basename(archive)}`);
  await run(page);
} catch (error) {
  check('ran to the end', false, error.message);
} finally {
  clearTimeout(limit);
  await page?.close();
  rmSync(temporary, { recursive: true, force: true });
}
console.log(`${results.filter(Boolean).length} of ${results.length} checks passed`);
process.exitCode = results.every(Boolean) ? 0 : 1;
