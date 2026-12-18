import { httpsOnly } from '@h0/core/marketCatalog';
import { softwareName } from '@h0/core/marketCompat';
import { getPreset } from '@h0/core/marketPresets';
import { isMultiInstance } from '@h0/core/minecraft/gameRoot';
import { can } from '@h0/core/permissions';
import { EmptyState, Icon, Skeleton } from '@h0/ds';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { Markdown } from '@/shell/Markdown';
import { BadgeTags } from './Badges';
import { ForPicker } from './ForPicker';
import { ItemIcon, MarketImage, Mosaic } from './Fused';
import { useMarketCopy } from './i18n';
import { VoteWidget } from './SocialParts';
import { useMarketTarget } from './target';
import './item.css';

export function PresetPage() {
  const copy = useMarketCopy();
  const { slug } = useParams({ strict: false }) as { slug: string };
  const t = useMarketTarget();
  const detail = useQuery({
    queryKey: ['market', 'presets', 'detail', slug],
    queryFn: () => getPreset(slug),
    retry: false,
    staleTime: 60_000,
  });
  const p = detail.data;
  if (detail.isPending) return <Skeleton w="100%" h={320} />;
  if (!p)
    return (
      <EmptyState
        icon="layers"
        title={copy('Couldn’t load this preset', 'טעינת התבנית נכשלה')}
        actions={
          detail.isError ? (
            <button type="button" className="mf-btn" onClick={() => void detail.refetch()}>
              {copy('Retry', 'נסה שוב')}
            </button>
          ) : (
            <Link className="mf-btn" to="/market" search={{ category: 'preset' } as never}>
              {copy('Browse presets', 'עיון בתבניות')}
            </Link>
          )
        }
      >
        {detail.error?.message ||
          copy('It may have been removed or made private.', 'ייתכן שהתבנית הוסרה או הפכה לפרטית.')}
      </EmptyState>
    );
  const selectedServer = t.server;
  const multiServer =
    selectedServer &&
    can(selectedServer, 'settings.install') &&
    (isMultiInstance(selectedServer) || t.targets.some((x) => x.instance));
  const installable = !t.loading && multiServer && p.status === 'published' && !!p.manifest;
  const memory = p.manifest?.resources?.memory_mb;
  const files = p.manifest?.files ?? [];
  const components = p.manifest?.components ?? [];
  return (
    <div className="scr mkf mf-item">
      <Link className="mf-back" to="/market" search={{ category: 'preset' } as never}>
        <Icon name="arrl" size={14} />
        {copy('Server presets', 'תבניות שרת')}
      </Link>
      <div className="mf-banner" aria-hidden="true">
        <MarketImage
          src={httpsOnly(p.cover_url) ?? undefined}
          alt=""
          className="dv-cvimg"
          fallback={<Mosaic seed={p.name} cols={48} rows={9} />}
        />
      </div>
      <div className="mf-ihead">
        <span className="mf-iico">
          <ItemIcon title={p.name} />
        </span>
        <div className="t">
          <h1 className="mf-big" dir="auto">
            {p.name} <span className="v">{p.current_version}</span>
          </h1>
          <div className="mf-imeta">
            <span className="mf-chip">
              <Icon name="layers" size={12} />
              {p.kind === 'bundle'
                ? copy('Add-on bundle', 'חבילת תוספים')
                : copy('Server preset', 'תבנית שרת')}
            </span>
            <Link
              to="/market/creators/$provider/$id"
              params={{ provider: 'h0rizon', id: p.publisher.uuid }}
              dir="auto"
            >
              {p.publisher.name}
            </Link>
            {p.publisher.verified ? (
              <span className="mf-chip in">{copy('Verified creator', 'יוצר מאומת')}</span>
            ) : null}
            {p.verified_build ? (
              <span className="mf-chip in">{copy('Verified build', 'בנייה מאומתת')}</span>
            ) : null}
            <BadgeTags item={`preset:${p.id}`} official={p.official} />
            <span>
              {p.downloads.toLocaleString()} {copy('installs', 'התקנות')}
            </span>
          </div>
        </div>
        <div className="mf-ivote">
          <VoteWidget k={{ provider: 'local', project_id: p.slug }} name={p.name} fetch />
        </div>
      </div>
      <div className="mf-ilayout">
        <aside className="mf-ibox" aria-label={copy('Set up preset', 'התקנת תבנית')}>
          <div className="mf-ipan">
            <label className="l" htmlFor="mf-psrv">
              {copy('Set up on', 'התקנה על')}
            </label>
            <ForPicker t={t} variant="field" id="mf-psrv" />
            <p>
              {copy('Creates a new instance on your server with', 'נוצר מופע חדש בשרת עם')}{' '}
              {softwareName(p.software)} {p.version}.
            </p>
            {installable ? (
              <Link
                className="mf-btn pri mf-ibig"
                to="/servers/$id/instances"
                params={{ id: selectedServer.uuid_short }}
                search={{ preset: p.slug } as never}
              >
                {copy('Create new instance', 'יצירת מופע חדש')}
              </Link>
            ) : (
              <button type="button" className="mf-btn mf-ibig" disabled>
                {t.loading
                  ? copy('Checking servers…', 'בודק שרתים…')
                  : p.status !== 'published'
                    ? copy('Awaiting publication', 'ממתין לפרסום')
                    : selectedServer && !can(selectedServer, 'settings.install')
                      ? copy('Instance installation permission required', 'נדרשת הרשאת התקנת מופעים')
                      : copy('Presets need a server with instances', 'תבניות דורשות שרת עם מופעים')}
              </button>
            )}
          </div>
          <div className="mf-ipan mf-ikv">
            <dl>
              <dt>{copy('Software', 'תוכנה')}</dt>
              <dd>
                {softwareName(p.software)} {p.version}
              </dd>
              {p.manifest?.java?.min ? (
                <>
                  <dt>Java</dt>
                  <dd>{p.manifest.java.min}+</dd>
                </>
              ) : null}
              {memory?.recommended || memory?.min ? (
                <>
                  <dt>{copy('Memory', 'זיכרון')}</dt>
                  <dd>{memory.recommended ?? memory.min} MB</dd>
                </>
              ) : null}
              <dt>{copy('Add-ons', 'תוספים')}</dt>
              <dd>{components.length}</dd>
              <dt>{copy('Configuration files', 'קובצי הגדרות')}</dt>
              <dd>{files.length}</dd>
              <dt>{copy('World included', 'עולם כלול')}</dt>
              <dd>{p.manifest?.world ? copy('Yes', 'כן') : copy('No', 'לא')}</dd>
            </dl>
          </div>
        </aside>
        <div className="mf-imain">
          <div className="mf-ipanel">
            <div className="mf-prose" dir="auto">
              <p>{p.summary}</p>
              {p.body ? <Markdown text={p.body} rich /> : null}
            </div>
            {p.gallery?.length ? (
              <div className="mf-gallery">
                {p.gallery
                  .filter((g) => g.url.startsWith('https://'))
                  .map((g) => (
                    <MarketImage key={g.url} src={g.url} alt={g.title ?? ''} loading="lazy" />
                  ))}
              </div>
            ) : null}
            <h2>{copy('Included add-ons', 'תוספים כלולים')}</h2>
            {components.length ? (
              <div className="mf-trend">
                {components.map((c) => (
                  <div className="mf-trow" key={c.id}>
                    <ItemIcon title={c.title || c.project} url={c.icon_url} />
                    <span className="mf-tmain">
                      <b dir="auto">{c.title || c.project}</b>
                      <small>
                        {c.provider} · {c.category} · {c.version}
                      </small>
                    </span>
                    <span className="mf-chip">
                      {c.required ? copy('Required', 'נדרש') : copy('Optional', 'אופציונלי')}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mf-dim">
                {copy('No add-ons are included in this version.', 'גרסה זו אינה כוללת תוספים.')}
              </p>
            )}
            <h2>{copy('Versions', 'גרסאות')}</h2>
            {p.versions?.map((v) => (
              <div key={v.id} className="mf-prose">
                <b>{v.version}</b>
                {v.changelog ? <Markdown text={v.changelog} rich /> : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
