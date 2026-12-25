import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BROWSERS, packageFiles, ROOT } from '../scripts/build.mjs';
import { zip } from '../scripts/zip.mjs';
import { unzip } from './unzip.js';

const source = JSON.parse(readFileSync(path.join(ROOT, 'extension/manifest.json'), 'utf8'));
const open = (browser) => {
  const files = new Map(unzip(zip(packageFiles(browser))).map(({ name, data }) => [name, data]));
  return { files, manifest: JSON.parse(files.get('manifest.json')) };
};

for (const browser of Object.keys(BROWSERS)) {
  test(`${browser}: the package is complete and well formed`, () => {
    const { files, manifest } = open(browser);
    assert.equal([...files.keys()][0], 'manifest.json');
    assert.ok([...files.keys()].every((name) => !name.includes('\\') && !name.startsWith('/')));
    const named = [...Object.values(manifest.icons), ...manifest.content_scripts.flatMap((s) => [...s.js, ...(s.css ?? [])])];
    for (const name of [...named, 'LICENSE', 'fonts/LICENSE.txt', 'fonts/figtree-latin-wght-normal.woff2']) assert.ok(files.has(name), name);
    assert.equal(manifest.version, source.version);
    assert.deepEqual(manifest.permissions, ['storage']);
    assert.equal(manifest.host_permissions, undefined);
    assert.ok(manifest.name.length <= 45 && manifest.description.length <= 132);
  });

  test(`${browser}: building twice gives the same bytes`, () => {
    assert.ok(zip(packageFiles(browser)).equals(zip(packageFiles(browser))));
  });
}

test('firefox: keeps the add-on id and data disclosure', () => {
  const { gecko } = open('firefox').manifest.browser_specific_settings;
  assert.equal(gecko.id, 'sideverse@sideverse.extension');
  assert.deepEqual(gecko.data_collection_permissions, { required: ['websiteContent'] });
});

test('chromium: PNG icons of the stated size and no Firefox-only keys', () => {
  const { files, manifest } = open('chromium');
  assert.equal(manifest.browser_specific_settings, undefined);
  assert.equal(manifest.minimum_chrome_version, '120');
  assert.deepEqual(Object.keys(manifest.icons), ['16', '32', '48', '128']);
  for (const [size, name] of Object.entries(manifest.icons)) {
    const png = files.get(name);
    assert.equal(png.toString('latin1', 1, 4), 'PNG');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [Number(size), Number(size)]);
  }
});

test('the changelog covers this version', () => {
  assert.match(readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'), new RegExp(`^## ${source.version.replaceAll('.', '\\.')}`, 'm'));
});
