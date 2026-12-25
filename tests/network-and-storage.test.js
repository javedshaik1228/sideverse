import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import '../extension/src/lrc.js';
import '../extension/src/match.js';
import '../extension/src/lrclib.js';
import '../extension/src/panel.js';

const S = globalThis.Sideverse;
const answer = (status, body = []) => new Response(JSON.stringify(body), { status });

function useFetch(...replies) {
  const fetch = mock.method(globalThis, 'fetch', async () => {
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return reply;
  });
  return fetch.mock;
}

/** A fresh copy of store.js on top of a pretend browser. */
async function loadStore(name, { inIncognitoContext = false, set } = {}) {
  const items = {};
  globalThis.chrome = {
    extension: { inIncognitoContext },
    storage: { local: {
      get: async (keys) => (keys === null ? { ...items } : Object.fromEntries([keys].flat().filter((k) => k in items).map((k) => [k, items[k]]))),
      set: set ?? (async (more) => void Object.assign(items, more)),
      remove: async (keys) => keys.forEach((k) => delete items[k]),
    } },
  };
  await import(`../extension/src/store.js?${name}`);
  return { store: S.store, items };
}

test('sends only the search text to LRCLIB, without cookies or a referrer', async () => {
  const fetch = useFetch(answer(200));
  await S.search('some artist & song');
  const [url, options] = fetch.calls[0].arguments;
  assert.equal(url, 'https://lrclib.net/api/search?q=some+artist+%26+song');
  assert.equal(options.credentials, 'omit');
  assert.equal(options.referrerPolicy, 'no-referrer');
  assert.ok(options.signal);
});

test('does not ask again when LRCLIB refuses', async () => {
  const fetch = useFetch(answer(429), answer(200));
  await assert.rejects(S.search('x'), /429/);
  assert.equal(fetch.callCount(), 1);
});

test('tries once more after a server or connection failure', async () => {
  const busy = useFetch(answer(503), answer(200));
  assert.deepEqual(await S.search('x'), []);
  assert.equal(busy.callCount(), 2);
  const offline = useFetch(new TypeError('offline'), new TypeError('offline'), answer(200));
  await assert.rejects(S.search('x'), /offline/);
  assert.equal(offline.callCount(), 2);
});

test('copes with malformed and oversized records', async () => {
  useFetch(answer(200, [null, { trackName: 5, plainLyrics: 'la' }, { trackName: 'n'.repeat(5000), syncedLyrics: 'x'.repeat(1e6) }]));
  const records = await S.search('x');
  assert.equal(records.length, 2);
  assert.equal(records[0].trackName, '');
  assert.equal(records[1].trackName.length, 300);
  assert.equal(records[1].syncedLyrics.length, 60000);
});

test('saving never fails, whether the browser throws or rejects', async () => {
  const warn = mock.method(console, 'warn', () => {});
  const thrown = await loadStore('throws', { set() { throw new Error('Extension context invalidated.'); } });
  await thrown.store.saveVideo('abc', {});
  const rejected = await loadStore('rejects', { set: async () => { throw new Error('quota'); } });
  await rejected.store.saveSettings({ autoOpen: false });
  assert.equal(warn.mock.callCount(), 2);
  warn.mock.restore();
});

test('remembers videos, except on disk from a private window', async () => {
  const normal = await loadStore('normal');
  await normal.store.saveVideo('abc', { offset: 1 });
  assert.equal(normal.items['video:abc'].offset, 1);

  const secret = await loadStore('private', { inIncognitoContext: true });
  await secret.store.saveVideo('abc', { offset: 1 });
  assert.deepEqual(secret.items, {});
  assert.equal((await secret.store.loadVideo('abc')).offset, 1);
});

test('forgets the oldest videos beyond 500', async () => {
  const { store, items } = await loadStore('prune');
  for (let i = 0; i < 503; i++) items[`video:${i}`] = { savedAt: i };
  items.autoOpen = true;
  await store.prune();
  assert.equal(Object.keys(items).length, 501);
  assert.ok(!('video:2' in items) && 'video:3' in items && 'autoOpen' in items);
});

test('writes lengths as minutes and seconds', () => {
  assert.deepEqual([0, 59.4, 59.6, 239.7, 605].map(S.formatLength), ['0:00', '0:59', '1:00', '4:00', '10:05']);
});
