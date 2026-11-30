// Screenshot the Marketplace prototype (tools/prototypes/market/fused.html) per route, for one-to-one comparison.
// Usage: ./run.sh proto.mjs out/ [WxH]
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
const out = process.argv[2] ?? 'out';
const [w, h] = (process.argv[3] ?? '1920x1080').split('x').map(Number);
await mkdir(out, { recursive: true });
const file = new URL('../prototypes/market/fused.html', import.meta.url).href;
const b = await chromium.launch();
const routes = {
  discover: "goto('home')",
  browse: "goto('browse')",
  item: "goto('item', { item: 'luckperms' })",
  creator: "goto('creator', { creator: 'lucko', ctab: 'all' })",
  mod: "goto('mod')",
  coll: "goto('collections')",
};
for (const [name, js] of Object.entries(routes)) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) continue;
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const p = await ctx.newPage();
  await p.goto(file);
  await p.waitForTimeout(400);
  await p.evaluate(js);
  await p.waitForTimeout(700);
  // let the scrolling content grow so one picture shows the whole page
  await p.addStyleTag({ content: '.wrap{position:absolute!important;bottom:auto!important;overflow:visible!important} html,body{height:auto!important;overflow:visible!important}' });
  await p.screenshot({ path: `${out}/proto-${name}-${w}.png`, fullPage: !process.env.VIEWPORT });
  await ctx.close();
}
await b.close();
