// Settings › Server: General, Software, Startup, Configuration, and Resources › Java & image.
// Routes [Verified: openapi 1.2.9]: settings/rename (settings.rename), settings/timezone (settings.timezone),
// startup/variables GET/PUT (startup.read / startup.update), startup/command (startup.command),
// startup/docker-image (startup.docker-image, honouring the panel's allow_overwriting_custom_docker_image).
// Config files are edited in place (@h0/core/minecraft/properties, @h0/core/serverConfig yamlSet).
import { parseAnsi } from '@h0/core/ansi';
import { api, unwrap } from '@h0/core/api/client';
import type { ApiServer } from '@h0/core/api/types';
import { newerBuild } from '@h0/core/extras';
import { bytes } from '@h0/core/format';
import { SOFTWARE } from '@h0/core/instances';
import type { McType } from '@h0/core/mcjars';
import { at, isMultiInstance } from '@h0/core/minecraft/gameRoot';
import { MC_COLORS, motdFromInput, motdToInput, parseMotd } from '@h0/core/minecraft/motd';
import { parseProperties, serializeProperties, toRecord } from '@h0/core/minecraft/properties';
import { detectSoftware, EVIDENCE_LABEL } from '@h0/core/minecraft/software';
import { can, canAdmin } from '@h0/core/permissions';
import {
  extraArgs,
  flagPreset,
  javaVersions,
  resolveStartup,
  withFlags,
  yamlGet,
  yamlSet,
} from '@h0/core/serverConfig';
import { uploadFile } from '@h0/core/upload';
import {
  Alert,
  Button,
  ConfirmDialog,
  Icon,
  Input,
  Select,
  Skeleton,
  Switch,
  ToggleGroup,
  toast,
} from '@h0/ds';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useMemo, useRef, useState } from 'react';
import { useMinecraftStatus } from '@/api/h0rizon';
import { usePublicSettings } from '@/api/queries';
import { fileListQuery, files, uploadTransport } from '@/features/files/queries';
import { backupInstance, installFromMcjars, useInstances } from '@/features/instances/api';
import { swName, useMcBuilds, useMcTypes, useMcVersions } from '@/features/instances/mcjarsQueries';
import { readText, writeText } from '@/features/server/queries';
import { useServerStore } from '@/features/server/ServerLayout';
import { useConsole } from '@/features/server/socket';
import { Row, Section, Unit, usePending, useRefreshServer } from './kit';
import { SoftwarePicker, type SwChoice, type SwNow } from './SoftwarePicker';

const P = (id: string) => ({ path: { server: id } });

export interface Variable {
  env_variable: string;
  name: string;
  description?: string | null;
  value: string;
  default_value?: string | null;
  is_editable: boolean;
  is_secret: boolean;
}

export function useVariables(s: ApiServer) {
  return useQuery({
    queryKey: ['server', s.uuid_short, 'startup', 'variables'],
    queryFn: () =>
      unwrap(api.GET('/api/client/servers/{server}/startup/variables', { params: P(s.uuid_short) })).then(
        (d) => (d as unknown as { variables: Variable[] }).variables,
      ),
    enabled: can(s, 'startup.read'),
    staleTime: 30_000,
    retry: false,
  });
}

/** server.properties of the game root, parsed (null when missing). */
export function useProps(s: ApiServer, root: string | null) {
  return useQuery({
    queryKey: ['server', s.uuid_short, 'files', 'mc', root, '/server.properties'],
    queryFn: async () => {
      const t = await readText(s.uuid_short, at(root ?? '/', 'server.properties'));
      return t === null ? null : parseProperties(t);
    },
    enabled: root !== null && can(s, 'files.read-content'),
    retry: false,
  });
}

/** Writes changed keys into server.properties (re-read first, untouched lines stay byte for byte). */
export async function saveProps(id: string, root: string, values: Record<string, string>) {
  const path = at(root, 'server.properties');
  const doc = parseProperties((await readText(id, path)) ?? '');
  await writeText(id, path, serializeProperties(doc, values));
}

/* ---------------- General ---------------- */

/** Minecraft colours on theme tokens (like the preview's .g / .y), so the preview reads in every theme. */
const TONE: Record<string, string> = {
  [MC_COLORS['2'] as string]: 'var(--ok)',
  [MC_COLORS.a as string]: 'var(--ok)',
  [MC_COLORS['6'] as string]: 'var(--warn)',
  [MC_COLORS.e as string]: 'var(--warn)',
  [MC_COLORS['4'] as string]: 'var(--bad)',
  [MC_COLORS.c as string]: 'var(--bad)',
  [MC_COLORS['1'] as string]: 'var(--accent-text)',
  [MC_COLORS['3'] as string]: 'var(--accent-text)',
  [MC_COLORS['9'] as string]: 'var(--accent-text)',
  [MC_COLORS.b as string]: 'var(--accent-text)',
  [MC_COLORS.f as string]: 'var(--text)',
  [MC_COLORS['0'] as string]: 'var(--text)',
  [MC_COLORS['5'] as string]: 'var(--text)',
  [MC_COLORS.d as string]: 'var(--text)',
};
const motdTone = (c: string | undefined) => (c ? TONE[c] : undefined);

