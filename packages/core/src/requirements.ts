// What a project's description says it needs. Providers only list dependencies they can express (a Modrinth
// plugin that needs Vault, hosted on SpigotMC, lists nothing), so authors write it in prose instead:
// "You also need **[Vault](…)** for prefix/suffix support." This reads such sentences and returns the names they
// point at. It is a hint, never a fact: the app shows it as "mentioned in the description" and never installs from it.
//
// A name only counts when the author made it a link or bold, and it must sit on the right side of the trigger word:
// after it for "requires X", "you need X", "depends on X", "we recommend X"; before it for "X needs to be installed",
// "X is required". Platforms, Java and community links are skipped.

export interface Mention {
  name: string;
  /** https link the author gave, if any. */
  url: string | null;
  /** `needs` = the text says it is needed; `recommended` = recommended or optional. */
  strength: 'needs' | 'recommended';
  /** The sentence it came from, without markdown. */
  reason: string;
}

const MAX_MENTIONS = 8;
const MAX_SENTENCE = 300;
// a description is author-written text shown to everyone: bound the work it can cause
const MAX_BODY = 50_000;
const MAX_LINE = 2_000;

const ACTIVE =
  /\b(?:requires?|depends?\s+on|you(?:'ll|\s+will)?\s+(?:also\s+)?need|recommend(?:s|ed)?|suggest(?:s|ed)?|soft-?depends?(?:\s+on)?|dependenc(?:y|ies))\b/i;
const PASSIVE =
  /\b(?:needs?\s+to\s+be\s+installed(?:\s+too)?|(?:is|are)\s+(?:also\s+)?required|must\s+be\s+installed|has\s+to\s+be\s+installed)\b/i;
const HARD =
  /\b(?:requires?|depends?\s+on|you(?:'ll|\s+will)?\s+(?:also\s+)?need|(?:is|are)\s+required|needs?\s+to\s+be\s+installed|must\s+be\s+installed)\b/i;
const SOFT =
  /\b(?:optional(?:ly)?|soft-?depend\w*|recommend(?:s|ed)?|suggest(?:s|ed)?|works?\s+(?:best\s+|better\s+)?with|compatible\s+with|supports)\b/i;

// platforms, runtimes and filler: never a dependency a user installs
const SKIP_NAMES = new Set(
  [
    'minecraft',
    'java',
    'paper',
    'spigot',
    'bukkit',
    'craftbukkit',
    'purpur',
    'folia',
    'pufferfish',
    'fabric',
    'forge',
    'neoforge',
    'quilt',
    'velocity',
    'bungeecord',
    'waterfall',
    'sponge',
    'discord',
    'github',
    'patreon',
    'modrinth',
    'curseforge',
    'hangar',
    'or',
    'and',
    'not',
    'any',
    'all',
    'the',
    'this',
    'that',
    'both',
    'optional',
    'required',
    'note',
    'important',
  ].map((s) => s.toLowerCase()),
);
const NOISE =
  /\b(?:join|help|support|guide|docs?|documentation|wiki|here|click|download|server|customi[sz]e\w*|override|translation|license|donat\w*|patreon|ko-fi|premium|version|versions|update|updates|latest)\b/i;
const BLOCKED_HOSTS =
  /(?:^|\.)(?:discord\.(?:gg|com)|patreon\.com|ko-fi\.com|paypal\.com|buymeacoffee\.com|youtube\.com|youtu\.be|twitter\.com|x\.com|twitch\.tv|bstats\.org)$/i;

/** Markdown and HTML to plain lines, keeping links as `[text](url)`. */
function normalise(body: string): string {
  return body
    .replace(/<img\b[^>]{0,500}>/gi, '')
    .replace(/<a\b[^>]{0,500}?href=["']([^"']{1,500})["'][^>]{0,500}>([\s\S]{0,300}?)<\/a>/gi, '[$2]($1)')
    .replace(/<br\s*\/?>|<\/(?:p|li|div|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]{1,500}>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\r/g, '');
}

const plain = (s: string) =>
  s
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function acceptable(name: string, selfTitle: string): boolean {
  const n = name.trim();
  if (n.length < 2 || n.length > 40) return false;
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _.+-]*$/u.test(n)) return false;
  if (/^\d/.test(n) || /^java\b/i.test(n)) return false;
  if (n.split(/\s+/).length > 4) return false;
  if (/^(?:the|a|an|our|my|your)\s/i.test(n) || /\.[a-z]{2,6}$/i.test(n)) return false; // "the Issues page", a domain or a file
  if (SKIP_NAMES.has(n.toLowerCase()) || NOISE.test(n)) return false;
  return n.toLowerCase() !== selfTitle.trim().toLowerCase();
}

function safeUrl(u: string | undefined): string | null {
  if (!u) return null;
  try {
    const x = new URL(u);
    if (x.protocol !== 'https:' || BLOCKED_HOSTS.test(x.hostname)) return null;
    return x.href;
  } catch {
    return null;
  }
}

interface Entity {
  name: string;
  url: string | null;
  at: number;
}

/** Linked or bold names in a sentence, with where each sits. */
function entities(seg: string): Entity[] {
  const out: Entity[] = [];
  let rest = seg;
  // links first (their text may itself be bold); blank them so the bold pass doesn't see them twice
  rest = rest.replace(/\[([^\]]*)\]\(([^)\s]*)[^)]*\)/g, (m, text: string, url: string, at: number) => {
    const name = text.replace(/[*_`]/g, '').trim();
    if (name) out.push({ name, url: safeUrl(url), at });
    return ' '.repeat(m.length);
  });
  for (const m of rest.matchAll(/\*\*([^*\n]{2,40}?)\*\*(?!\s*:)/g)) {
    const raw = m[1] ?? '';
    if (/:\s*$/.test(raw)) continue; // a label like **Menus:**
    out.push({ name: raw.replace(/[_`]/g, '').trim(), url: null, at: m.index ?? 0 });
  }
  return out.sort((a, b) => a.at - b.at);
}

