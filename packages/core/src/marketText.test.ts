import { describe, expect, it } from 'vitest';
import { markdown } from './markdown';
import { cleanDescription, htmlToMarkdown } from './marketText';

const SVC = `[Modrinth](https://modrinth.com/mod/x)
|
[CurseForge](https://legacy.curseforge.com/x)
|
[Discord](https://discord.gg/x)

# Simple Voice Chat

A proximity voice chat for [addons](https://modrepo.de/a).

<p align="center">
    <a href="https://discord.gg/x">
        <img src="https://cdn.modrinth.com/x.png" width="300">
    </a>
    <br/>
    <i>Please join the Discord!</i>
</p>

## Downloads

- [Fabric](https://modrinth.com/x?l=fabric)
- [Paper](https://modrinth.com/x?l=paper)

## Features

- Push to talk
- Groups`;

describe('cleanDescription', () => {
  it('drops link bars, the repeated title, HTML images and the Downloads section', () => {
    const out = cleanDescription(SVC, 'Simple Voice Chat');
    expect(out).not.toMatch(/CurseForge|<p|<img|<a |Downloads|Fabric\]|^# /m);
    expect(out).toContain('A proximity voice chat for [addons](https://modrepo.de/a).');
    expect(out).toContain('*Please join the Discord!*');
    expect(out).toContain('### Features\n\n- Push to talk\n- Groups');
  });

  it('drops badges, images, embeds, comments and link tables', () => {
    const src = `[![License](https://img.shields.io/x)](https://github.com/x)
![Banner](https://cdn.modrinth.com/b.png)
<!-- hidden -->
<iframe src="https://youtube.com/embed/x"></iframe>

Logs blocks.

| Quick Links |  |
| --- | --- |
| Discord: | [discord.gg/x](https://discord.gg/x) |
| Docs: | [docs](https://docs.x) |

| Command | What |
| --- | --- |
| /co i | inspect |`;
    const out = cleanDescription(src, 'CoreProtect');
    expect(out).toBe('Logs blocks.\n\n**Command — What**\n/co i — inspect');
  });

  it('leaves out Support / Donate / Discord / Credits sections and empty headings', () => {
    const src = `Intro.

## Donation Keys
Pay here.

### Still donation
More.

## Video Tutorial

## Usage
Use it.

## Support
Ask on Discord.`;
    expect(cleanDescription(src)).toBe('Intro.\n\n### Usage\n\nUse it.');
  });

  it('turns HTML and BBCode into Markdown, never keeping tags', () => {
    expect(htmlToMarkdown('<b>Hi</b> <a href="https://x.y">there</a><br><ul><li>one</li></ul>')).toContain(
      '**Hi** [there](https://x.y)\n',
    );
    const out = cleanDescription(
      '<script>alert(1)</script><div onclick="x">Text &amp; more</div>[b]bold[/b]',
    );
    expect(out).toBe('Text & more\n\n**bold**');
  });

  it('caps the length', () => {
    expect(cleanDescription('word '.repeat(10_000), '', 100).length).toBeLessThanOrEqual(101);
  });
});

describe('markdown headings and lists', () => {
  it('splits a heading, a paragraph and a list in one chunk', () => {
    const b = markdown('### Links\nSome text\n1. one\n2. two');
    expect(b.map((x) => x.t)).toEqual(['h', 'p', 'ul']);
    expect(b[2]).toMatchObject({ ordered: true, start: 1 });
  });
  it('keeps the number of a list that restarts after a blank line', () => {
    expect(markdown('1. a\n\n2. b')[1]).toMatchObject({ t: 'ul', ordered: true, start: 2 });
  });
});

describe('rich provider descriptions', () => {
  const src = `## Features
![Shot](https://cdn.example.com/shot.png)
[![Chat](https://img.shields.io/chat/1.svg)](https://chat.example.com/x)

| Command | What it does |
|---|---|
| \`/warp\` | Opens the warps menu |
| /sethome | Saves a home |

<table><tr><th>Key</th><th>Value</th></tr><tr><td><b>a</b></td><td>1</td></tr></table>
<img src="https://cdn.example.com/b.png" alt="Banner"><img src="javascript:alert(1)">`;
  it('keeps screenshots and tables, drops badges', () => {
    const out = cleanDescription(src, '', 20_000, { rich: true });
    expect(out).toContain('![Shot](https://cdn.example.com/shot.png)');
    expect(out).not.toContain('shields');
    expect(out).toContain('| Command | What it does |');
    const blocks = markdown(out, { rich: true });
    expect(blocks.filter((b) => b.t === 'table')).toHaveLength(2);
    const t = blocks.find((b) => b.t === 'table');
    expect(t).toMatchObject({ t: 'table', head: [[{ v: 'Command' }], expect.anything()] });
    expect(t && t.t === 'table' ? t.rows.length : 0).toBe(2);
    const imgs = blocks.filter((b) => b.t === 'img');
    expect(imgs.map((b) => (b.t === 'img' ? b.src : ''))).toEqual([
      'https://cdn.example.com/shot.png',
      'https://cdn.example.com/b.png',
    ]);
  });
  it('stays plain without rich', () => {
    const out = cleanDescription(src);
    expect(out).not.toContain('![');
    expect(markdown(out).some((b) => b.t === 'table' || b.t === 'img')).toBe(false);
  });
  it('never keeps a non-https image', () => {
    expect(markdown('![x](http://a.b/c.png)\n\n![y](data:image/png;base64,AA)', { rich: true })).toEqual([]);
  });
});
