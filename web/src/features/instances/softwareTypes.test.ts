// Every MCJars software type installs on the H0rizon egg (plan §1.8): the build's real installation steps (shapes
// from MCJars on 2026-11-18) run inside the instance folder with core file routes, start.sh is written, the Java
// image follows the version, and there is never a reinstall (rule 7: no settings/install handler, so one would fail).
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server as msw } from '@/test/msw';
import { installFromMcjars } from './api';

const J = (n: number) => `ghcr.io/ptero-eggs/yolks:java_${n}`;
const jar = (url: string) => [[{ type: 'download', url, file: 'server.jar', size: 1 }]];
const zipped = (url: string, extra: unknown[] = []) => [
  [{ type: 'download', url, file: 'mcvapi.server.jar.zip', size: 1 }, ...extra],
  [{ type: 'unzip', file: 'mcvapi.server.jar.zip', location: '.' }],
  [{ type: 'remove', location: 'mcvapi.server.jar.zip' }],
];

interface Case {
  type: string;
  version: string;
  java: number | null;
  installation: unknown[];
  /** the Java image it ends on */
  image: number;
}
const CASES: Case[] = [
  {
    type: 'PAPER',
    version: '1.21.4',
    java: 21,
    installation: jar('https://fill-data.papermc.io/paper.jar'),
    image: 21,
  },
  {
    type: 'PURPUR',
    version: '1.21.4',
    java: null,
    installation: jar('https://api.purpurmc.org/purpur.jar'),
    image: 21,
  },
  {
    type: 'FOLIA',
    version: '1.21.4',
    java: 21,
    installation: jar('https://fill-data.papermc.io/folia.jar'),
    image: 21,
  },
  {
    type: 'SPIGOT',
    version: '1.21.4',
    java: null,
    installation: jar('https://files.mcjars.app/spigot/1.21.4/4458/server.jar'),
    image: 21,
  },
  {
    type: 'VANILLA',
    version: '1.20.1',
    java: 17,
    installation: jar('https://piston-data.mojang.com/server.jar'),
    image: 17,
  },
  {
    type: 'FABRIC',
    version: '1.20.1',
    java: null,
    installation: jar('https://versions.mcjars.app/download/fabric/1.20.1/0.20.1/1.1.2.jar'),
    image: 17,
  },
  {
    type: 'QUILT',
    version: '1.20.1',
    java: null,
    installation: [
      [
        {
          type: 'download',
          url: 'https://piston-data.mojang.com/server.jar',
          file: 'minecraft.jar',
          size: 1,
        },
        {
          type: 'download',
          url: 'https://files.mcjars.app/quilt/1.20.1/server.jar.zip',
          file: 'mcvapi.server.jar.zip',
          size: 1,
        },
      ],
      [{ type: 'unzip', file: 'mcvapi.server.jar.zip', location: '.' }],
      [{ type: 'remove', location: 'mcvapi.server.jar.zip' }],
    ],
    image: 17,
  },
  {
    type: 'FORGE',
    version: '1.20.1',
    java: null,
    installation: zipped('https://files.mcjars.app/forge/1.20.1/47.4.29/1/server.jar.zip', [
      { type: 'remove', location: 'libraries' },
    ]),
    image: 17,
  },
  {
    type: 'NEOFORGE',
    version: '1.21.1',
    java: null,
    installation: zipped('https://files.mcjars.app/neoforge/1.21.1/21.1.267/1/server.jar.zip', [
      { type: 'remove', location: 'libraries' },
    ]),
    image: 21,
  },
  {
    type: 'VELOCITY',
    version: '4.3.2-SNAPSHOT',
    java: 25,
    installation: jar('https://fill-data.papermc.io/velocity.jar'),
    image: 25,
  },
  {
    type: 'BUNGEECORD',
    version: '1.21',
    java: 21,
    installation: jar('https://ci.md-5.net/BungeeCord.jar'),
    image: 21,
  },
  {
    type: 'WATERFALL',
    version: '1.21',
    java: 21,
    installation: jar('https://fill-data.papermc.io/waterfall.jar'),
    image: 21,
  },
];

