// A marketplace modpack as a new instance (the item page's Set up → Instances ?modpack=<provider>/<project>).
// The newest pack version picks the software (its mod loader) and the Minecraft version; once the wizard has
// installed that software into `instances/<slug>/`, the marketplace engine installs the pack there as one job
// (S/plan with category `modpack` and the new instance as the target, then S/jobs).
import type { ProviderId } from '@h0/core/market';
import { getDetail, getVersions, type ListingVersion } from '@h0/core/marketCatalog';
import { getJob, isFinal, planInstall, startJob } from '@h0/core/marketEngine';
import { useQuery } from '@tanstack/react-query';

const LOADERS = ['neoforge', 'forge', 'fabric', 'quilt'];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Modpack {
  provider: ProviderId;
  project_id: string;
  title: string;
  version_id: string;
  version_number: string;
  software: string;
  version: string;
}

/** FTB and ATLauncher packs are file lists the server resolves at install time: their versions carry no files. */
const LIST_PACKS: ProviderId[] = ['ftb', 'atlauncher'];

/**
 * The newest version that ships a file (Modrinth, CurseForge) and runs on a loader we can install, as the wizard's
 * software choice.
 */
export function pickPackVersion(
  vs: ListingVersion[],
  provider: ProviderId = 'modrinth',
): Pick<Modpack, 'version_id' | 'version_number' | 'software' | 'version'> | null {
  const needsFile = !LIST_PACKS.includes(provider);
  for (const v of vs) {
    if (needsFile && !(v.files ?? []).length) continue;
    const software = LOADERS.find((l) => (v.loaders ?? []).includes(l));
    const gv = v.game_versions ?? [];
    const version = gv.find((g) => /^\d+\.\d+(\.\d+)?$/.test(g)) ?? gv[0];
    if (software && version) return { version_id: v.id, version_number: v.version_number, software, version };
  }
  return null;
}

export function useModpack(open: boolean, ref: string | undefined) {
  const [provider, project] = (ref ?? '').split('/') as [ProviderId, string];
  return useQuery({
    queryKey: ['market', 'modpack', ref],
    enabled: open && !!ref,
    retry: false,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Modpack> => {
      const d = await getDetail(provider, project);
      if (!d) throw new Error('That modpack couldn’t be found.');
      const vs = (await getVersions(provider, d.project_id, { category: 'modpack' })) ?? [];
      const v = pickPackVersion(vs as ListingVersion[], provider);
      if (!v) throw new Error(`${d.title} has no version this panel can set up.`);
      return { provider, project_id: d.project_id, title: d.title, ...v };
    },
  });
}

/** Install the pack into the new instance and wait for the job (up to 15 minutes). */
export async function installModpack(server: string, slug: string, m: Modpack, onStep: (t: string) => void) {
  onStep(`Planning ${m.title}…`);
  const plan = await planInstall(server, slug, [
    { category: 'modpack', provider: m.provider, project_id: m.project_id, version_id: m.version_id },
  ]);
  if (!plan) throw new Error('This server’s marketplace engine is missing.');
  if (plan.blocked) throw new Error(plan.blocked.reason || `${m.title} can’t be set up here.`);
  let job = await startJob(server, plan, { accept_destructive: true });
  if (!job) throw new Error('This server’s marketplace engine is missing.');
  onStep(`Downloading ${m.title}…`);
  const end = Date.now() + 15 * 60_000;
  while (!isFinal(job.state) && Date.now() < end) {
    await sleep(2000);
    job = (await getJob(server, job.id)) ?? job;
  }
  if (job.state !== 'succeeded')
    throw new Error(
      typeof job.error === 'string'
        ? job.error
        : (job.error?.message ?? `The modpack install ended as ${job.state}.`),
    );
}