export function General({ s, root }: { s: ApiServer; root: string | null }) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const refresh = useRefreshServer(s);
  const props = useProps(s, root);
  const rec = props.data ? toRecord(props.data) : null;
  const [name, setName] = useState<string | null>(null);
  const [motd, setMotd] = useState<string | null>(null);
  const [tz, setTz] = useState<string | null>(null);
  const curMotd = rec?.motd ?? '';
  const nameV = name ?? s.name;
  const motdV = motd ?? motdToInput(curMotd);
  const tzV = tz ?? s.timezone ?? '';
  const labels = [
    name !== null && name !== s.name ? 'Name' : null,
    motd !== null && motdFromInput(motd) !== curMotd ? 'Message of the day' : null,
    tz !== null && tz !== (s.timezone ?? '') ? 'Time zone' : null,
  ].filter(Boolean) as string[];
  usePending('general', {
    labels,
    save: async () => {
      if (labels.includes('Name'))
        await unwrap(
          api.POST('/api/client/servers/{server}/settings/rename', {
            params: P(id),
            body: { name: nameV.trim(), description: s.description ?? null } as never,
          }),
        );
      if (labels.includes('Time zone'))
        await unwrap(
          api.PUT('/api/client/servers/{server}/settings/timezone', {
            params: P(id),
            body: { timezone: tzV || null } as never,
          }),
        );
      if (labels.includes('Message of the day') && root !== null) {
        await saveProps(id, root, { motd: motdFromInput(motdV) });
        await qc.invalidateQueries({ queryKey: ['server', id, 'files', 'mc'] });
      }
      setName(null);
      setMotd(null);
      setTz(null);
      await refresh();
    },
    discard: () => {
      setName(null);
      setMotd(null);
      setTz(null);
    },
    restart: labels.includes('Message of the day'),
  });
  const mc = useMinecraftStatus(id, true);
  const zones = useMemo(() => {
    const list =
      (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ??
      [];
    const off = (z: string) => {
      try {
        const p = new Intl.DateTimeFormat('en-GB', {
          timeZone: z,
          timeZoneName: 'shortOffset',
        }).formatToParts(new Date());
        return p.find((x) => x.type === 'timeZoneName')?.value.replace('GMT', 'UTC') ?? '';
      } catch {
        return '';
      }
    };
    return [
      { value: '', label: 'The node’s time zone' },
      ...list.map((z) => ({ value: z, label: `${z.replace(/_/g, ' ')} · ${off(z)}` })),
    ];
  }, []);
  return (
    <Section
      id="general"
      title="General"
      sub="How the server shows up in the panel and the multiplayer list."
    >
      <Row label="Name" hint="Shown in the panel only.">
        <Input
          value={nameV}
          aria-label="Name"
          disabled={!can(s, 'settings.rename')}
          onChange={(e) => setName(e.target.value)}
        />
      </Row>
      <IconRow s={s} root={root} />
      {rec ? (
        <Row
          label="Message of the day"
          hint="Two lines. § colour codes work."
          wide={
            <div className="sst-motd" style={{ gridColumn: '1/-1' }}>
              {parseMotd(motdFromInput(motdV)).map((line, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: two fixed lines
                <div key={i}>
                  {line.map((sp, j) => (
                    <span
                      // biome-ignore lint/suspicious/noArrayIndexKey: spans of one line
                      key={j}
                      style={{
                        color: motdTone(sp.color),
                        fontWeight: sp.bold ? 700 : undefined,
                        fontStyle: sp.italic ? 'italic' : undefined,
                        textDecoration:
                          [sp.underline && 'underline', sp.strike && 'line-through']
                            .filter(Boolean)
                            .join(' ') || undefined,
                      }}
                    >
                      {sp.text}
                    </span>
                  ))}
                </div>
              ))}
              <div>
                {mc.data?.reachable
                  ? `${mc.data.players_online ?? 0} / ${mc.data.players_max ?? 0} players`
                  : `${rec['max-players'] ?? '20'} slots`}
                {mc.data?.version ? ` · ${mc.data.version}` : ''}
              </div>
            </div>
          }
        >
          <Input
            mono
            value={motdV}
            aria-label="Message of the day"
            disabled={!can(s, 'files.create')}
            onChange={(e) => setMotd(e.target.value)}
          />
        </Row>
      ) : null}
      <Row label="Time zone" hint="Used by Schedules and in the console timestamps.">
        <Select
          label="Time zone"
          value={tzV}
          onChange={setTz}
          options={zones}
          disabled={!can(s, 'settings.timezone')}
          width="100%"
        />
      </Row>
    </Section>
  );
}