function fake(c: Case) {
  const calls: { k: string; body: unknown }[] = [];
  const written = new Map<string, string>();
  const rec =
    (k: string) =>
    async ({ request }: { request: Request }) => {
      const t = await request.text();
      let body: unknown = t;
      try {
        body = JSON.parse(t);
      } catch {
        // files/write sends plain text
      }
      if (k === 'write') written.set(new URL(request.url).searchParams.get('file') ?? '', t);
      calls.push({ k: k === 'write' ? `write ${new URL(request.url).searchParams.get('file')}` : k, body });
      return HttpResponse.json({});
    };
  msw.use(
    http.get('https://mcjars.app/api/v1/build/:id', () =>
      HttpResponse.json({
        success: true,
        build: {
          id: 42,
          name: '1',
          buildNumber: 1,
          type: c.type,
          versionId: c.version,
          java: c.java,
          installation: c.installation,
        },
      }),
    ),
    http.get('*/api/client/servers/:id/resources', () =>
      HttpResponse.json({ resources: { state: 'offline' } }),
    ),
    http.get('*/api/client/servers/:id/files/contents', () =>
      HttpResponse.text(JSON.stringify({ name: 'Main', software: 'paper', version: '1.21.4' })),
    ),
    http.post('*/api/client/servers/:id/files/write', rec('write')),
    http.post('*/api/client/servers/:id/files/pull', rec('pull')),
    http.post('*/api/client/servers/:id/files/create-directory', rec('mkdir')),
    http.post('*/api/client/servers/:id/files/decompress', rec('decompress')),
    http.post('*/api/client/servers/:id/files/delete', rec('delete')),
    http.put('*/api/client/servers/:id/startup/docker-image', rec('image')),
  );
  return { calls, written };
}

describe('every software type installs on the H0rizon egg', () => {
  it.each(CASES)('$type $version', async (c) => {
    const { calls, written } = fake(c);
    await installFromMcjars('srv', {
      slug: 'main',
      type: c.type,
      software: c.type.toLowerCase(),
      version: c.version,
      build: 42,
      java: null,
      active: true,
      currentImage: J(21),
      images: [J(8), J(11), J(17), J(21), J(25)],
      canImage: true,
      start: false,
      onStep: () => {},
      waits: { stop: 1000, sync: 0, poll: 1 },
    });
    const steps = (c.installation as { type: string; file?: string; location?: string }[][]).flat();
    // each download lands in the instance folder under its MCJars name
    const pulls = calls.filter((x) => x.k === 'pull').map((x) => x.body as { root: string; name: string });
    expect(pulls).toEqual(
      steps
        .filter((s) => s.type === 'download')
        .map((s) => expect.objectContaining({ root: '/instances/main', name: s.file })),
    );
    // archives unpack there; removals stay inside it (what this run fetched goes for good, the rest to the trash)
    expect(calls.filter((x) => x.k === 'decompress').map((x) => x.body)).toEqual(
      steps
        .filter((s) => s.type === 'unzip')
        .map(() => expect.objectContaining({ root: '/instances/main', file: 'mcvapi.server.jar.zip' })),
    );
    for (const d of calls.filter((x) => x.k === 'delete').map((x) => x.body as Record<string, unknown>)) {
      expect(d.root).toBe('/instances/main');
      expect(d.permanent).toBe((d.files as string[])[0] === 'mcvapi.server.jar.zip');
    }
    // the launcher's start.sh runs server.jar with the right Java, and the description records the install
    const start = written.get('/instances/main/.h0/start.sh') ?? '';
    expect(start).toContain('-jar server.jar');
    expect(start).toContain(`needs Java ${c.image}`);
    expect(JSON.parse(written.get('/instances/main/.h0/instance.json') ?? '{}')).toMatchObject({
      software: c.type.toLowerCase(),
      version: c.version,
      java: c.image,
    });
    // the image follows the version's Java (only when it differs from the current one)
    const img = calls.filter((x) => x.k === 'image').map((x) => x.body);
    expect(img).toEqual(c.image === 21 ? [] : [{ image: J(c.image) }]);
    // nothing outside the instance folder is written, and no reinstall happened
    for (const f of written.keys()) expect(f.startsWith('/instances/main/')).toBe(true);
  });
});
