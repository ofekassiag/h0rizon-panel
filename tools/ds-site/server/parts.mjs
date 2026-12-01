// Shared drawing helpers for the server pages in the Marketplace look (D-048): the same seeded pixel mosaic and pixel
// identicon the Marketplace draws (web/src/features/market/Fused.tsx Mosaic, ItemPage.tsx PixelIcon), player heads,
// jar logos, icons and sparklines, as static SVG/HTML strings.

/** web/src/features/market/Fused.tsx rng() */
function rng(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
/** packages/core/src/marketCompat.ts hueOf() */
export function hueOf(s) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

/** The Marketplace's pixel mosaic backdrop, in the seed's hue. */
export function mosaic(seed, cols = 48, rows = 9, hue) {
  const r = rng(seed);
  const h = hue ?? hueOf(seed);
  let s = '';
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const hh = (h + Math.round((r() - 0.5) * 40) + 360) % 360;
      const l = 8 + Math.round(r() * 20);
      s += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="hsl(${hh} ${30 + Math.round(r() * 25)}% ${l}%)"/>`;
    }
  return `<svg class="mosaic" viewBox="0 0 ${cols} ${rows}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" shape-rendering="crispEdges">${s}</svg>`;
}

/** The Marketplace's 6×6 mirrored pixel identicon (ItemPage.tsx PixelIcon). */
export function pxIcon(seed, size = 40, radius = 10, hue) {
  let h = 2166136261;
  for (const c of seed) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  h >>>= 0;
  const cells = [];
  for (let y = 0; y < 6; y++)
    for (let x = 0; x < 3; x++) {
      h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
      if (h % 100 < 52) cells.push([x, y], [5 - x, y]);
    }
  const hu = hue ?? hueOf(seed);
  const bg = `hsl(${hu} 45% 16%)`;
  return `<svg class="px" width="${size}" height="${size}" viewBox="-1 -1 8 8" shape-rendering="crispEdges" aria-hidden="true" style="border-radius:${radius}px;background:${bg}"><rect x="-1" y="-1" width="8" height="8" fill="${bg}"/>${cells
    .map(([x, y]) => `<rect x="${x}" y="${y}" width="1" height="1" fill="hsl(${hu} 80% 66%)"/>`)
    .join('')}</svg>`;
}

/** A grass-block server icon in pixels (the default when a server has no icon of its own). */
export function grass(size = 96, radius = 18) {
  const r = rng('grass-block');
  let s = '';
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const top = y < 2 || (y === 2 && r() < 0.5);
      const f = top ? `hsl(${100 + Math.round(r() * 16)} ${45 + Math.round(r() * 15)}% ${32 + Math.round(r() * 12)}%)` : `hsl(${24 + Math.round(r() * 8)} ${38 + Math.round(r() * 10)}% ${24 + Math.round(r() * 12)}%)`;
      s += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${f}"/>`;
    }
  return `<svg class="px" width="${size}" height="${size}" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true" style="border-radius:${radius}px">${s}</svg>`;
}

/** An 8×8 player face (skin, hair, eyes) seeded by the name, like a Minecraft head. */
export function head(name, size = 28) {
  const r = rng(name);
  const skin = [`hsl(28 45% ${58 + Math.round(r() * 14)}%)`, `hsl(25 40% ${38 + Math.round(r() * 10)}%)`, `hsl(30 55% ${70 + Math.round(r() * 8)}%)`][Math.floor(r() * 3)];
  const hair = `hsl(${Math.round(r() * 40)} ${30 + Math.round(r() * 30)}% ${12 + Math.round(r() * 25)}%)`;
  const eye = [`#3b5bdb`, `#2b8a3e`, `#5c3d2e`, `#1c7ed6`][Math.floor(r() * 4)];
  let s = `<rect width="8" height="8" fill="${skin}"/><rect width="8" height="2" fill="${hair}"/><rect y="2" width="1" height="${1 + Math.floor(r() * 3)}" fill="${hair}"/><rect x="7" y="2" width="1" height="${1 + Math.floor(r() * 3)}" fill="${hair}"/>`;
  s += `<rect x="1" y="4" width="1" height="1" fill="#fff"/><rect x="2" y="4" width="1" height="1" fill="${eye}"/><rect x="5" y="4" width="1" height="1" fill="${eye}"/><rect x="6" y="4" width="1" height="1" fill="#fff"/>`;
  s += `<rect x="3" y="5" width="2" height="1" fill="hsl(20 35% 35%)"/><rect x="2" y="6" width="4" height="1" fill="hsl(15 30% 30%)"/>`;
  return `<svg class="px head" width="${size}" height="${size}" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true">${s}</svg>`;
}

const LOGOS = { paper: 'paper.png', purpur: 'purpur.png', folia: 'folia.png', spigot: 'spigot.png', bukkit: 'spigot.png', fabric: 'fabric.png',
  neoforge: 'neoforge.png', forge: 'forge.png', quilt: 'quilt.png', vanilla: 'vanilla.png', velocity: 'velocity.png', bungeecord: 'bungeecord.png',
  waterfall: 'waterfall.png', modrinth: 'modrinth.svg', hangar: 'hangar.png', curseforge: 'curseforge.svg' };
/** A software or source logo from assets/app/logos (the same files the Marketplace previews use). */
export const logo = (k, cls = 'logo') => `<img class="${cls}" src="assets/app/logos/${LOGOS[k]}" alt="">`;