function IconRow({ s, root }: { s: ApiServer; root: string | null }) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const list = useQuery({
    ...fileListQuery(id, root ?? '/'),
    enabled: root !== null && can(s, 'files.read'),
  });
  const has = list.data?.entries.some((e) => e.name === 'server-icon.png');
  const stamp = list.data?.entries.find((e) => e.name === 'server-icon.png')?.modified;
  const url = useQuery({
    queryKey: ['server', id, 'files', 'icon-url', stamp],
    queryFn: () => files.downloadUrl(id, root ?? '/', ['server-icon.png'], false),
    enabled: !!has && can(s, 'files.read-content'),
    staleTime: 60_000,
    retry: false,
  });
  const pick = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const replace = async (f: File) => {
    setBusy(true);
    try {
      const img = await createImageBitmap(f);
      if (img.width !== 64 || img.height !== 64)
        throw new Error(`The picture is ${img.width} × ${img.height}; Minecraft needs exactly 64 × 64.`);
      await uploadFile(uploadTransport(id), { file: f, directory: root ?? '/', path: 'server-icon.png' });
      toast({ title: 'Icon replaced', description: 'Players see it after the next restart.', tone: 'ok' });
      await qc.invalidateQueries({ queryKey: ['server', id, 'files'] });
    } catch (e) {
      toast({ title: 'Couldn’t use that picture', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Row label="Icon" hint="64 × 64 PNG, shown in the multiplayer list.">
      <div className="sst-icon">
        <span className="pic" aria-hidden="true">
          {url.data ? (
            <img
              src={url.data}
              alt=""
              width={40}
              height={40}
              style={{ imageRendering: 'pixelated', borderRadius: 8 }}
            />
          ) : null}
        </span>
        {can(s, 'files.create') ? (
          <>
            <Button
              variant="outline"
              size="sm"
              icon="upload"
              busy={busy}
              onClick={() => pick.current?.click()}
            >
              {has ? 'Replace' : 'Upload'}
            </Button>
            <input
              ref={pick}
              type="file"
              accept="image/png"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void replace(f);
              }}
            />
          </>
        ) : null}
        {has && can(s, 'files.delete') ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await files.remove(id, root ?? '/', ['server-icon.png']);
              toast({ title: 'Icon removed', tone: 'ok' });
              await qc.invalidateQueries({ queryKey: ['server', id, 'files'] });
            }}
          >
            Remove
          </Button>
        ) : null}
      </div>
    </Row>
  );
}

/* ---------------- Software ---------------- */

const JAR_VARS = ['SERVER_JARFILE', 'JARFILE', 'SERVER_JAR'];
const VERSION_VARS = ['MINECRAFT_VERSION', 'MC_VERSION', 'VERSION'];
const BUILD_VARS = ['BUILD_NUMBER', 'BUILD'];

/** What the Software section reads to know the installed software (also used by the settings index dot). */
export function useSoftwareNow(s: ApiServer, vars: Variable[] | undefined) {
  const id = s.uuid_short;
  const store = useServerStore();
  const lines = useConsole(store, (x) => x.lines);
  const power = useConsole(store, (x) => x.power);
  const mc = useMinecraftStatus(id, true);
  const multi = isMultiInstance(s);
  const insts = useInstances(id, multi && can(s, 'files.read'), false);
  const active = insts.data?.items.find((x) => x.slug === insts.data?.active) ?? null;
  const v = (names: string[]) => vars?.find((x) => names.includes(x.env_variable));
  const jarVar = v(JAR_VARS);
  const verVar = v(VERSION_VARS);
  const buildVar = v(BUILD_VARS);
  const det = useMemo(
    () =>
      detectSoftware({
        consoleLines: lines
          .filter((l) => !l.kind)
          .map((l) =>
            parseAnsi(l.text)
              .map((x) => x.text)
              .join(''),
          ),
        pingVersion: mc.data?.version ?? null,
        jar: jarVar?.value ?? null,
        eggName: s.egg?.name ?? null,
      }),
    [lines, mc.data, jarVar?.value, s.egg?.name],
  );
  const types = useMcTypes();
  const detId = SOFTWARE.find((x) => x.label.toLowerCase() === (det.name ?? '').toLowerCase())?.id ?? null;
  const now: SwNow = multi
    ? {
        software: active?.meta?.software ?? detId ?? '',
        version: active?.meta?.version ?? det.mc ?? '',
        build: active?.meta?.build ?? null,
      }
    : {
        software: detId ?? (det.name ?? '').toLowerCase(),
        version: verVar?.value && verVar.value !== 'latest' ? verVar.value : (det.mc ?? ''),
        build: det.build ? `#${det.build}` : null,
      };
  return { store, lines, power, mc, multi, insts, active, jarVar, verVar, buildVar, det, types, detId, now };
}

/** "Build 233 is out": the newest stable MCJars build of the installed software and version. */
export function useSoftwareUpdate(s: ApiServer, vars: Variable[] | undefined) {
  const sw = useSoftwareNow(s, vars);
  const { types, now } = sw;
  const curType = types.data?.find((t) => t.slug === now.software) ?? null;
  const builds = useMcBuilds(curType && now.build ? curType.id : null, now.version || null);
  const versions = useMcVersions(curType && now.build ? curType.id : null);
  const newer = builds.data ? newerBuild(builds.data, now.build) : null;
  const newerVersion = versions.data?.find((x) => x.id === now.version) ?? null;
  return { ...sw, curType, builds, versions, newer, newerVersion };
}

