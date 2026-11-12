// Console with a mocked Wings WebSocket (auth, status, live stats) via page.routeWebSocket — no node involved.
// Usage: node live.mjs <screenshot.png>
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { EXTRA } from './extra.mjs';
const ROUTES = [[/\/websocket$/, { token: 't', url: 'wss://node.ofekassiag.com/api/servers/srv/ws' }], ...EXTRA, ...FIX];
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1440, height: 760 } })).newPage();
await p.route('**/api/**', (r) => {
  const u = new URL(r.request().url());
  const hit = ROUTES.find(([re]) => re.test(u.pathname));
  if (!hit) return r.fulfill({ status: 404, contentType: 'application/json', body: '{"errors":["x"]}' });
  return typeof hit[1] === 'string' ? r.fulfill({ status: 200, contentType: 'text/plain', body: hit[1] }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(hit[1]) });
});
await p.routeWebSocket('wss://node.ofekassiag.com/**', (ws) => {
  ws.onMessage((m) => {
    const f = JSON.parse(String(m));
    if (f.event === 'auth') {
      ws.send(JSON.stringify({ event: 'auth success', args: [] }));
      ws.send(JSON.stringify({ event: 'status', args: ['running'] }));
      let i = 0;
      const t = setInterval(() => {
        if (i++ > 40) return clearInterval(t);
        const cpu = 30 + 25 * Math.sin(i / 4) + Math.random() * 8;
        const mem = (1.6 + 0.4 * Math.sin(i / 7)) * 1024 ** 3;
        ws.send(JSON.stringify({ event: 'stats', args: [JSON.stringify({ state: 'running', cpu_absolute: cpu, memory_bytes: mem, memory_limit_bytes: 4 * 1024 ** 3, disk_bytes: 3.1e9, network: { rx_bytes: 5e7, tx_bytes: 9e7 }, uptime: 7200000 })] }));
      }, 40);
    }
  });
});
await p.goto('https://panel.ofekassiag.com/servers/srv', { waitUntil: 'networkidle' });
await p.waitForTimeout(2500);
await p.screenshot({ path: process.argv[2], clip: { x: 380, y: 260, width: 1000, height: 140 } });
console.log('sparklines:', await p.locator('.stat svg polyline').count());
await b.close();