const P = {
  play: '<path d="M7 5l12 7-12 7z"/>', restart: '<path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4"/>', stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>', dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>', mem: '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 7v10M11 7v10M15 7v10"/>',
  disk: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', share: '<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>', send: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  arr: '<path d="M5 12h14M13 6l6 6-6 6"/>', arrl: '<path d="M19 12H5M11 6l-6 6 6 6"/>', chev: '<path d="M6 9l6 6 6-6"/>', chevr: '<path d="M9 6l6 6-6 6"/>', chevl: '<path d="M15 6l-6 6 6 6"/>',
  check: '<path d="M5 12l5 5 9-10"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17v.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>', lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>', download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>', refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4"/>',
  plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>', box: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  home: '<path d="M4 11l8-7 8 7v9H4z"/>', layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-4-6"/>', shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="M6 6l12 12"/>', star: '<path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.3L12 17.5 6.5 20.4l1-6.3L3 9.7l6.2-.9z"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', term: '<path d="M4 6l6 6-6 6M12 18h8"/>', pause: '<path d="M8 5v14M16 5v14"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>', trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>', wave: '<path d="M2 12h4l3-8 4 16 3-8h6"/>', ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', filter: '<path d="M4 5h16l-6 8v6l-4-2v-4z"/>',
  swap: '<path d="M7 4l-4 4 4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>', kbd: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>', eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  coffee: '<path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h2a2 2 0 0 1 0 4h-2M8 2v3M12 2v3"/>', enter: '<path d="M20 5v7a3 3 0 0 1-3 3H5M9 11l-4 4 4 4"/>',
};
/** An icon in the app's stroke style. */
export const ic = (n, s = 16) => `<svg class="i" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

/** A sparkline area (seeded), for the live CPU and memory tiles. */
export function spark(seed, color, { w = 300, h = 38, base = 0.5, amp = 0.35 } = {}) {
  const r = rng(seed);
  const pts = [];
  let v = base;
  for (let i = 0; i <= 60; i++) {
    v = Math.min(0.95, Math.max(0.08, v + (r() - 0.5) * amp * 0.6));
    pts.push([(i / 60) * w, h - v * h]);
  }
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${line}L${w} ${h}L0 ${h}Z" fill="${color}" fill-opacity=".18"/><path d="${line}" fill="none" stroke="${color}" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
}

/** Usage chart: memory and CPU areas plus a dashed players line over 24 hours, with an offline gap. */
export function usage(w = 820, h = 170) {
  const r = rng('usage');
  const series = (base, amp) => {
    const out = [];
    let v = base;
    for (let i = 0; i <= 96; i++) {
      v = Math.min(0.92, Math.max(0.12, v + (r() - 0.5) * amp));
      out.push(v);
    }
    return out;
  };
  const mem = series(0.5, 0.08), cpu = series(0.35, 0.16), pl = series(0.55, 0.2);
  const gap = [34, 40];
  const path = (s, close) => {
    let d = '';
    let seg = [];
    const flush = () => {
      if (!seg.length) return;
      const l = seg.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
      d += close ? `${l}L${seg.at(-1)[0].toFixed(1)} ${h}L${seg[0][0].toFixed(1)} ${h}Z` : l;
      seg = [];
    };
    s.forEach((v, i) => {
      if (i > gap[0] && i < gap[1]) return flush();
      seg.push([(i / 96) * w, h - v * h]);
    });
    flush();
    return d;
  };
  const gx = (gap[0] / 96) * w, gw = ((gap[1] - gap[0]) / 96) * w;
  const grid = [0.25, 0.5, 0.75].map((y) => `<path d="M0 ${h * y}H${w}" stroke="var(--w1)" stroke-width="1"/>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" preserveAspectRatio="none" aria-hidden="true" style="display:block">${grid}
<rect x="${gx}" y="0" width="${gw}" height="${h}" fill="url(#hatch)"/><defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V6" stroke="var(--w3)" stroke-width="2"/></pattern></defs>
<path d="${path(mem, true)}" fill="var(--chart-1)" fill-opacity=".16"/><path d="${path(mem)}" fill="none" stroke="var(--chart-1)" stroke-width="1.6"/>
<path d="${path(cpu, true)}" fill="var(--chart-2)" fill-opacity=".1"/><path d="${path(cpu)}" fill="none" stroke="var(--chart-2)" stroke-width="1.6"/>
<path d="${path(pl)}" fill="none" stroke="#55ff55" stroke-width="1.4" stroke-dasharray="3 3"/></svg>`;
}

/** The dialog frame of the admin Create server wizard: segmented progress, "n of N", question, body, footer. */
export function dialog({ step, of, kick, q, hint, body, back = true, next = 'Continue', size = '', left = '' }) {
  const segs = Array.from({ length: of }, (_, i) => `<i class="${i < step - 1 ? 'd' : i === step - 1 ? 'a' : ''}"></i>`).join('');
  return `<div class="dlg ${size}" role="dialog" aria-modal="true" aria-label="${kick.replace(/<[^>]*>/g, '').split(' · ')[0]}"><div class="prog">${segs}</div>
<div class="top"><div class="grow"><div class="kick">${kick}</div><h2 class="q">${q}</h2>${hint ? `<p class="hint">${hint}</p>` : ''}</div><span class="of">${step} of ${of}</span><span class="x">${ic('x', 16)}</span></div>
<div class="bd">${body}</div>
<div class="ft">${left || `<span class="kbd">↵</span> continue`}<span class="acts">${back ? '<button class="btn">Back</button>' : '<button class="btn">Cancel</button>'}<button class="btn pri">${next}</button></span></div></div>`;
}