export function Software({ s, vars }: { s: ApiServer; vars: Variable[] | undefined }) {
  const id = s.uuid_short;
  const refresh = useRefreshServer(s);
  const qc = useQueryClient();
  const {
    power,
    multi,
    insts,
    active,
    jarVar,
    verVar,
    buildVar,
    det,
    types,
    detId,
    now,
    curType,
    newer,
    newerVersion,
  } = useSoftwareUpdate(s, vars);
  const canInstall = can(s, 'settings.install');
  // what this server can switch to: any MCJars software on the H0rizon egg (installed into the instance folder),
  // or the stock egg's own software (its installer takes the version and build variables)
  const canSwitch = multi
    ? canInstall && !!active && can(s, 'files.create') && can(s, 'files.archive')
    : canInstall && !!detId && !!verVar?.is_editable && can(s, 'startup.update');
  const allowed = (t: McType) => canSwitch && (multi || t.slug === now.software);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<SwChoice | null>(null);
  const run = async (c: SwChoice) => {
    setBusy(true);
    const start = power === 'running' || power === 'starting';
    const step = (t: string) => toast({ title: t, tone: 'working' });
    try {
      if (multi && active) {
        if (c.version.snapshot && insts.data) {
          step('Backing up first…');
          await backupInstance(
            id,
            active.slug,
            insts.data.items.map((x) => x.slug),
            active.meta?.name ?? active.slug,
          );
        }
        await installFromMcjars(id, {
          slug: active.slug,
          type: c.type.id,
          software: c.type.slug,
          version: c.version.id,
          build: c.build.id,
          java: c.version.java,
          active: true,
          currentImage: s.image,
          images: Object.values(s.egg?.docker_images ?? {}),
          canImage: can(s, 'startup.docker-image'),
          start,
          onStep: step,
        });
      } else {
        step('Saving the new version…');
        await putVars(id, {
          ...(verVar ? { [verVar.env_variable]: c.version.id } : {}),
          ...(buildVar?.is_editable
            ? { [buildVar.env_variable]: c.newest ? 'latest' : String(c.build.number ?? 'latest') }
            : {}),
        });
        step('Installing…');
        await unwrap(
          api.POST('/api/client/servers/{server}/settings/install', {
            params: P(id),
            body: { truncate_directory: false, start_on_completion: start },
          }),
        );
      }
      toast({
        title: multi
          ? `${c.type.name} ${c.version.id} is installed`
          : `Installing ${c.type.name} ${c.version.id}`,
        description: start ? 'It starts again when it’s done.' : 'Start it when you’re ready.',
        tone: 'ok',
      });
    } catch (e) {
      toast({ title: 'Couldn’t change the software', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
      await refresh();
      await qc.invalidateQueries({ queryKey: ['server', id, 'instances'] });
    }
  };
  const curKind = types.data?.find((t) => t.slug === now.software)?.kind ?? null;
  // "Build 233 is out": the newest stable MCJars build of the installed software and version (browser-side, so it
  // works without the extension; the extension v1.0 also sends a notification)
  const update = () =>
    curType && newer && newerVersion
      ? apply({ type: curType, version: newerVersion, build: newer, newest: true })
      : undefined;
  // another kind of software (say Plugins → Modded) asks first: content won't carry over (DS SoftwarePicker)
  const apply = (c: SwChoice) => (curKind && curKind !== c.type.kind ? setConfirm(c) : void run(c));
  const [edit, setEdit] = useState<Record<string, string>>({});
  const val = (x: Variable | undefined) => (x ? (edit[x.env_variable] ?? x.value) : '');
  const changed = Object.entries(edit).filter(
    ([k, nv]) => vars?.find((x) => x.env_variable === k)?.value !== nv,
  );
  usePending('software', {
    labels: changed.map(() => 'Keep builds up to date'),
    save: async () => {
      await putVars(id, Object.fromEntries(changed));
      setEdit({});
    },
    discard: () => setEdit({}),
    restart: false,
  });
  const editable = (x: Variable | undefined) => !!x && x.is_editable && can(s, 'startup.update');
  const name = now.software ? swName(types.data, now.software) : (det.name ?? '');
  const label = now.software
    ? `${name} ${now.version}${now.build ? ` · ${now.build}` : ''}`.trim()
    : (det.name ?? 'Unknown');
  return (
    <Section
      id="software"
      title="Software"
      sub="What runs your server, and which Minecraft version players join."
    >
      <div className="sst-sw">
        <span className="tile">{(name || '?').charAt(0)}</span>
        <div className="grow">
          <b>
            {name || 'Unknown software'}
            {now.version ? ` ${now.version}` : det.mc ? ` ${det.mc}` : ''}
            {now.build ? ` · build ${now.build.replace(/^#/, '')}` : ''}
          </b>
          <small>
            {multi && active ? `Instance ${active.meta?.name ?? active.slug} · ` : ''}
            {det.from ? `Detected ${EVIDENCE_LABEL[det.from]}` : 'Start the server once to check it'}
          </small>
        </div>
        {newer ? (
          <>
            <span className="chip">
              <span className="dot starting" />
              Build {newer.number} is out
            </span>
            {canSwitch && newerVersion ? (
              <Button variant="accent" size="sm" icon="up" busy={busy} disabled={busy} onClick={update}>
                Update
              </Button>
            ) : null}
          </>
        ) : null}
      </div>
      <Row
        label="Change software or version"
        hint={
          canSwitch
            ? multi
              ? 'Pick any software and version. Your worlds and files stay.'
              : 'Pick another version or build. Your files stay.'
            : !canInstall
              ? 'Only people who may reinstall the server can change this.'
              : 'This server’s software is set by your admin.'
        }
      >
        <SoftwarePicker
          now={now}
          worlds={now.version || null}
          allowed={allowed}
          allowSnapshots={multi}
          disabled={!canSwitch || busy}
          busy={busy}
          triggerLabel={multi ? label : jarVar?.value || label}
          doneHint={multi ? 'The server stops while it installs.' : 'The server reinstalls (files stay).'}
          onApply={apply}
        />
      </Row>
      {multi ? null : (
        <div style={{ padding: '4px 16px 16px' }}>
          <UnlockSoftware s={s} />
        </div>
      )}
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        icon="box"
        title={confirm ? `Switch to ${confirm.type.name}?` : ''}
        description={
          confirm
            ? `${confirm.type.name} runs ${confirm.type.kind === 'modded' ? 'mods' : confirm.type.kind === 'vanilla' ? 'no add-ons' : 'plugins'}, so what you added for ${name} won’t load. Your worlds stay. Want to keep both? Make a new instance under Instances instead.`
            : ''
        }
        confirmLabel={confirm ? `Switch to ${confirm.type.name}` : 'Switch'}
        onConfirm={() => {
          const c = confirm;
          setConfirm(null);
          if (c) void run(c);
        }}
      />
      {!multi && buildVar ? (
        <Row
          label="Keep builds up to date"
          hint="Take new builds of the same version when the server reinstalls."
        >
          <Switch
            label="Keep builds up to date"
            checked={val(buildVar) === 'latest'}
            disabled={!editable(buildVar)}
            onChange={(on) =>
              setEdit((x) => ({
                ...x,
                [buildVar.env_variable]: on
                  ? 'latest'
                  : buildVar.value === 'latest'
                    ? (det.build ?? 'latest')
                    : buildVar.value,
              }))
            }
          />
        </Row>
      ) : null}
    </Section>
  );
}

/**
 * Until a server is moved to H0rizon (plan §1.5), only its own software's versions are offered: admins get the way to
 * unlock every software, everyone else a plain sentence. Never the word "egg" (§1.6).
 */
function UnlockSoftware({ s }: { s: ApiServer }) {
  return canAdmin('servers.update') ? (
    <Alert
      tone="info"
      icon="layers"
      title="Move to H0rizon to use any software"
      action={
        <Link className="pbtn ol btn-sm" to="/manage/servers/$id" params={{ id: s.uuid }}>
          Open in Admin
        </Link>
      }
    >
      Then Paper, Fabric, Forge, Velocity and the rest install here. Worlds and settings come along.
    </Alert>
  ) : (
    <p className="hint" style={{ margin: 0 }}>
      Ask an admin to unlock other software.
    </p>
  );
}

async function putVars(id: string, values: Record<string, string>) {
  const list = Object.entries(values).map(([env_variable, value]) => ({ env_variable, value }));
  if (!list.length) return;
  await unwrap(
    api.PUT('/api/client/servers/{server}/startup/variables', {
      params: P(id),
      body: { variables: list } as never,
    }),
  );
}

/* ---------------- Startup ---------------- */

export function Startup({ s, vars }: { s: ApiServer; vars: Variable[] | undefined }) {
  const id = s.uuid_short;
  const refresh = useRefreshServer(s);
  const qc = useQueryClient();
  const [cmd, setCmd] = useState<string | null>(null);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState(false);
  const cmdV = cmd ?? s.startup;
  const values = Object.fromEntries(
    (vars ?? []).map((x) => [x.env_variable, edit[x.env_variable] ?? x.value]),
  );
  values.SERVER_MEMORY = String(s.limits.memory);
  const defaultCmd = Object.values(s.egg?.startup_commands ?? {})[0];
  const changedVars = Object.entries(edit).filter(
    ([k, nv]) => vars?.find((x) => x.env_variable === k)?.value !== nv,
  );
  usePending('startup', {
    labels: [
      cmd !== null && cmd !== s.startup ? 'Startup command' : null,
      ...changedVars.map(([k]) => k),
    ].filter(Boolean) as string[],
    save: async () => {
      if (cmd !== null && cmd !== s.startup)
        await unwrap(
          api.PUT('/api/client/servers/{server}/startup/command', {
            params: P(id),
            body: { command: cmd } as never,
          }),
        );
      await putVars(id, Object.fromEntries(changedVars));
      setCmd(null);
      setEdit({});
      await refresh();
      await qc.invalidateQueries({ queryKey: ['server', id, 'startup'] });
    },
    discard: () => {
      setCmd(null);
      setEdit({});
    },
    restart: true,
  });
  const highlighted = cmdV.split(/(\{\{?[A-Z0-9_]+\}?\}|-XX:\S+(?:\s+-XX:\S+)*)/).map((part, i) =>
    /^\{/.test(part) ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: parts of one string
      <span key={i} className="v">
        {part}
      </span>
    ) : /^-XX:/.test(part) ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: parts of one string
      <span key={i} className="m">
        {part.length > 80 ? `${part.slice(0, 80)} …` : part}
      </span>
    ) : (
      part
    ),
  );
  const canCmd = can(s, 'startup.command');
  return (
    <Section
      id="startup"
      title="Startup command"
      sub="The command that starts the server, with variables filled in from below."
      action={
        canCmd && defaultCmd && cmdV !== defaultCmd ? (
          <Button variant="ghost" size="sm" onClick={() => setCmd(defaultCmd)}>
            Reset to default
          </Button>
        ) : undefined
      }
    >
      <div style={{ height: 12 }} />
      {editing && canCmd ? (
        <textarea
          className="sst-cmd h0-cmd-edit"
          aria-label="Startup command"
          value={cmdV}
          autoFocus
          onChange={(e) => setCmd(e.target.value.replace(/\n/g, ' '))}
          onBlur={() => setEditing(false)}
        />
      ) : (
        <button
          type="button"
          className="sst-cmd h0-cmd-view"
          aria-label={canCmd ? `Startup command: ${cmdV}. Edit` : `Startup command: ${cmdV}`}
          onClick={() => canCmd && setEditing(true)}
          disabled={!canCmd}
        >
          {highlighted}
        </button>
      )}
      <div className="sst-res">Runs: {resolveStartup(cmdV, values)}</div>
      {vars?.length ? (
        <div className="sst-vars">
          <div className="h">
            <span>Variable</span>
            <span>Value</span>
            <span>What it does</span>
          </div>
          {vars.map((x) => (
            <div key={x.env_variable}>
              <code className="mono">{x.env_variable}</code>
              <input
                className="inp mono"
                aria-label={x.env_variable}
                type={x.is_secret ? 'password' : 'text'}
                value={edit[x.env_variable] ?? x.value}
                disabled={!x.is_editable || !can(s, 'startup.update')}
                onChange={(e) => setEdit((v) => ({ ...v, [x.env_variable]: e.target.value }))}
              />
              <small>
                {x.is_editable ? x.description || x.name : `${x.description || x.name} Read only.`}
              </small>
            </div>
          ))}
          {vars.some((x) => x.env_variable === 'SERVER_MEMORY') ? null : (
            <div>
              <code className="mono">SERVER_MEMORY</code>
              <input
                className="inp mono"
                aria-label="SERVER_MEMORY"
                value={String(s.limits.memory)}
                disabled
              />
              <small>From your plan. Read only.</small>
            </div>
          )}
        </div>
      ) : null}
    </Section>
  );
}

/* ---------------- Configuration ---------------- */

type Ctl =
  | { kind: 'seg'; key: string; label: string; options: string[]; labels?: string[] }
  | { kind: 'num'; key: string; label: string; hint?: string; unit: string }
  | { kind: 'bool'; key: string; label: string; hint?: string };

const CONFIG: Record<string, Ctl[]> = {
  'server.properties': [
    {
      kind: 'seg',
      key: 'difficulty',
      label: 'Difficulty',
      options: ['peaceful', 'easy', 'normal', 'hard'],
      labels: ['Peaceful', 'Easy', 'Normal', 'Hard'],
    },
    {
      kind: 'num',
      key: 'max-players',
      label: 'Max players',
      hint: 'Slots in the multiplayer list.',
      unit: 'players',
    },
    {
      kind: 'num',
      key: 'view-distance',
      label: 'View distance',
      hint: 'Chunks sent to each player. Lower is lighter.',
      unit: 'chunks',
    },
    {
      kind: 'num',
      key: 'simulation-distance',
      label: 'Simulation distance',
      hint: 'Chunks around players that keep ticking.',
      unit: 'chunks',
    },
    { kind: 'bool', key: 'pvp', label: 'PvP' },
    {
      kind: 'bool',
      key: 'online-mode',
      label: 'Online mode',
      hint: 'Checks accounts with Mojang. Turn off only behind a proxy.',
    },
    {
      kind: 'bool',
      key: 'white-list',
      label: 'Whitelist',
      hint: 'Only listed players can join. Manage them in Players.',
    },
    {
      kind: 'bool',
      key: 'allow-flight',
      label: 'Allow flight',
      hint: 'Stops kicks for flying (needed by some plugins and mods).',
    },
    { kind: 'bool', key: 'spawn-monsters', label: 'Monsters spawn' },
  ],
  'bukkit.yml': [
    { kind: 'bool', key: 'settings.allow-end', label: 'Allow The End' },
    {
      kind: 'num',
      key: 'spawn-limits.monsters',
      label: 'Monster limit',
      hint: 'Per player, around them.',
      unit: 'mobs',
    },
    { kind: 'num', key: 'spawn-limits.animals', label: 'Animal limit', unit: 'mobs' },
    {
      kind: 'num',
      key: 'ticks-per.autosave',
      label: 'Autosave every',
      hint: '20 ticks are one second; 0 turns it off.',
      unit: 'ticks',
    },
  ],
  'spigot.yml': [
    {
      kind: 'bool',
      key: 'settings.bungeecord',
      label: 'BungeeCord mode',
      hint: 'Only behind a BungeeCord proxy.',
    },
    { kind: 'num', key: 'world-settings.default.mob-spawn-range', label: 'Mob spawn range', unit: 'chunks' },
    {
      kind: 'num',
      key: 'world-settings.default.entity-activation-range.monsters',
      label: 'Monster activation range',
      unit: 'blocks',
    },
    { kind: 'num', key: 'world-settings.default.item-despawn-rate', label: 'Item despawn', unit: 'ticks' },
  ],
  'paper-global.yml': [
    {
      kind: 'bool',
      key: 'proxies.velocity.enabled',
      label: 'Velocity forwarding',
      hint: 'Only behind a Velocity proxy.',
    },
    {
      kind: 'num',
      key: 'chunk-loading-basic.player-max-chunk-load-rate',
      label: 'Chunk load rate per player',
      unit: 'per s',
    },
    { kind: 'bool', key: 'console.enable-brigadier-highlighting', label: 'Console highlighting' },
  ],
};
const FILE_PATH: Record<string, string> = {
  'server.properties': 'server.properties',
  'bukkit.yml': 'bukkit.yml',
  'spigot.yml': 'spigot.yml',
  'paper-global.yml': 'config/paper-global.yml',
};

export function Configuration({ s, root }: { s: ApiServer; root: string | null }) {
  const id = s.uuid_short;
  const qc = useQueryClient();
  const base = root ?? '/';
  const top = useQuery({ ...fileListQuery(id, base), enabled: root !== null && can(s, 'files.read') });
  const cfg = useQuery({
    ...fileListQuery(id, at(base, 'config')),
    enabled: root !== null && can(s, 'files.read'),
  });
  const present = Object.keys(FILE_PATH).filter((f) =>
    f === 'paper-global.yml'
      ? cfg.data?.entries.some((e) => e.name === 'paper-global.yml')
      : top.data?.entries.some((e) => e.name === f),
  );
  const [file, setFile] = useState('server.properties');
  const shown = present.includes(file) ? file : (present[0] ?? 'server.properties');
  const path = at(base, FILE_PATH[shown] ?? shown);
  const text = useQuery({
    queryKey: ['server', id, 'files', 'mc', root, `/${FILE_PATH[shown]}`, 'raw'],
    queryFn: () => readText(id, path),
    enabled: root !== null && can(s, 'files.read-content') && present.includes(shown),
    retry: false,
  });
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({});
  const isProps = shown === 'server.properties';
  const current = (key: string): string | null => {
    if (text.data == null) return null;
    if (isProps) return toRecord(parseProperties(text.data))[key] ?? null;
    return yamlGet(text.data, key);
  };
  const value = (key: string) => edits[shown]?.[key] ?? current(key) ?? '';
  const set = (key: string, v: string) =>
    setEdits((e) => ({ ...e, [shown]: { ...(e[shown] ?? {}), [key]: v } }));
  const allChanged = Object.entries(edits).flatMap(([f, kv]) =>
    Object.entries(kv).map(([k, v]) => ({ f, k, v })),
  );
  usePending('configuration', {
    labels: allChanged.map((c) => CONFIG[c.f]?.find((x) => x.key === c.k)?.label ?? c.k),
    save: async () => {
      for (const [f, kv] of Object.entries(edits)) {
        const p = at(base, FILE_PATH[f] ?? f);
        const t = (await readText(id, p)) ?? '';
        let out = t;
        if (f === 'server.properties') out = serializeProperties(parseProperties(t), kv);
        else for (const [k, v] of Object.entries(kv)) out = yamlSet(out, k, v);
        await writeText(id, p, out);
      }
      setEdits({});
      await qc.invalidateQueries({ queryKey: ['server', id, 'files', 'mc'] });
    },
    discard: () => setEdits({}),
    restart: true,
  });
  const writable = can(s, 'files.create');
  return (
    <Section
      id="configuration"
      title="Game settings"
      sub="The settings people change most, from the server’s own config files."
      action={
        present.includes(shown) ? (
          <Link
            className="pbtn ol btn-sm"
            to="/servers/$id/files"
            params={{ id }}
            search={{ path: path.split('/').slice(0, -1).join('/') || undefined, view: 'advanced' }}
          >
            <Icon name="edit" size={14} />
            Open in editor
          </Link>
        ) : undefined
      }
    >
      <div className="sst-files">
        <div className="tabs" role="tablist" aria-label="Config file">
          {Object.keys(FILE_PATH).map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={shown === f}
              className={shown === f ? 'tab on' : 'tab'}
              disabled={!present.includes(f)}
              title={present.includes(f) ? undefined : 'This server doesn’t have this file'}
              onClick={() => setFile(f)}
            >
              {f}
            </button>
          ))}
        </div>
      </div>
      {!present.length ? (
        <Row label="No config files yet" hint="Start the server once; it writes them on its first start.">
          <span />
        </Row>
      ) : text.isPending ? (
        <Row label="Reading the file…">
          <Skeleton w={160} h={14} />
        </Row>
      ) : (
        (CONFIG[shown] ?? [])
          .filter((c) => current(c.key) !== null)
          .map((c) =>
            c.kind === 'seg' ? (
              <Row key={c.key} label={c.label}>
                <ToggleGroup
                  label={c.label}
                  outline
                  value={value(c.key)}
                  onChange={(v) => writable && set(c.key, v)}
                  options={c.options.map((o, i) => ({ value: o, label: c.labels?.[i] ?? o }))}
                />
              </Row>
            ) : c.kind === 'num' ? (
              <Row key={c.key} label={c.label} hint={c.hint}>
                <Unit
                  label={c.label}
                  unit={c.unit}
                  value={value(c.key)}
                  disabled={!writable}
                  onChange={(v) => set(c.key, v)}
                />
              </Row>
            ) : (
              <Row key={c.key} label={c.label} hint={c.hint}>
                <Switch
                  label={c.label}
                  checked={value(c.key) === 'true'}
                  disabled={!writable}
                  onChange={(on) => set(c.key, String(on))}
                />
              </Row>
            ),
          )
      )}
    </Section>
  );
}

