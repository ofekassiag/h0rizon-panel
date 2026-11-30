// CAPTURE=<dir> (app.mjs): after a desktop check has run, save what the page shows as a design-system preview
// source: the page content (the shell's `.dk-c`, else `main`) plus any portals (dialogs, popovers, the jar deck), and
// every app CSS rule that matches something in it. tools/ds-site/from-app.mjs turns these into
// design-system/components/<Comp>/preview.html and components/market.css. Rules are keyed by stylesheet + index so
// several captures merge into one stylesheet in source order.
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const DS = new URL('../../design-system/', import.meta.url).pathname;
// The design system's own rules are left out: the viewer loads tokens.css and bundle.css already.
const dsCss = async () =>
  (await Promise.all(['tokens.css', 'components/bundle.css'].map((f) => readFile(DS + f, 'utf8'))))
    .join('\n')
    .replace(/@import[^;]+;/g, '');

export async function capture(page, dir, name) {
  await mkdir(dir, { recursive: true });
  const data = await page.evaluate((ds) => {
    const dsSheet = new CSSStyleSheet();
    dsSheet.replaceSync(ds);
    const known = new Set();
    const collect = (rules) => { for (const r of rules) { known.add(r.cssText); if (r.cssRules && r.selectorText === undefined) collect(r.cssRules); } };
    collect(dsSheet.cssRules);
    const DYNAMIC =
      /::?(hover|focus|focus-visible|focus-within|active|visited|before|after|placeholder|selection|marker|backdrop|first-letter|first-line|-webkit-[a-z-]+|-moz-[a-z-]+|target|open|popover-open|user-invalid|autofill)(\([^()]*\))?/g;
    const split = (s) => {
      const out = [];
      let depth = 0, cur = '';
      for (const ch of s) {
        if (ch === '(') depth++;
        if (ch === ')') depth--;
        if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
      }
      out.push(cur);
      return out.map((x) => x.trim()).filter(Boolean);
    };
    const content = document.querySelector('.dk-c') ?? document.querySelector('main') ?? document.getElementById('root');
    const portals = [...document.body.children].filter(
      (el) => el.id !== 'root' && !['SCRIPT', 'STYLE', 'LINK', 'NOSCRIPT', 'TEMPLATE'].includes(el.tagName) && el.innerHTML.trim(),
    );
    const app = document.getElementById('root');
    let roots = [content, ...portals];
    const matches = (sel) => {
      const s = sel.replace(DYNAMIC, '').replace(/\s+([>+~])\s*$/, '').trim() || '*';
      if (/^(:root|html|body)\b/.test(s)) return true;
      try {
        return roots.some((r) => r.matches(s) || r.querySelector(s));
      } catch {
        return true; // a selector this engine can't test: keep it
      }
    };
    // leaf rules with their key (sheet.index.index…) and the at-rule heads around them, so captures merge per rule
    const used = [];
    const walk = (rules, sheet, path, heads) => {
      [...rules].forEach((rule, i) => {
        const key = `${path}.${String(i).padStart(4, '0')}`;
        if (known.has(rule.cssText)) return;
        if (rule.selectorText !== undefined) {
          if (split(rule.selectorText).some(matches)) used.push({ sheet, key, heads, css: rule.cssText });
        } else if (rule.cssRules && !(rule instanceof CSSKeyframesRule)) {
          walk(rule.cssRules, sheet, key, [...heads, rule.cssText.slice(0, rule.cssText.indexOf('{')).trim()]);
        } else {
          used.push({ sheet, key, heads, css: rule.cssText }); // @font-face, @keyframes, @property
        }
      });
    };
    const collectUsed = () => {
      used.length = 0;
      for (const s of document.styleSheets) {
        const href = s.href ? new URL(s.href).pathname.split('/').pop().replace(/-[A-Za-z0-9_-]{8}\.css$/, '') : 'inline';
        try { walk(s.cssRules, href, href, []); } catch { /* cross-origin */ }
      }
      return [...used];
    };
    const usedContent = collectUsed();
    // the whole app frame too (the shell's sidebar and top bar), for previews of the shell itself
    roots = [app, ...portals];
    const usedShell = collectUsed();
    const clean = (el) => {
      const c = el.cloneNode(true);
      c.querySelectorAll('script').forEach((x) => x.remove());
      return c.outerHTML;
    };
    // where the content sat (the shell's rail and bar are left out), so floating popovers can be moved with it
    const box = content.getBoundingClientRect();
    return { content: content.innerHTML, shell: app.innerHTML, portals: portals.map(clean), contentClass: content.className, offset: { x: Math.round(box.left), y: Math.round(box.top) }, used: usedContent, usedShell };
  }, await dsCss());
  await writeFile(`${dir}/${name}.json`, JSON.stringify({ name, url: page.url(), ...data }));
}
