// The /design viewer (D-047): reads index.json (web/ds-site/build.mjs) and shows each component's preview the way the
// design system's own viewer does: tokens.css + components/bundle.css (+ components/market.css when the card asks
// for it) + components/bundle.js, the preview's markup and its inline script, in an iframe per theme and width.
(() => {
  const THEMES = [
    ['dark', 'Dark'],
    ['light', 'Light'],
    ['charcoal', 'Charcoal'],
  ];
  // Fit: the card's own width when it sets one (the Marketplace captures are 1440px), scaled down to fit
  const WIDTHS = [
    ['fill', 'Fit'],
    ['1024', '1024'],
    ['390', 'Phone'],
  ];
  const NEW = new Set([
    'MarketBrowse',
    'MarketJarStack',
    'MarketPresets',
    'MarketCreator',
    'MarketLibrary',
    'MarketCollections',
    'MarketWatching',
    'AdminMarketCuration',
    'AdminUsers',
    'AdminRoles',
    'AdminNodes',
    'AdminLocations',
    'AdminResources',
    'AdminEggs',
    'AdminBackups',
    'AdminAnnouncements',
    'AdminSignInProviders',
    'AdminSelfServe',
    'AdminSystem',
    'AccountPage',
    'ActivityLog',
    'ServerDatabases',
    'ServerNetworking',
    'AllServers',
    'FocusSheet',
    'ForPicker',
    'PublicPages',
  ]);
  const UPDATED = new Set([
    'MarketplaceHome',
    'MarketItemPage',
    'AdminModeration',
    'AdminOverview',
    'AdminSidebar',
    'AdminSearch',
    'AdminServerList',
    'AdminServerDetail',
    'AdminCreateServer',
    'AdminSettings',
    'AdminDialogs',
    'PermissionMatrix',
  ]);
  const base = new URL('.', location.href).href;
  const $ = (s) => document.querySelector(s);
  const esc = (s) =>
    String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  let theme = localStorage.getItem('h0.ds-theme') || 'dark';
  let width = localStorage.getItem('h0.ds-width') || 'fill';
  let data;

  /** Small Markdown: headings, lists, fences, tables, paragraphs, `code`, **bold**, *em*, [links](…). */
  function md(src) {
    const inline = (s) =>
      esc(s)
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
        .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
        .replace(
          /\[([^\]]+)\]\(([^)\s]+)\)/g,
          (_, t, h) => `<a href="${/^https?:/.test(h) ? h : '#'}">${t}</a>`,
        );
    const out = [];
    const lines = src.replace(/\r/g, '').split('\n');
    for (let i = 0; i < lines.length; ) {
      const l = lines[i];
      if (/^```/.test(l)) {
        const buf = [];
        for (i++; i < lines.length && !/^```/.test(lines[i]); i++) buf.push(lines[i]);
        i++;
        out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`);
      } else if (/^#{1,4} /.test(l)) {
        const n = l.match(/^#+/)[0].length;
        out.push(`<h${n}>${inline(l.slice(n + 1))}</h${n}>`);
        i++;
      } else if (/^\s*([-*]|\d+\.) /.test(l)) {
        const ordered = /^\s*\d+\./.test(l);
        const items = [];
        while (i < lines.length && /^\s*([-*]|\d+\.) /.test(lines[i])) {
          let item = lines[i].replace(/^\s*([-*]|\d+\.) /, '');
          for (
            i++;
            i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*]|\d+\.) /.test(lines[i]);
            i++
          )
            item += ` ${lines[i].trim()}`;
          items.push(`<li>${inline(item)}</li>`);
        }
        out.push(ordered ? `<ol>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`);
      } else if (/^\|/.test(l)) {
        const rows = [];
        for (; i < lines.length && /^\|/.test(lines[i]); i++)
          if (!/^\|[\s:|-]+\|$/.test(lines[i])) rows.push(lines[i]);
        const cells = (r) =>
          r
            .replace(/^\||\|$/g, '')
            .split('|')
            .map((c) => c.trim());
        out.push(
          `<table>${rows
            .map(
              (r, n) =>
                `<tr>${cells(r)
                  .map((c) => (n ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`))
                  .join('')}</tr>`,
            )
            .join('')}</table>`,
        );
      } else if (!l.trim()) {
        i++;
      } else {
        const buf = [];
        for (
          ;
          i < lines.length && lines[i].trim() && !/^(#{1,4} |```|\||\s*([-*]|\d+\.) )/.test(lines[i]);
          i++
        )
          buf.push(lines[i]);
        out.push(`<p>${inline(buf.join(' '))}</p>`);
      }
    }
    return out.join('\n');
  }

  function nav(current) {
    const q = $('#q').value.trim().toLowerCase();
    const groups = new Map();
    for (const c of data.components) {
      if (q && !`${c.name} ${c.summary} ${c.group}`.toLowerCase().includes(q)) continue;
      if (!groups.has(c.group)) groups.set(c.group, []);
      groups.get(c.group).push(c);
    }
    const order = ['Marketplace', ...[...groups.keys()].filter((g) => g !== 'Marketplace').sort()];
    const top = q
      ? ''
      : [
          ['', 'Overview'],
          ['tokens', 'Colour tokens'],
          ['icons', 'Icons'],
        ]
          .map(
            ([h, t]) => `<a class="it" href="#/${h}"${current === h ? ' aria-current="page"' : ''}>${t}</a>`,
          )
          .join('');
    $('#nav').innerHTML =
      top +
      order
        .filter((g) => groups.has(g))
        .map(
          (g) =>
            `<h2>${esc(g)} <span class="v-mute" style="font-weight:400">(${groups.get(g).length})</span></h2>${groups
              .get(g)
              .map((c) => {
                const tag = NEW.has(c.name)
                  ? '<span class="new">New</span>'
                  : UPDATED.has(c.name)
                    ? '<span class="new">Updated</span>'
                    : '';
                return `<a class="it" href="#/c/${c.name}"${current === `c/${c.name}` ? ' aria-current="page"' : ''}>${esc(c.name)}${tag}</a>`;
              })
              .join('')}`,
        )
        .join('');
  }

  const seg = (id, opts, cur) =>
    `<div class="v-seg" role="group" aria-label="${id}">${opts.map(([v, t]) => `<button type="button" data-${id}="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;

  function doc(html, css) {
    return `<!doctype html><html data-theme="${theme}"><head><meta charset="utf-8"><base href="${base}">
<link rel="stylesheet" href="tokens.css">${
      css
        ? // captured from the app (D-047): bundle.css sits in the components layer under Tailwind's utilities, as in the app
          `<style>@layer properties, theme, base, components, utilities;</style><style>@import url("components/bundle.css") layer(components);</style><link rel="stylesheet" href="components/${css}.css">`
        : '<link rel="stylesheet" href="components/bundle.css">'
    }
<script src="components/bundle.js"></script><style>body{margin:0;background:var(--bg);color:var(--text)}</style></head>
<body>${html}<script>document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(a)e.preventDefault()},true)</script></body></html>`;
  }

  async function showComponent(name, stateIx) {
    const c = data.components.find((x) => x.name === name);
    if (!c) return showOverview();
    const states = [{ label: 'Default', file: c.preview }, ...c.states];
    const st = states[Math.min(Number(stateIx) || 0, states.length - 1)];
    const ix = data.components.indexOf(c);
    const prev = ix > 0 ? data.components[ix - 1] : null;
    const next = ix < data.components.length - 1 ? data.components[ix + 1] : null;
    $('#main').innerHTML =
      `<div class="v-head"><div><h1>${esc(c.name)}</h1><p>${esc(c.summary)}</p></div></div>
<div class="v-bar">${states.length > 1 ? `<div class="v-seg" role="group" aria-label="State">${states.map((s, i) => `<button type="button" data-state="${i}" aria-pressed="${s === st}">${esc(s.label)}</button>`).join('')}</div>` : ''}
<span class="v-grow"></span>${seg('width', WIDTHS, width)}${seg('theme', THEMES, theme)}</div>
<div class="v-frame" style="max-width:${width === 'fill' ? '100%' : `${width}px`}"><iframe style="${width === 'fill' && c.width ? `width:${c.width}px` : ''}" title="${esc(c.name)} preview, ${esc(st.label)}" loading="lazy"></iframe></div>
<div style="display:flex;align-items:center;gap:12px;margin:18px 0 24px;padding-top:14px;border-top:1px solid var(--w1);font-size:13px">${prev ? `<a href="#/c/${prev.name}">← ${esc(prev.name)}</a>` : '<span></span>'}<span style="flex:1"></span>${next ? `<a href="#/c/${next.name}">${esc(next.name)} →</a>` : ''}</div>
<article class="v-doc">${md(c.readme)}</article>`;
    const frame = $('.v-frame iframe');
    frame.style.height = `${c.height}px`;
    // Fit: a card drawn at a fixed width (the Marketplace captures are 1440px) is scaled down to the space there is
    const scale = () => {
      if (width !== 'fill' || !c.width) return;
      frame.style.zoom = String(Math.min(1, frame.parentElement.clientWidth / c.width));
    };
    scale();
    new ResizeObserver(scale).observe(frame.parentElement);
    const html = await (await fetch(st.file)).text();
    frame.srcdoc = doc(html, c.css);
    frame.onload = () => {
      const d = frame.contentDocument;
      const fit = () => {
        const overlay = d.querySelector('[role="dialog"], [role="alertdialog"], .mf-jpop');
        frame.style.height = `${Math.max(overlay ? 900 : 200, d.documentElement.scrollHeight)}px`;
      };
      fit();
      setTimeout(fit, 500);
      new ResizeObserver(fit).observe(d.body);
    };
    $('#main')
      .querySelectorAll('[data-state]')
      .forEach((b) => {
        b.onclick = () => (location.hash = `#/c/${name}/${b.dataset.state}`);
      });
    bindBar(() => showComponent(name, stateIx));
  }

  function bindBar(redraw) {
    $('#main')
      .querySelectorAll('[data-theme]')
      .forEach((b) => {
        b.onclick = () => {
          theme = b.dataset.theme;
          localStorage.setItem('h0.ds-theme', theme);
          document.documentElement.dataset.theme = theme;
          redraw();
        };
      });
    $('#main')
      .querySelectorAll('[data-width]')
      .forEach((b) => {
        b.onclick = () => {
          width = b.dataset.width;
          localStorage.setItem('h0.ds-width', width);
          redraw();
        };
      });
  }

  let activeGroup = 'All';
  function showOverview() {
    const groups = [...new Set(data.components.map((c) => c.group))].sort((a, b) =>
      a === 'Marketplace' ? -1 : b === 'Marketplace' ? 1 : a.localeCompare(b),
    );
    const visible = activeGroup === 'All' ? groups : groups.filter((g) => g === activeGroup);
    $('#main').innerHTML =
      `<div class="v-head"><div><h1>${esc(data.name)}</h1><p>${data.components.length} components. Latest: ${esc(data.lastChange)}</p></div><span class="v-grow"></span>${seg('theme', THEMES, theme)}</div>
<div class="v-bar" style="flex-wrap:wrap;gap:6px"><div class="v-seg" role="group" aria-label="Filter by group" style="flex-wrap:wrap">${[
        'All',
        ...groups,
      ]
        .map(
          (g) =>
            `<button type="button" data-group="${esc(g)}" aria-pressed="${g === activeGroup}">${esc(g)}</button>`,
        )
        .join('')}</div></div>
${visible
  .map(
    (g) =>
      `<h2>${esc(g)} <span class="v-mute" style="font-weight:400">(${data.components.filter((c) => c.group === g).length})</span></h2><div class="v-cards">${data.components
        .filter((c) => c.group === g)
        .map(
          (c) =>
            `<a class="v-card" href="#/c/${c.name}"><b>${esc(c.name)}</b><small>${esc(c.summary)}</small></a>`,
        )
        .join('')}</div>`,
  )
  .join('')}
<article class="v-doc">${md(data.readme)}</article>`;
    $('#main')
      .querySelectorAll('[data-group]')
      .forEach((b) => {
        b.onclick = () => {
          activeGroup = b.dataset.group;
          showOverview();
        };
      });
    bindBar(showOverview);
  }

  async function showIcons() {
    const m = await (await fetch('manifest.json')).json();
    const icons = m.assetGroups.flatMap((g) => g.order.map((f) => `assets/${g.name}/${f}`));
    $('#main').innerHTML =
      `<div class="v-head"><div><h1>Icons</h1><p>${icons.length} icons, 24px grid, 1.6px stroke. Click any icon to copy its name.</p></div><span class="v-grow"></span>${seg('theme', THEMES, theme)}</div>
<div class="v-icons">${icons
        .map((p) => {
          const nm = p.split('/').pop().replace('.svg', '');
          return `<figure data-copy="${esc(nm)}" style="cursor:pointer" title="Click to copy ${esc(nm)}"><img src="${p}" alt=""><figcaption>${esc(nm)}</figcaption></figure>`;
        })
        .join('')}</div>`;
    $('#main')
      .querySelectorAll('[data-copy]')
      .forEach((el) => {
        el.onclick = () => {
          navigator.clipboard?.writeText(el.dataset.copy);
          const cap = el.querySelector('figcaption');
          const orig = el.dataset.copy;
          cap.textContent = 'Copied!';
          setTimeout(() => (cap.textContent = orig), 900);
        };
      });
    bindBar(showIcons);
  }

  async function showTokens() {
    const t = await (await fetch('tokens.json')).json();
    const toks = t.color.tokens;
    const list = Array.isArray(toks)
      ? toks
      : Object.entries(toks).map(([name, v]) => ({ name, ...(typeof v === 'object' ? v : { value: v }) }));
    $('#main').innerHTML =
      `<div class="v-head"><div><h1>Colour tokens</h1><p>Every colour is a token. Click any swatch to copy <code>var(--name)</code>.</p></div><span class="v-grow"></span>${seg('theme', THEMES, theme)}</div>
<div class="v-sw">${list.map((k) => `<div data-copy="var(--${esc(k.name)})" style="cursor:pointer" title="Click to copy var(--${esc(k.name)})"><i style="background:var(--${esc(k.name)})"></i><span><b>${esc(k.name)}</b>${k.usage ? `<br><small class="v-mute">${esc(k.usage)}</small>` : ''}</span></div>`).join('')}</div>`;
    $('#main')
      .querySelectorAll('[data-copy]')
      .forEach((el) => {
        el.onclick = () => {
          navigator.clipboard?.writeText(el.dataset.copy);
          const b = el.querySelector('b');
          const orig = b.textContent;
          b.textContent = 'Copied!';
          setTimeout(() => (b.textContent = orig), 900);
        };
      });
    bindBar(showTokens);
  }

  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    const [kind, name, st] = h.split('/');
    nav(kind === 'c' ? `c/${name}` : kind || '');
    if (kind === 'c') showComponent(decodeURIComponent(name), st);
    else if (kind === 'icons') showIcons();
    else if (kind === 'tokens') showTokens();
    else showOverview();
    $('#main').scrollTop = 0;
  }

  document.documentElement.dataset.theme = theme;
  fetch('index.json')
    .then((r) => r.json())
    .then((d) => {
      data = d;
      $('#q').addEventListener('input', () =>
        nav(location.hash.replace(/^#\/?/, '').split('/').slice(0, 2).join('/')),
      );
      document.addEventListener('keydown', (e) => {
        if (
          (e.key === '/' && document.activeElement !== $('#q')) ||
          ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')
        ) {
          e.preventDefault();
          $('#q').focus();
          $('#q').select();
        } else if (e.key === 'Escape' && document.activeElement === $('#q')) {
          $('#q').value = '';
          $('#q').blur();
          nav(location.hash.replace(/^#\/?/, '').split('/').slice(0, 2).join('/'));
        }
      });
      addEventListener('hashchange', route);
      route();
    })
    .catch(
      () => ($('#main').innerHTML = '<p class="v-mute">The design system index could not be loaded.</p>'),
    );
})();
