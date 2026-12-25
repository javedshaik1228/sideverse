// Redraws the PNG icons Chromium needs from icons/icon.svg, using an installed
// Chromium browser. Only needed after changing the SVG.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { launchChromium } from '../tests/browser/chromium.mjs';
import { ROOT } from './build.mjs';

const folder = path.join(ROOT, 'extension', 'icons');
const svg = readFileSync(path.join(folder, 'icon.svg')).toString('base64');
const browser = await launchChromium();
try {
  await browser.page('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  for (const size of [16, 32, 48, 128]) {
    await browser.resize(size, size);
    await browser.evaluate(`
      document.body.style.margin = 0;
      const image = new Image(${size}, ${size});
      image.style.display = 'block';
      image.src = 'data:image/svg+xml;base64,${svg}';
      document.body.replaceChildren(image);
      await image.decode();`);
    const clip = { x: 0, y: 0, width: size, height: size, scale: 1 };
    writeFileSync(path.join(folder, `icon-${size}.png`), await browser.screenshot({ clip }));
  }
} finally {
  await browser.close();
}
