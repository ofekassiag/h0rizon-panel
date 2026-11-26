# Modpack providers (CurseForge, FTB, ATLauncher, Technic link) — plan

Owner (2026-11-26): add modpack providers Modrinth, CurseForge, FTB, Technic, ATLauncher to Admin › Create server step 5
(Modpack), plus a "View in marketplace" button. Chosen scope: **full installs** for Modrinth, CurseForge (lights up
once a working key is set; the live key answers 403), FTB and ATLauncher; **Technic is a website link only** (its API
answers every request from this server with a Cloudflare challenge, 403 `cf-mitigated: challenge` [Verified: curl
2026-11-26]). "View in marketplace" opens **our** marketplace item page (`/market/$provider/$id`), so the item page
must know the new providers.

## Global constraints
- Rust extension lives in `upstream/backend-extensions/com_ofekassiag_h0rizon/` (compiled in). Tests:
  `cd upstream && PATH=$HOME/.cargo/bin:$PATH SQLX_OFFLINE=true cargo test --offline -j 3 -p com_ofekassiag_h0rizon --lib`
  (164 passed before this plan). Never `--locked` after a Cargo.toml change; `--offline` updates the lock.
- Cached types go through MessagePack arrays (`upstream/shared/src/cache.rs:709`): **no `skip_serializing_if`** on any
  type that is cached (PITFALLS "MessagePack cache"); bump the `h0rizon::market::vN` key when a cached shape changes.
- Downloads: https only, per-provider host allowlist (`Provider::download_hosts`, mirrored in
  `packages/core/src/market.ts` `PROVIDER_HOSTS`), every pulled file verified by hash + size (runner `pull`).
- Never invent endpoints/fields: every provider field used must be seen in a real response (save trimmed fixtures
  under `src/market/fixtures/` or inline test JSON).
- No secrets in code or logs (the CurseForge key is read from the DB by `market::curseforge_key`).
- Web: React 19 + TS, shadcn under `.h0-shad`, motion with reduced-motion fallbacks, keyboard support.
  `npm run typecheck`, `npm run lint`, `npm test` from the repo root.

## Provider facts (research 2026-11-26)
**FTB** — base `https://api.feed-the-beast.com/v1/modpacks/public` (no key; `cache-control: max-age=300`).
- `GET /modpack/search/{limit}?term=x` → `{"packs":[ids],"curseforge":[…not FTB…],"count"}`; `GET /modpack/popular/installs/FTB/{n}` → `{"packs":[ids]}`.
- `GET /modpack/{id}` → `{id,name,slug,synopsis,description(markdown),type,released,updated,private,plays,installs,tags[{id,name}],art[{url,type:"square"|"splash",width,height}],authors[{name}],versions[{id,name,type(release|beta|alpha),released,private,targets[{name,version,type:"game"|"modloader"|"runtime"}]}]}`. Loader target names seen: `forge`, `neoforge`.
- `GET /modpack/{id}/{versionId}` → `{files[{path:"./mods/",name,url,mirrors[],sha1,size,clientonly,serveronly,optional,type,curseforge{project,file}}], targets…}`. Hosts seen: files.feed-the-beast.com, edge.forgecdn.net, cdn.feed-the-beast.com. Skip `clientonly:true`.
- Web page: `https://www.feed-the-beast.com/modpacks/{id}-{slug}`.
- Caveat: Prism Launcher removed FTB after legal contact; no public terms found.

**ATLauncher** — static JSON, no key.
- List: `https://download.nodecdn.net/containers/atl/launcher/json/packsnew.json` (≈511 KB array; ~193 packs): `{id,name,type:"public"|"private",createServer,featured,description,websiteURL,versions[{version,minecraft,isRecommended,hasLoader}]}`. No counts. Search = client-side over names (cache the file).
- safeName = name with `[^A-Za-z0-9]` removed. Logo `https://download.nodecdn.net/containers/atl/launcher/images/<safeName lowercase>.png`.
- Version config: `https://download.nodecdn.net/containers/atl/packs/<safeName>/versions/<version>/Configs.json` → `{version,minecraft,java{min,max},loader{type:"forge"|"neoforge"|"fabric"|…,metadata{minecraft,version}},mods[{name,url,file,download:"server"|"direct"|"browser",md5,filesize,type:"mods"|"resourcepack"|"extract"|"forge"|…,client,server,serverUrl,serverFile,serverMD5,serverDownload,serverSeparate}]}`. `download:"server"` → `https://download.nodecdn.net/containers/atl/<url>`; `direct` → url as is; `browser` needs a person (block the pack with a clear reason). md5 only (Wings fingerprints support md5: `api-clients/wings-api/src/extra.rs:119`). Only packs with `createServer:true`, only mods with `server:true`.
- Configs folder: verify how ATLauncher ships config files (launcher source / a real pack) before relying on it.
- Web page: `https://atlauncher.com/pack/<safeName>`.

**CurseForge** — Core API `https://api.curseforge.com/v1`, header `x-api-key`. Install from the client pack zip's
`manifest.json` (`minecraft.version`, `modLoaders[{id:"forge-47.2.0",primary}]`, `files[{projectID,fileID,required}]`,
`overrides` folder name). Resolve files by id (the extension's existing CurseForge client), skip `required:false` and
files whose `gameVersions` say "Client" without "Server". `downloadUrl` null → the file can't be fetched: block with
the mod's name. ModLoaderType 1 Forge, 4 Fabric, 5 Quilt, 6 NeoForge. Page: `https://www.curseforge.com/minecraft/modpacks/{slug}`.

**Technic** — link only: `https://www.technicpack.net/modpacks` (search page) — no API calls.

## Tasks
1. **Engine: one pack shape for every provider.** Hashes gets `md5`; runner/plan hash checks prefer sha512 › sha1 ›
   md5 (Wings `Algorithm`). A `PackSource {name, loader, minecraft, files: Vec<PackFile{path,url,hashes,size}>,
   overrides: Option<(archive file, prefixes)>}` that `build_modpack` consumes; mrpack builds one. Allow
   `forge`/`neoforge` packs when the target already runs that loader (the Create wizard installs the loader first);
   keep the block (with reason) otherwise. CurseForge: `manifest.json` packs → PackSource. Tests for each.
2. **FTB and ATLauncher providers.** `Provider::Ftb`, `Provider::Atlauncher` (ids `ftb`, `atlauncher`; modpack
   category only); search/detail/versions in the catalog routes and the engine catalog; PackSource from the FTB
   version manifest and the ATLauncher Configs.json; hosts allowlisted; fixtures from real responses.
3. **Web.** ProviderId + hosts; step 5 Modpack pane gets a provider switch (Modrinth, CurseForge, FTB, ATLauncher,
   Technic); Technic shows a short note + external link; every card gets "View in marketplace" (new tab,
   `/market/$provider/$id`); the marketplace item page handles `ftb`/`atlauncher`; provider logos.
4. **Docs, verify, review, commit, deploy.**