/* ---------------- Java & image ---------------- */

export function JavaImage({ s }: { s: ApiServer }) {
  const id = s.uuid_short;
  const refresh = useRefreshServer(s);
  const settings = usePublicSettings();
  const images = s.egg?.docker_images ?? {};
  const javas = javaVersions(images);
  const [image, setImage] = useState<string | null>(null);
  const [preset, setPreset] = useState<'aikar' | 'default' | null>(null);
  const [extra, setExtra] = useState<string | null>(null);
  const imageV = image ?? s.image;
  const custom = !Object.values(images).includes(s.image);
  const lockedImage = custom && !settings.data?.server?.allow_overwriting_custom_docker_image;
  const flagsNow = flagPreset(s.startup);
  const extraNow = extraArgs(s.startup);
  const labels = [
    image !== null && image !== s.image ? 'Java version' : null,
    preset !== null && preset !== flagsNow ? 'Flags' : null,
    extra !== null && extra !== extraNow ? 'Extra arguments' : null,
  ].filter(Boolean) as string[];
  usePending('java', {
    labels,
    save: async () => {
      if (labels.includes('Java version'))
        await unwrap(
          api.PUT('/api/client/servers/{server}/startup/docker-image', {
            params: P(id),
            body: { image: imageV } as never,
          }),
        );
      if (labels.includes('Flags') || labels.includes('Extra arguments')) {
        const p = preset ?? (flagsNow === 'custom' ? null : flagsNow);
        if (!p) throw new Error('Pick Aikar’s or Default flags first, or edit the command under Startup.');
        await unwrap(
          api.PUT('/api/client/servers/{server}/startup/command', {
            params: P(id),
            body: { command: withFlags(s.startup, p, extra ?? extraNow) } as never,
          }),
        );
      }
      setImage(null);
      setPreset(null);
      setExtra(null);
      await refresh();
    },
    discard: () => {
      setImage(null);
      setPreset(null);
      setExtra(null);
    },
    restart: true,
  });
  const curJava = javas.find((j) => j.image === imageV);
  const canImage = can(s, 'startup.docker-image') && !lockedImage;
  return (
    <Section
      id="java"
      title="Java & image"
      sub="The container the server runs in. Changes apply on the next start."
    >
      {javas.length ? (
        <Row label="Java version" hint="Newer Minecraft needs newer Java (1.20.5+ needs 21).">
          <ToggleGroup
            label="Java version"
            outline
            value={curJava ? String(curJava.version) : ''}
            onChange={(v) =>
              canImage && setImage(javas.find((j) => String(j.version) === v)?.image ?? imageV)
            }
            options={javas.map((j) => ({
              value: String(j.version),
              label: String(j.version),
              disabled: !canImage,
            }))}
          />
        </Row>
      ) : null}
      <Row
        label="Docker image"
        hint={
          lockedImage
            ? 'An admin set a custom image; only they can change it.'
            : 'Picked from the images this server may use.'
        }
      >
        <Select
          label="Docker image"
          value={imageV}
          onChange={setImage}
          disabled={!canImage}
          width="100%"
          options={[
            ...Object.entries(images).map(([label, img]) => ({ value: img, label: img, aside: label })),
            ...(custom ? [{ value: s.image, label: s.image, aside: 'custom' }] : []),
          ]}
        />
      </Row>
      <Row label="Memory" hint="From your plan.">
        <span className="mono">{s.limits.memory ? bytes(s.limits.memory * 1024 * 1024) : 'No limit'}</span>
      </Row>
      <Row
        label="Flags"
        hint={
          flagsNow === 'custom' && preset === null
            ? 'Your command has its own flags; pick one to replace them.'
            : 'Aikar’s flags are tuned for Paper.'
        }
      >
        <ToggleGroup
          label="Flags"
          outline
          value={preset ?? flagsNow}
          onChange={(v) => v !== 'custom' && can(s, 'startup.command') && setPreset(v as 'aikar' | 'default')}
          options={[
            { value: 'aikar', label: 'Aikar’s', disabled: !can(s, 'startup.command') },
            { value: 'default', label: 'Default', disabled: !can(s, 'startup.command') },
            { value: 'custom', label: 'Custom', disabled: true },
          ]}
        />
      </Row>
      <Row label="Extra arguments" hint="Added before -jar. For experts.">
        <Input
          mono
          aria-label="Extra arguments"
          value={extra ?? extraNow}
          disabled={!can(s, 'startup.command') || (flagsNow === 'custom' && preset === null)}
          onChange={(e) => setExtra(e.target.value)}
          placeholder="-Dfile.encoding=UTF-8"
        />
      </Row>
    </Section>
  );
}
