// Turns extension/ into one package per browser:
//   build/<browser>/                    unpacked, for loading while developing
//   dist/sideverse-<browser>-<version>.zip   for the stores
// extension/manifest.json is a complete Firefox manifest and the only place the
// version is written. Chromium's manifest is derived from it here.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zip } from './zip.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = path.join(ROOT, 'extension');

// Oldest Chromium with everything used: :dir() and unprefixed mask-image are
// from 120 (popovers need 114, content scripts in the page's world 111).
const MIN_CHROMIUM = '120';
const CHROMIUM_ICONS = [16, 32, 48, 128];

export const BROWSERS = {
  firefox: {
    manifest: (base) => base,
    includes: (name) => !name.endsWith('.png'),
  },
  chromium: {
    manifest({ browser_specific_settings: _firefoxOnly, ...base }) {
      return {
        ...base,
        minimum_chrome_version: MIN_CHROMIUM,
        // Chromium doesn't accept SVG icons.
        icons: Object.fromEntries(CHROMIUM_ICONS.map((size) => [size, `icons/icon-${size}.png`])),
      };
    },
    includes: (name) => !name.endsWith('.svg'),
  },
};

const isText = (name) => /\.(js|css|json|svg|txt)$|^LICENSE$/.test(name);

/** Text is packed with LF line endings, however Git checked it out. */
function read(file) {
  const data = readFileSync(file);
  return isText(path.basename(file)) ? Buffer.from(data.toString('utf8').replaceAll('\r\n', '\n')) : data;
}

/** The files of one package, manifest first: [{ name, data }]. */
export function packageFiles(browser) {
  const { manifest, includes } = BROWSERS[browser];
  const base = JSON.parse(readFileSync(path.join(SOURCE, 'manifest.json'), 'utf8'));
  const names = readdirSync(SOURCE, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => path.relative(SOURCE, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .filter((name) => name !== 'manifest.json' && includes(name))
    .sort();
  return [
    { name: 'manifest.json', data: Buffer.from(`${JSON.stringify(manifest(base), null, 2)}\n`) },
    { name: 'LICENSE', data: read(path.join(ROOT, 'LICENSE')) },
    ...names.map((name) => ({ name, data: read(path.join(SOURCE, name)) })),
  ];
}

export function build(browser) {
  const files = packageFiles(browser);
  const { version } = JSON.parse(files[0].data);

  const folder = path.join(ROOT, 'build', browser);
  rmSync(folder, { recursive: true, force: true });
  for (const { name, data } of files) {
    const target = path.join(folder, name);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, data);
  }

  const archive = path.join(ROOT, 'dist', `sideverse-${browser}-${version}.zip`);
  mkdirSync(path.dirname(archive), { recursive: true });
  writeFileSync(archive, zip(files));
  return { archive, folder };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const browser of Object.keys(BROWSERS)) console.log(path.relative(ROOT, build(browser).archive));
}
