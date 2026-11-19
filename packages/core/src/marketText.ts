/**
 * Marketplace descriptions, cleaned for people (owner, 2026-11-17: "get all the useless text out of the
 * description"). Provider descriptions are written for Modrinth, GitHub or SpigotMC pages: HTML blocks, badge rows,
 * banners, YouTube embeds, "Modrinth | CurseForge | Discord" link bars and Downloads / Support / Donate sections.
 * On our item page that is noise (we already show the downloads, links and platforms), so this turns a description
 * into the small Markdown subset `markdown.ts` renders: headings, paragraphs, lists, bold, italic, code and links.
 *
 * The output is still untrusted text: it is only ever parsed by `markdown()` into a tree, never used as HTML.
 */

/** Sections nobody needs on our page: we show downloads, links and platforms ourselves. */
const NOISE_SECTION =
  /^((useful |quick |other |important )?links?|downloads?|donat\w*|sponsor\w*|patreon|ko-?fi|discord|credits?|special thanks|thanks|icons?|partners?|metrics|bstats|stats|statistics|socials?|advertisement|my other|check out my other|other (projects|plugins|mods))\b|^(support( us| me| the project| and help| & help)?|contact( us| me)?|community|license|licensing|help)$/i;

const ENTITY: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
};
const decode = (s: string) =>
  s
    .replace(/&(nbsp|amp|lt|gt|quot|apos|#39);/g, (_, e: string) => ENTITY[e] ?? '')
    .replace(/&#(\d{1,6});/g, (_, n: string) => {
      const c = Number(n);
      return c > 31 && c < 0x10ffff ? String.fromCodePoint(c) : '';
    });

const attr = (tag: string, name: string) =>
  new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
    .exec(tag)
    ?.slice(1)
    .find(Boolean) ?? '';

/** HTML inside Markdown (or a whole HTML description) as Markdown. Tags we don't keep are dropped, text stays. */
export function htmlToMarkdown(src: string, rich = false): string {
  let s = src.replace(/<!--[\s\S]*?-->/g, '');
  if (rich) {
    // HTML tables as pipe tables (a row of only <th> gets a separator under it) and images as Markdown images
    s = s
      .replace(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi, (_, row: string) => {
        const cells = [...row.matchAll(/<t([dh])\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi)];
        if (!cells.length) return '';
        const text = cells.map((c) =>
          htmlToMarkdown(c[2] ?? '')
            .replace(/\s+/g, ' ')
            .replace(/\|/g, '\\|')
            .trim(),
        );
        const line = `| ${text.join(' | ')} |`;
        return cells.every((c) => c[1]?.toLowerCase() === 'h')
          ? `\n${line}\n|${' --- |'.repeat(cells.length)}`
          : `\n${line}`;
      })
      .replace(/<\/?(table|thead|tbody|tfoot)\b[^>]*>/gi, '\n\n')
      .replace(/<img\b[^>]*>/gi, (tag) => {
        const url = attr(tag, 'src');
        return url ? `\n\n![${attr(tag, 'alt').replace(/[[\]]/g, '')}](${url})\n\n` : '';
      });
  }
  return (
    s
      .replace(/<(script|style|iframe|video|audio|object|svg|noscript)\b[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<(img|iframe|video|source|embed|input|hr)\b[^>]*>/gi, '')
      .replace(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi, (_, a: string, inner: string) => {
        const text = inner
          .replace(/<[^>]+>/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        const href = attr(` ${a}`, 'href');
        return text ? (href ? `[${text}](${href})` : text) : '';
      })
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<h[1-6]\b[^>]*>/gi, '\n\n## ')
      .replace(/<\/h[1-6]\s*>/gi, '\n\n')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<\/li\s*>/gi, '')
      .replace(
        /<\/?(p|div|center|section|article|header|footer|ul|ol|table|tr|blockquote|details|summary|figure)\b[^>]*>/gi,
        '\n\n',
      )
      .replace(/<\/?(b|strong)\b[^>]*>/gi, '**')
      .replace(/<\/?(i|em)\b[^>]*>/gi, '*')
      .replace(/<\/?code\b[^>]*>/gi, '`')
      .replace(/<\/t[dh]\s*>/gi, ' ')
      .replace(/<\/?[a-z][a-z0-9-]*\b[^>]*>/gi, '')
      .replace(/\*\*\s*\*\*/g, '')
      // BBCode (SpigotMC)
      .replace(/\[(?:\/?(?:size|color|font|center|left|right|indent|spoiler|media|img|attach)[^\]]*)\]/gi, '')
      .replace(/\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi, '[$2]($1)')
      .replace(/\[\/?b\]/gi, '**')
      .replace(/\[\/?i\]/gi, '*')
  );
}

/** "[A](x) | [B](y) · [C](z)": a line made only of links and separators. */
const LINK = /!?\[[^\]]*\]\([^)\s]*\)/g;
const onlyLinks = (line: string) => {
  const links = line.match(LINK)?.length ?? 0;
  return links > 0 && !line.replace(LINK, '').replace(/[\s|•·,/\\-]+/g, '').length ? links : 0;
};

