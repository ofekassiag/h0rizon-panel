// One-off: shrink web/public/logos/*.png to 96x96 PNG in a headless browser (no image libraries in the repo).
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
const dir = new URL('../../web/public/logos/', import.meta.url).pathname;
const b = await chromium.launch();
const p = await b.newPage();
for (const f of (await readdir(dir)).filter((x) => x.endsWith('.png'))) {
  const src = `data:image/png;base64,${(await readFile(dir + f)).toString('base64')}`;
  const out = await p.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, 96, 96);
    return c.toDataURL('image/png');
  }, src);
  await writeFile(dir + f, Buffer.from(out.split(',')[1], 'base64'));
}
await b.close();