export function descriptionRequirements(body: string, selfTitle = ''): Mention[] {
  if (!body.trim()) return [];
  const found = new Map<string, Mention>();
  const add = (name: string, url: string | null, strength: Mention['strength'], seg: string) => {
    if (!acceptable(name, selfTitle)) return;
    const key = name.toLowerCase();
    const prev = found.get(key);
    if (prev) {
      if (prev.strength === 'recommended' && strength === 'needs') prev.strength = 'needs';
      if (!prev.url && url) prev.url = url;
      return;
    }
    found.set(key, { name, url, strength, reason: plain(seg).slice(0, 160) });
  };
  // cut the body, then drop absurdly long lines before any pattern runs on them
  const capped = body
    .slice(0, MAX_BODY)
    .split('\n')
    .filter((l) => l.length <= MAX_LINE)
    .join('\n');
  for (const line of normalise(capped).split('\n')) {
    if (line.length > MAX_LINE) continue;
    // "Dependencies: Vault, ProtocolLib" (plain names)
    const list = line.match(/^[\s>*-]*\**\s*(hard\s+|soft\s+)?dependenc(?:y|ies)\s*\**\s*:\s*\**\s*(.+)$/i);
    if (list) {
      const strength = /soft/i.test(list[1] ?? '') ? 'recommended' : 'needs';
      for (const part of plain(list[2] ?? '').split(/\s*(?:,|\band\b|\/)\s*/))
        add(part, null, strength, line);
      continue;
    }
    for (const seg of line.split(/(?<=[.!?])\s+(?=[A-Z*[-])/)) {
      if (seg.length > MAX_SENTENCE || seg.includes('~~')) continue; // struck-through text is out of date
      const passive = PASSIVE.exec(seg);
      const active = ACTIVE.exec(seg);
      if (!passive && !active) continue;
      const strength: Mention['strength'] =
        /\boptional(?:ly)?\b|soft-?depend/i.test(seg) || (SOFT.test(seg) && !HARD.test(seg))
          ? 'recommended'
          : 'needs';
      for (const e of entities(seg)) {
        const after = active ? e.at > active.index : false;
        const before = passive ? e.at < passive.index : false;
        if (after || before) add(e.name, e.url, strength, seg);
      }
    }
  }
  return [...found.values()].slice(0, MAX_MENTIONS);
}