const headText = (h: string) =>
  h
    .replace(/^#+\s*/, '')
    .replace(LINK, (m) => /^\[([^\]]*)\]/.exec(m)?.[1] ?? '')
    .replace(/[*_`:]/g, '')
    .replace(/[^\p{L}\p{N}&\s'-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

const GONE = '\u0000';
/** A table row as "a — b" (the header row in bold). */
const cells = (row: string, head: boolean) => {
  const t = row
    .slice(1, -1)
    .split('|')
    .map((c) => c.trim())
    .filter(Boolean)
    .join(' — ');
  return head && t ? `**${t}**` : t;
};

/** Badge and counter images (shields.io and friends, SVGs): noise next to our own stats. */
export function isBadge(url: string): boolean {
  return (
    /\.svg(\?|#|$)/i.test(url) ||
    /(shields\.io|badgen\.net|badge|bstats\.org|way2muchnoise|discordapp\.com\/api|\/workflows\/|forthebadge|ko-fi\.com|patreon\.com|buymeacoffee|widget)/i.test(
      url,
    )
  );
}
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

/**
 * A provider description, cleaned: HTML to Markdown, images, badges, embeds and link bars removed, a first heading
 * that only repeats the project name dropped, and Downloads / Links / Support / Donate / Discord / Credits sections
 * left out. Never returns more than `max` characters.
 */
export function cleanDescription(
  src: string,
  title = '',
  max = 20_000,
  opts: { rich?: boolean } = {},
): string {
  const rich = !!opts.rich;
  let s = htmlToMarkdown(decode(src.replace(/\r\n?/g, '\n')), rich)
    .replace(/[​-‍﻿]/g, '')
    // badges and images, linked or not (rich: a screenshot that isn't a link or a badge stays)
    .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, '')
    .replace(/!\[[^\]]*\]\(([^)]*)\)/g, (m, url: string) => (rich && !isBadge(url) ? m : ''))
    // GitHub alerts and quotes
    .replace(
      /^\s*>\s?\[!(\w+)\]\s*$/gim,
      (_, k: string) => `**${k[0]?.toUpperCase()}${k.slice(1).toLowerCase()}:**`,
    )
    .replace(/^\s*>\s?/gm, '')
    // setext headings ("Title\n====")
    .replace(/^(.+)\n[=-]{3,}\s*$/gm, '## $1');

  // tables: link tables ("Discord: | discord.gg/…") go, others read as "a — b" rows
  const rows = s.split('\n');
  for (let i = 0; i < rows.length; i++) {
    if (!/^\s*\|.*\|\s*$/.test(rows[i] ?? '')) continue;
    let j = i;
    while (j < rows.length && /^\s*\|.*\|\s*$/.test(rows[j] ?? '')) j++;
    const block = rows.slice(i, j);
    const linky = block.filter((r) => /\[[^\]]*\]\([^)\s]*\)/.test(r)).length;
    const drop = linky * 2 >= block.length - 1 && linky > 0;
    if (rich && !drop && j - i > 1) {
      i = j - 1; // a real table: the renderer draws it
      continue;
    }
    for (let k = i; k < j; k++) {
      const t = (rows[k] ?? '').trim();
      rows[k] = drop || /^\|?[\s:|-]+\|[\s:|-]*$/.test(t) ? GONE : cells(t, k === i && j - i > 1);
    }
    i = j - 1;
  }
  s = rows.filter((r) => r !== GONE && !/^\s*(```|~~~)/.test(r)).join('\n');

  const out: string[] = [];
  let skip = 0; // heading level of a section being left out
  let titleSeen = false;
  for (const raw of s.split('\n')) {
    const t = raw.trim();
    const h = /^(#{1,6})\s+(.*)$/.exec(t);
    if (h) {
      const level = h[1]?.length ?? 1;
      if (skip && level > skip) continue;
      skip = 0;
      const text = headText(t);
      if (!text) continue;
      if (NOISE_SECTION.test(text)) {
        skip = level;
        continue;
      }
      // the project name again (once): the page already shows it
      if (!titleSeen && title && key(title).length > 2 && key(text).startsWith(key(title))) {
        titleSeen = true;
        continue;
      }
      out.push('', `### ${text}`, '');
      continue;
    }
    if (skip) continue;
    // separators, table rules, lone pipes
    if (/^[|•·]$/.test(t)) continue;
    if (/^([-*_=]\s*){3,}$/.test(t) || (!rich && /^\|?[\s:|-]+\|[\s:|-]*$/.test(t))) {
      out.push('');
      continue;
    }
    // link bars ("Modrinth | CurseForge | Discord"), and lines with just a few links side by side
    if (onlyLinks(t) >= 2) continue;
    out.push(t);
  }
  s = out.join('\n');
  // a paragraph that is only links on their own lines (the Simple Voice Chat header) is a link bar too
  s = s
    .split(/\n{2,}/)
    .filter((para) => {
      const rows = para
        .split('\n')
        .map((r) => r.trim())
        .filter(Boolean);
      return !(rows.length >= 2 && rows.every((r) => onlyLinks(r) > 0));
    })
    // a heading with nothing under it (its section was only an embed or images)
    .filter(
      (para, i, all) =>
        !(/^### [^\n]*$/.test(para) && (i === all.length - 1 || /^### /.test(all[i + 1] ?? ''))),
    )
    .join('\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (s.length > max) s = `${s.slice(0, max).replace(/\s+\S*$/, '')}…`;
  return s;
}
