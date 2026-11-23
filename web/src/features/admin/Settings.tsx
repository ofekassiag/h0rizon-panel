// Admin › Settings (design system AdminSettings, T3): one sub-page per section, `.acard` sections of `.frow` field
// rows, write-only secrets (`.secret`), and the `.savebar`. Core route only: GET/PUT /api/admin/settings
// [Verified: openapi 1.2.9; PUT merges the sections it is given, backend/src/routes/api/admin/settings.rs].
// Calagopus GET returns the SMTP password and captcha secret in clear (only the PUT reply is censored), so secrets
// are never rendered: the page shows "Set" / "Not set" and keeps the stored value unless it is replaced or removed.

import { api, unwrap } from '@h0/core/api/client';
import { canAdmin } from '@h0/core/permissions';
import {
  Button,
  Checkbox,
  EmptyState,
  Field,
  Icon,
  Input,
  RichDialog,
  Select,
  Skeleton,
  Switch,
  ToggleGroup,
  toast,
} from '@h0/ds';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { useAccount } from '@/api/queries';
import { adminKey, useAdminSettings } from './api';
import { WizardStyleCard } from './create/WizardStyleCard';
import { EmailTemplates } from './EmailTemplates';
import { PlayerHistoryCard } from './SelfServe';

type Obj = Record<string, unknown>;
type FieldDef =
  | { kind: 'text'; path: string; label: string; hint?: string; mono?: boolean; placeholder?: string }
  | {
      kind: 'number';
      path: string;
      label: string;
      hint?: string;
      unit?: string;
      scale?: number;
      /** blank means "no limit" (sent as null) instead of 0 */
      nullable?: boolean;
    }
  /** a string list, one per line */
  | { kind: 'list'; path: string; label: string; hint?: string; placeholder?: string }
  /** several of a fixed set, as checkboxes */
  | { kind: 'multi'; path: string; label: string; hint?: string; options: { value: string; label: string }[] }
  /** write-only: Set / Not set, Replace, Remove (null) */
  | { kind: 'secret'; path: string; label: string; hint?: string }
  /** multi-line text such as a shell prelude */
  | { kind: 'code'; path: string; label: string; hint?: string }
  /** server.trash {retention seconds, usage_threshold %}, sent whole */
  | { kind: 'trash'; path: string; label: string; hint?: string }
  | { kind: 'switch'; path: string; label: string; hint?: string }
  | {
      kind: 'choice';
      path: string;
      label: string;
      hint?: string;
      options: { value: string; label: string }[];
    }
  | {
      kind: 'select';
      path: string;
      label: string;
      hint?: string;
      options: { value: string; label: string }[];
    }
  /** a `RatelimitConfiguration` {hits, window_seconds}, sent whole */
  | { kind: 'rate'; path: string; label: string; hint?: string };
interface Card {
  title: string;
  sub: string;
  fields: FieldDef[];
}
interface Section {
  id: string;
  label: string;
  cards: Card[];
}

export const SETTINGS_SECTIONS: Section[] = [
  {
    id: 'general',
    label: 'General',
    cards: [
      {
        title: 'Panel',
        sub: 'The name and address people see.',
        fields: [
          {
            kind: 'text',
            path: 'app.name',
            label: 'Name',
            hint: 'In the title bar, emails and the sign-in page.',
          },
          {
            kind: 'text',
            path: 'app.url',
            label: 'Address',
            hint: 'Used in emails and passkeys.',
            mono: true,
          },
          {
            kind: 'text',
            path: 'app.language',
            label: 'Default language',
            hint: 'A language code, like en.',
            mono: true,
          },
        ],
      },
      {
        title: 'Link previews',
        sub: 'What chat apps and search engines show for the panel.',
        fields: [
          { kind: 'text', path: 'metadata.description', label: 'Description' },
          {
            kind: 'text',
            path: 'metadata.theme_color',
            label: 'Theme colour',
            mono: true,
            placeholder: '#000000',
          },
          { kind: 'switch', path: 'metadata.indexable', label: 'Let search engines index it' },
        ],
      },
    ],
  },
  {
    id: 'branding',
    label: 'Branding & sharing',
    cards: [
      {
        title: 'Images',
        sub: 'Addresses of the panel’s icon and banner, for dark and light themes. Upload them under System › Assets.',
        fields: [
          { kind: 'text', path: 'app.icon', label: 'Icon', mono: true, placeholder: '/assets/icon.png' },
          { kind: 'text', path: 'app.icon_light', label: 'Icon (light theme)', mono: true },
          { kind: 'text', path: 'app.banner', label: 'Banner', mono: true },
          { kind: 'text', path: 'app.banner_light', label: 'Banner (light theme)', mono: true },
        ],
      },
      {
        title: 'Link previews',
        sub: 'How a shared link to the panel looks in chats and social sites.',
        fields: [
          { kind: 'text', path: 'metadata.og_image', label: 'Preview image', mono: true },
          {
            kind: 'select',
            path: 'metadata.twitter_card',
            label: 'Preview size',
            options: [
              { value: 'summary', label: 'Small' },
              { value: 'summary_large_image', label: 'Large image' },
            ],
          },
        ],
      },
      {
        title: 'Addresses',
        sub: 'Other addresses the panel also answers on.',
        fields: [
          {
            kind: 'list',
            path: 'app.additional_urls',
            label: 'Other addresses',
            hint: 'One per line.',
            placeholder: 'https://panel.example.net',
          },
          {
            kind: 'switch',
            path: 'app.telemetry_enabled',
            label: 'Send anonymous usage statistics',
            hint: 'To the Calagopus project.',
          },
        ],
      },
    ],
  },
  {
    id: 'accounts',
    label: 'Accounts & sign-up',
    cards: [
      {
        title: 'Sign-up',
        sub: 'Who can make an account and what they must confirm.',
        fields: [
          { kind: 'switch', path: 'app.registration_enabled', label: 'Anyone can create an account' },
          {
            kind: 'switch',
            path: 'app.email_verification_required',
            label: 'Require a verified email',
            hint: 'Needs working email (Settings › Email).',
          },
          { kind: 'switch', path: 'app.password_login_enabled', label: 'Sign in with a password' },
        ],
      },
      {
        title: 'Two-step sign-in',
        sub: 'A second step after the password.',
        fields: [
          {
            kind: 'choice',
            path: 'app.two_factor_requirement',
            label: 'Required for',
            options: [
              { value: 'none', label: 'Nobody' },
              { value: 'admins', label: 'Admins' },
              { value: 'all_users', label: 'Everyone' },
            ],
          },
          { kind: 'switch', path: 'app.email_two_factor_enabled', label: 'Allow codes by email' },
          {
            kind: 'multi',
            path: 'app.two_factor_accepted_methods',
            label: 'Ways accepted',
            hint: 'Which second steps count when it is required.',
            options: [
              { value: 'totp', label: 'Authenticator app' },
              { value: 'security_key', label: 'Passkey' },
              { value: 'email', label: 'Email code' },
            ],
          },
        ],
      },
      {
        title: 'Per account',
        sub: 'How many of each a person may make.',
        fields: [
          { kind: 'number', path: 'user.max_api_key_count', label: 'API keys' },
          { kind: 'number', path: 'user.max_ssh_key_count', label: 'SSH keys' },
          { kind: 'number', path: 'user.max_security_key_count', label: 'Passkeys' },
          { kind: 'number', path: 'user.max_server_group_count', label: 'Server groups' },
          { kind: 'number', path: 'user.max_command_snippet_count', label: 'Command snippets' },
          { kind: 'number', path: 'user.max_settings_count', label: 'Saved preferences' },
          {
            kind: 'number',
            path: 'user.max_settings_value_bytes',
            label: 'Largest saved preference',
            unit: 'KB',
            scale: 1024,
          },
          { kind: 'switch', path: 'user.allow_changing_avatar', label: 'People may change their picture' },
          { kind: 'switch', path: 'user.allow_changing_language', label: 'People may change their language' },
        ],
      },
      {
        title: 'Sessions',
        sub: 'How long people stay signed in.',
        fields: [
          {
            kind: 'number',
            path: 'app.session_duration_seconds',
            label: 'Session length',
            unit: 'days',
            scale: 86_400,
          },
          {
            kind: 'text',
            path: 'app.session_cookie',
            label: 'Cookie name',
            hint: 'Changing it signs everyone out.',
            mono: true,
          },
        ],
      },
    ],
  },
  {
    id: 'passkeys',
    label: 'Passkeys',
    cards: [
      {
        title: 'Passkeys',
        sub: 'Sign in with a fingerprint, face or security key.',
        fields: [
          { kind: 'switch', path: 'webauthn.enabled', label: 'Allow passkeys' },
          { kind: 'switch', path: 'webauthn.allow_discoverable', label: 'Sign in without typing a username' },
          {
            kind: 'text',
            path: 'webauthn.rp_id',
            label: 'Domain (RP ID)',
            hint: 'Passkeys work on this domain and its subdomains, e.g. ofekassiag.com covers panel. and old.',
            mono: true,
          },
          {
            kind: 'text',
            path: 'webauthn.rp_origin',
            label: 'Origin',
            hint: 'The full address, with https://.',
            mono: true,
          },
          {
            kind: 'number',
            path: 'webauthn.authentication_timeout_seconds',
            label: 'Time to sign in',
            hint: '30 to 600 seconds.',
            unit: 'sec',
            nullable: true,
          },
          {
            kind: 'number',
            path: 'webauthn.registration_timeout_seconds',
            label: 'Time to add one',
            hint: '30 to 600 seconds.',
            unit: 'sec',
            nullable: true,
          },
        ],
      },
    ],
  },
  {
    id: 'servers',
    label: 'Servers',
    cards: [
      {
        title: 'What owners may do',
        sub: 'Applies to every server.',
        fields: [
          { kind: 'switch', path: 'server.allow_viewing_installation_logs', label: 'Read install logs' },
          {
            kind: 'switch',
            path: 'server.allow_acknowledging_installation_failure',
            label: 'Dismiss a failed install',
          },
          { kind: 'switch', path: 'server.allow_viewing_transfer_progress', label: 'See transfer progress' },
          {
            kind: 'switch',
            path: 'server.allow_overwriting_custom_docker_image',
            label: 'Replace a custom image',
            hint: 'When an admin set one for the server.',
          },
        ],
      },
      {
        title: 'Caps',
        sub: 'How many of each a server may have.',
        fields: [
          { kind: 'number', path: 'server.max_subuser_count', label: 'Users' },
          { kind: 'number', path: 'server.max_schedule_step_count', label: 'Steps per schedule' },
          { kind: 'number', path: 'server.max_firewall_rule_count', label: 'Firewall rules' },
          { kind: 'number', path: 'server.max_backup_group_count', label: 'Backup groups' },
          {
            kind: 'number',
            path: 'server.max_firewall_rule_source_count',
            label: 'Addresses per firewall rule',
          },
          {
            kind: 'number',
            path: 'server.max_tunnel_connection_count',
            label: 'Private network connections',
          },
          { kind: 'number', path: 'server.max_tunnel_port_count', label: 'Private network ports' },
          {
            kind: 'number',
            path: 'server.max_database_instance_database_count',
            label: 'Databases per database server',
          },
          {
            kind: 'number',
            path: 'server.max_database_instance_user_count',
            label: 'Users per database server',
          },
        ],
      },
      {
        title: 'Files',
        sub: 'Limits for the file manager.',
        fields: [
          {
            kind: 'number',
            path: 'server.max_file_manager_view_size',
            label: 'Largest file to open',
            unit: 'MB',
            scale: 1048576,
          },
          { kind: 'number', path: 'server.max_file_manager_search_results', label: 'Search results' },
          {
            kind: 'number',
            path: 'server.max_file_manager_content_search_size',
            label: 'Largest file searched inside',
            unit: 'MB',
            scale: 1048576,
          },
        ],
      },
      {
        title: 'Trash',
        sub: 'Deleted files wait here before they are gone for good.',
        fields: [
          {
            kind: 'trash',
            path: 'server.trash',
            label: 'Keep deleted files',
            hint: 'Emptied sooner when the disk is this full.',
          },
          {
            kind: 'switch',
            path: 'server.allow_changing_trash_settings',
            label: 'Owners may change it per server',
          },
        ],
      },
      {
        title: 'Startup',
        sub: 'Runs in every server’s container before its own startup command.',
        fields: [{ kind: 'code', path: 'server.container_prelude', label: 'Shell prelude' }],
      },
    ],
  },
  {
    id: 'email',
    label: 'Email',
    cards: [],
  },
  {
    id: 'email-templates',
    label: 'Email templates',
    cards: [],
  },
  {
    id: 'captcha',
    label: 'Captcha',
    cards: [],
  },
  {
    id: 'activity',
    label: 'Activity & privacy',
    cards: [
      {
        title: 'Activity logs',
        sub: 'How long each log keeps its events.',
        fields: [
          {
            kind: 'number',
            path: 'activity.admin_log_retention_days',
            label: 'Admin activity',
            unit: 'days',
          },
          {
            kind: 'number',
            path: 'activity.user_log_retention_days',
            label: 'Account activity',
            unit: 'days',
          },
          {
            kind: 'number',
            path: 'activity.server_log_retention_days',
            label: 'Server activity',
            unit: 'days',
          },
          {
            kind: 'switch',
            path: 'activity.server_log_admin_activity',
            label: 'Log what admins do on servers',
          },
          { kind: 'switch', path: 'activity.server_log_schedule_activity', label: 'Log schedule runs' },
          {
            kind: 'number',
            path: 'activity.admin_log_retention_count',
            label: 'Admin activity, most events',
            nullable: true,
          },
          {
            kind: 'number',
            path: 'activity.user_log_retention_count',
            label: 'Account activity, most events',
            nullable: true,
          },
          {
            kind: 'number',
            path: 'activity.server_log_retention_count',
            label: 'Server activity, most events',
            nullable: true,
          },
          {
            kind: 'choice',
            path: 'activity.server_hide_activity_ips',
            label: 'Hide IP addresses in server activity',
            hint: 'People always see their own.',
            options: [
              { value: 'none', label: 'Show all' },
              { value: 'admins', label: 'Hide admins’' },
              { value: 'all_users', label: 'Hide everyone’s' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'ratelimits',
    label: 'Rate limits',
    cards: [
      {
        title: 'Signing in',
        sub: 'How many tries per person in a window, before they must wait.',
        fields: [
          { kind: 'rate', path: 'ratelimits.auth_login', label: 'Sign-in' },
          { kind: 'rate', path: 'ratelimits.auth_login_checkpoint', label: 'Two-step codes' },
          { kind: 'rate', path: 'ratelimits.auth_register', label: 'Sign-up' },
          { kind: 'rate', path: 'ratelimits.auth_password_forgot', label: 'Password reset emails' },
          { kind: 'rate', path: 'ratelimits.auth_password_reset', label: 'Password resets' },
          { kind: 'rate', path: 'ratelimits.auth_login_checkpoint_email', label: 'Email codes' },
          { kind: 'rate', path: 'ratelimits.auth_login_security_key', label: 'Passkey sign-in' },
          { kind: 'rate', path: 'ratelimits.auth_email_verification', label: 'Email verification' },
        ],
      },
      {
        title: 'Using the panel',
        sub: 'Requests per person.',
        fields: [
          { kind: 'rate', path: 'ratelimits.client', label: 'Everything' },
          { kind: 'rate', path: 'ratelimits.client_servers_backups_create', label: 'New backups' },
          { kind: 'rate', path: 'ratelimits.client_servers_files_pull', label: 'Downloads from a link' },
          {
            kind: 'rate',
            path: 'ratelimits.client_servers_files_pull_query',
            label: 'Checking a download link',
          },
          { kind: 'rate', path: 'ratelimits.client_servers_subusers_create', label: 'Adding server users' },
          {
            kind: 'rate',
            path: 'ratelimits.client_account_email_resend_verification',
            label: 'Resending verification',
          },
        ],
      },
      {
        title: 'Nodes',
        sub: 'Requests from Wings to the panel, per node.',
        fields: [
          { kind: 'rate', path: 'ratelimits.remote', label: 'Everything' },
          { kind: 'rate', path: 'ratelimits.remote_sftp_auth', label: 'SFTP sign-in' },
          { kind: 'rate', path: 'ratelimits.remote_enroll', label: 'Enrollment' },
        ],
      },
      {
        title: 'Exempt',
        sub: 'Never limited.',
        fields: [
          {
            kind: 'list',
            path: 'ratelimits.exempt_ips',
            label: 'IP addresses',
            hint: 'One per line; ranges as 10.0.0.0/8.',
            placeholder: '203.0.113.7',
          },
          {
            kind: 'list',
            path: 'ratelimits.exempt_api_keys',
            label: 'API keys',
            hint: 'Their ids, one per line.',
          },
        ],
      },
    ],
  },
  {
    id: 'storage',
    label: 'Storage',
    cards: [],
  },
  {
    id: 'updates',
    label: 'Updates',
    cards: [
      {
        title: 'Release downloads',
        sub: 'Tokens used to download Wings and database agent releases when upgrading nodes.',
        fields: [
          { kind: 'secret', path: 'updates.wings_release_token', label: 'Wings release token' },
          { kind: 'secret', path: 'updates.db_agent_release_token', label: 'Database agent release token' },
        ],
      },
    ],
  },
  {
    id: 'players',
    label: 'Player history',
    cards: [],
  },
  {
    id: 'wizards',
    label: 'Wizards',
    cards: [],
  },
];

const get = (o: Obj | undefined, path: string): unknown =>
  path.split('.').reduce<unknown>((v, k) => (v && typeof v === 'object' ? (v as Obj)[k] : undefined), o);

export function AdminSettings() {
  const { section = 'general' } = useParams({ strict: false }) as { section?: string };
  const q = useAdminSettings();
  const sec = SETTINGS_SECTIONS.find((s) => s.id === section) ?? SETTINGS_SECTIONS[0];
  if (!sec) return null;
  return (
    <div className="adm2">
      <nav className="crumb" aria-label="Breadcrumb">
        <Link className="cr" to="/manage/settings/$section" params={{ section: 'general' }}>
          Settings
        </Link>
        <Icon name="chevr" size={14} />
        <span>{sec.label}</span>
      </nav>
      <div className="scr-h">
        <div className="grow">
          <h2>Settings</h2>
          <p>Panel-wide behaviour. Changes apply to everyone.</p>
        </div>
      </div>
      {q.isError ? (
        <EmptyState icon="lock" title="Settings aren’t available">
          {(q.error as Error).message}
        </EmptyState>
      ) : !q.data ? (
        <Skeleton w="100%" h={320} />
      ) : sec.id === 'email-templates' ? (
        <div className="aset solo">
          <div className="acol">
            <EmailTemplates appName={String(get(q.data as Obj, 'app.name') ?? '')} />
          </div>
        </div>
      ) : (
        // keyed by section so a switch starts from the saved values
        <Editor key={sec.id} sec={sec} saved={q.data as Obj} />
      )}
    </div>
  );
}

function Editor({ sec, saved }: { sec: Section; saved: Obj }) {
  const qc = useQueryClient();
  const ro = !canAdmin('settings.update');
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [mail, setMail] = useState<Obj | null>(null);
  const [captcha, setCaptcha] = useState<Obj | null>(null);
  const [storage, setStorage] = useState<Obj | null>(null);
  const [busy, setBusy] = useState(false);
  const val = (path: string) => (path in draft ? draft[path] : get(saved, path));
  const set = (path: string, v: unknown) => {
    const n = { ...draft };
    if (JSON.stringify(v) === JSON.stringify(get(saved, path))) delete n[path];
    else n[path] = v;
    setDraft(n);
  };
  const changed = Object.keys(draft).length + (mail ? 1 : 0) + (captcha ? 1 : 0) + (storage ? 1 : 0);
  const discard = () => {
    setDraft({});
    setMail(null);
    setCaptcha(null);
    setStorage(null);
  };
  const save = async () => {
    const body: Obj = {};
    for (const [path, v] of Object.entries(draft)) {
      const parts = path.split('.');
      let o = body;
      for (const k of parts.slice(0, -1)) {
        o[k] = (o[k] as Obj | undefined) ?? {};
        o = o[k] as Obj;
      }
      o[parts.at(-1) as string] = v;
    }
    if (mail) body.mail_mode = mail;
    if (captcha) body.captcha_provider = captcha;
    if (storage) body.storage_driver = storage;
    setBusy(true);
    try {
      await unwrap(api.PUT('/api/admin/settings', { body: body as never }));
      toast({ title: 'Settings saved', tone: 'ok' });
      discard();
      await qc.invalidateQueries({ queryKey: adminKey.settings });
      await qc.invalidateQueries({ queryKey: ['settings'] });
    } catch (e) {
      toast({ title: 'Couldn’t save the settings', description: (e as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="aset solo">
        <div className="acol">
          {sec.id === 'email' ? (
            <EmailCard saved={saved.mail_mode as Obj} draft={mail} onChange={setMail} ro={ro} />
          ) : sec.id === 'storage' ? (
            <StorageCard saved={saved.storage_driver as Obj} draft={storage} onChange={setStorage} ro={ro} />
          ) : sec.id === 'players' ? (
            <PlayerHistoryCard />
          ) : sec.id === 'wizards' ? (
            <WizardStyleCard />
          ) : sec.id === 'captcha' ? (
            <CaptchaCard
              saved={saved.captcha_provider as Obj}
              draft={captcha}
              onChange={setCaptcha}
              ro={ro}
            />
          ) : (
            sec.cards.map((c) => (
              <div className="acard" key={c.title}>
                <div className="acard-h">
                  <div className="grow">
                    <h3>{c.title}</h3>
                    <small>{c.sub}</small>
                  </div>
                </div>
                {c.fields.map((f) => (
                  <Row key={f.path} label={f.label} hint={f.hint}>
                    <Control f={f} value={val(f.path)} onChange={(v) => set(f.path, v)} ro={ro} />
                  </Row>
                ))}
              </div>
            ))
          )}
        </div>
      </div>
      {changed ? (
        <div className="savebar" role="region" aria-label="Unsaved changes">
          <span className="grow">
            <span className="dot" />
            Unsaved changes · {changed} {changed === 1 ? 'field' : 'fields'}
          </span>
          <Button variant="ghost" onClick={discard} disabled={busy}>
            Discard
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={!!captcha && !!captchaProblem(captcha)}
            onClick={() => void save()}
          >
            Save
          </Button>
        </div>
      ) : null}
    </>
  );
}

function Row({
  label,
  hint,
  children,
  extra,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  extra?: ReactNode;
}) {
  return (
    <div className="frow">
      <div className="fl2">
        <b>{label}</b>
        {hint ? <small>{hint}</small> : null}
      </div>
      <div className="ctl">{children}</div>
      {extra}
    </div>
  );
}

function Control({
  f,
  value,
  onChange,
  ro,
}: {
  f: FieldDef;
  value: unknown;
  onChange: (v: unknown) => void;
  ro: boolean;
}) {
  if (f.kind === 'rate') {
    const v = (value ?? { hits: 0, window_seconds: 60 }) as { hits: number; window_seconds: number };
    const num = (t: string) => Number(t.replace(/\D/g, '') || 0);
    return (
      <>
        <div className="ig2" style={{ flex: '0 0 130px' }}>
          <input
            aria-label={`${f.label}: tries`}
            inputMode="numeric"
            disabled={ro}
            value={String(v.hits)}
            onChange={(e) => onChange({ ...v, hits: num(e.target.value) })}
          />
          <span>tries</span>
        </div>
        <div className="ig2" style={{ flex: '0 0 130px' }}>
          <input
            aria-label={`${f.label}: per seconds`}
            inputMode="numeric"
            disabled={ro}
            value={String(v.window_seconds)}
            onChange={(e) => onChange({ ...v, window_seconds: num(e.target.value) })}
          />
          <span>sec</span>
        </div>
      </>
    );
  }
  if (f.kind === 'list' || f.kind === 'code')
    return <TextArea f={f} value={value} onChange={onChange} ro={ro} />;
  if (f.kind === 'multi') {
    const cur = new Set((value as string[] | null) ?? []);
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px' }}>
        {f.options.map((o) => (
          <span key={o.value} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Checkbox
              label={o.label}
              checked={cur.has(o.value)}
              disabled={ro}
              onChange={(on) => {
                const n = new Set(cur);
                if (on) n.add(o.value);
                else n.delete(o.value);
                onChange(f.options.map((x) => x.value).filter((x) => n.has(x)));
              }}
            />
            <span aria-hidden="true">{o.label}</span>
          </span>
        ))}
      </div>
    );
  }
  if (f.kind === 'trash') {
    const v = (value ?? { retention: 0, usage_threshold: 0 }) as {
      retention: number;
      usage_threshold: number;
    };
    const num = (t: string) => Number(t.replace(/\D/g, '') || 0);
    return (
      <>
        <div className="ig2" style={{ flex: '0 0 130px' }}>
          <input
            aria-label={`${f.label}: days`}
            inputMode="numeric"
            disabled={ro}
            value={String(Math.round(v.retention / 86_400))}
            onChange={(e) => onChange({ ...v, retention: num(e.target.value) * 86_400 })}
          />
          <span>days</span>
        </div>
        <div className="ig2" style={{ flex: '0 0 130px' }}>
          <input
            aria-label={`${f.label}: disk full at`}
            inputMode="numeric"
            disabled={ro}
            value={String(v.usage_threshold)}
            onChange={(e) => onChange({ ...v, usage_threshold: Math.min(100, num(e.target.value)) })}
          />
          <span>%</span>
        </div>
      </>
    );
  }
  if (f.kind === 'secret')
    return (
      <Secret
        label={f.label}
        isSet={typeof value === 'string' && value !== ''}
        onReplace={(v) => onChange(v)}
        onRemove={() => onChange(null)}
        ro={ro}
      />
    );
  if (f.kind === 'switch')
    return <Switch label={f.label} checked={!!value} disabled={ro} onChange={onChange} />;
  if (f.kind === 'choice')
    return (
      <ToggleGroup
        label={f.label}
        outline
        value={String(value ?? '')}
        onChange={(v) => !ro && onChange(v)}
        options={f.options}
      />
    );
  if (f.kind === 'select')
    return (
      <Select
        label={f.label}
        value={String(value ?? '')}
        onChange={onChange}
        options={f.options}
        disabled={ro}
      />
    );
  if (f.kind === 'number') {
    const scale = f.scale ?? 1;
    const shown = typeof value === 'number' ? String(Math.round(value / scale)) : '';
    return (
      <div className="ig2" style={{ flex: '0 0 160px' }}>
        <input
          aria-label={f.label}
          inputMode="numeric"
          disabled={ro}
          value={shown}
          placeholder={f.nullable ? 'No limit' : undefined}
          onChange={(e) => {
            const n = e.target.value.replace(/\D/g, '');
            onChange(n === '' ? (f.nullable ? null : 0) : Number(n) * scale);
          }}
        />
        {f.unit ? <span>{f.unit}</span> : null}
      </div>
    );
  }
  return (
    <Input
      aria-label={f.label}
      mono={f.mono}
      placeholder={f.placeholder}
      disabled={ro}
      value={String(value ?? '')}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

const lines = (t: string) =>
  t
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

/** A list (one per line) or a code block; the text is kept as typed so blank lines and newlines survive. */
function TextArea({
  f,
  value,
  onChange,
  ro,
}: {
  f: Extract<FieldDef, { kind: 'list' | 'code' }>;
  value: unknown;
  onChange: (v: unknown) => void;
  ro: boolean;
}) {
  const outer = f.kind === 'list' ? ((value as string[] | null) ?? []).join('\n') : String(value ?? '');
  const [text, setText] = useState(outer);
  // what this field last reported; anything else (Discard, a fresh load) replaces the text
  const [sent, setSent] = useState(outer);
  if (outer !== sent) {
    setSent(outer);
    setText(outer);
  }
  return (
    <textarea
      className="inp mono"
      aria-label={f.label}
      rows={f.kind === 'code' ? 6 : 3}
      disabled={ro}
      spellCheck={false}
      placeholder={'placeholder' in f ? f.placeholder : undefined}
      style={{ width: '100%', height: 'auto', padding: 10, fontSize: 12.5, resize: 'vertical' }}
      value={text}
      onChange={(e) => {
        const v = f.kind === 'list' ? lines(e.target.value) : e.target.value;
        setText(e.target.value);
        setSent(Array.isArray(v) ? v.join('\n') : v);
        onChange(v);
      }}
    />
  );
}

/** A write-only secret (`.secret`): Set / Not set, Replace opens a masked field, Remove clears it on Save. */
function Secret({
  label,
  isSet,
  onReplace,
  onRemove,
  ro,
}: {
  label: string;
  isSet: boolean;
  onReplace: (v: string) => void;
  onRemove?: () => void;
  ro: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState('');
  return (
    <div className="secret">
      <span className="st">
        {isSet ? <Icon name="check" size={13} /> : null}
        {isSet ? 'Set' : 'Not set'}
      </span>
      {ro ? null : (
        <>
          <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
            {isSet ? 'Replace' : 'Set'}
          </Button>
          {isSet && onRemove ? (
            <Button variant="ghost" size="sm" onClick={onRemove} style={{ color: 'var(--bad)' }}>
              Remove
            </Button>
          ) : null}
        </>
      )}
      <RichDialog
        open={open}
        onOpenChange={(o) => {
          if (!o) setV('');
          setOpen(o);
        }}
        size="sm"
        icon="key"
        title={`${isSet ? 'Replace' : 'Set'} ${label.toLowerCase()}`}
        description="Stored encrypted and never shown again."
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              disabled={!v}
              onClick={() => {
                onReplace(v);
                setV('');
                setOpen(false);
              }}
            >
              Use it
            </Button>
          </>
        }
      >
        <Field label={label} hint="Saved with the rest when you press Save.">
          {({ id }) => (
            <Input
              id={id}
              type="password"
              autoComplete="new-password"
              value={v}
              onChange={(e) => setV(e.target.value)}
            />
          )}
        </Field>
      </RichDialog>
    </div>
  );
}

function EmailCard({
  saved,
  draft,
  onChange,
  ro,
}: {
  saved: Obj;
  draft: Obj | null;
  onChange: (m: Obj | null) => void;
  ro: boolean;
}) {
  const me = useAccount().data;
  const m = draft ?? saved;
  const smtp = m.type === 'smtp';
  const [testing, setTesting] = useState(false);
  // every edit starts from the saved object, so the stored password goes back unchanged unless replaced
  const edit = (patch: Obj) => {
    const n = { ...m, ...patch };
    onChange(JSON.stringify(n) === JSON.stringify(saved) ? null : n);
  };
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>Email</h3>
          <small>Used for password resets, verification and sign-in codes.</small>
        </div>
        {saved.type !== 'none' ? (
          <Button
            variant="outline"
            size="sm"
            icon="at"
            busy={testing}
            disabled={!!draft}
            onClick={async () => {
              setTesting(true);
              try {
                await unwrap(api.POST('/api/admin/system/email/test', { body: { email: me?.email ?? '' } }));
                toast({ title: 'Test email sent', description: `To ${me?.email}.`, tone: 'ok' });
              } catch (e) {
                toast({ title: 'The test email failed', description: (e as Error).message, tone: 'error' });
              } finally {
                setTesting(false);
              }
            }}
          >
            Send test
          </Button>
        ) : null}
      </div>
      <Row label="Mode" hint={smtp ? 'SMTP sends through your own mail server.' : 'No email is sent.'}>
        <Select
          label="Mode"
          disabled={ro}
          value={String(m.type)}
          onChange={(v) =>
            onChange(
              v === saved.type
                ? null
                : v === 'smtp'
                  ? {
                      type: 'smtp',
                      host: '',
                      port: 587,
                      tls_mode: 'start_tls',
                      username: null,
                      password: null,
                      from_address: '',
                      from_name: null,
                      skip_cert_validation: false,
                    }
                  : { type: v },
            )
          }
          options={[
            { value: 'none', label: 'Off' },
            { value: 'smtp', label: 'SMTP' },
            ...(m.type !== 'none' && m.type !== 'smtp'
              ? [{ value: String(m.type), label: String(m.type) }]
              : []),
          ]}
        />
      </Row>
      {smtp ? (
        <>
          <Row label="Host and port">
            <Input
              aria-label="Host"
              mono
              disabled={ro}
              value={String(m.host ?? '')}
              onChange={(e) => edit({ host: e.target.value })}
            />
            <div className="ig2" style={{ flex: '0 0 96px' }}>
              <input
                aria-label="Port"
                inputMode="numeric"
                disabled={ro}
                value={String(m.port ?? '')}
                onChange={(e) => edit({ port: Number(e.target.value.replace(/\D/g, '') || 0) })}
              />
            </div>
          </Row>
          <Row label="Encryption">
            <ToggleGroup
              label="Encryption"
              outline
              value={String(m.tls_mode ?? 'start_tls')}
              onChange={(v) => !ro && edit({ tls_mode: v })}
              options={[
                { value: 'none', label: 'None' },
                { value: 'start_tls', label: 'STARTTLS' },
                { value: 'implicit_tls', label: 'Implicit TLS' },
              ]}
            />
          </Row>
          <Row label="Username">
            <Input
              aria-label="Username"
              disabled={ro}
              value={String(m.username ?? '')}
              onChange={(e) => edit({ username: e.target.value || null })}
            />
          </Row>
          <Row label="Password" hint="Stored encrypted. Never shown again.">
            <Secret
              label="SMTP password"
              isSet={!!m.password}
              ro={ro}
              onReplace={(v) => edit({ password: v })}
              onRemove={() => edit({ password: null })}
            />
          </Row>
          <Row label="From" hint="Name and address people see.">
            <Input
              aria-label="From"
              placeholder="H0rizon <no-reply@example.com>"
              disabled={ro}
              value={m.from_name ? `${m.from_name} <${m.from_address ?? ''}>` : String(m.from_address ?? '')}
              onChange={(e) => edit(parseFrom(e.target.value))}
            />
          </Row>
        </>
      ) : null}
    </div>
  );
}

/** Where the panel keeps assets (StorageDriver): a folder on the panel host or an S3 bucket. The S3 secret key is
 *  write-only: the saved object goes back unchanged unless it is replaced (the GET returns it in clear, PITFALLS).
 *  Changing the driver does not move files already uploaded [Verified: backend settings.rs replaces the value]. */
function StorageCard({
  saved,
  draft,
  onChange,
  ro,
}: {
  saved: Obj;
  draft: Obj | null;
  onChange: (m: Obj | null) => void;
  ro: boolean;
}) {
  const m = draft ?? saved;
  const s3 = m.type === 's3';
  const edit = (patch: Obj) => {
    const n = { ...m, ...patch };
    onChange(JSON.stringify(n) === JSON.stringify(saved) ? null : n);
  };
  const text = (key: string, label: string, hint?: string, placeholder?: string) => (
    <Row label={label} hint={hint}>
      <Input
        aria-label={label}
        mono
        disabled={ro}
        placeholder={placeholder}
        value={String(m[key] ?? '')}
        onChange={(e) => edit({ [key]: e.target.value })}
      />
    </Row>
  );
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>Storage</h3>
          <small>Where uploaded assets, like logos and email images, are kept.</small>
        </div>
      </div>
      <Row
        label="Keep files"
        hint={
          draft && draft.type !== saved.type
            ? 'Files already uploaded stay where they are; move them yourself.'
            : undefined
        }
      >
        <ToggleGroup
          label="Keep files"
          outline
          value={String(m.type)}
          onChange={(v) =>
            !ro &&
            onChange(
              v === saved.type
                ? null
                : v === 's3'
                  ? {
                      type: 's3',
                      public_url: '',
                      access_key: '',
                      secret_key: '',
                      bucket: '',
                      region: 'us-east-1',
                      endpoint: '',
                      path_style: false,
                    }
                  : { type: 'filesystem', path: '' },
            )
          }
          options={[
            { value: 'filesystem', label: 'On the panel' },
            { value: 's3', label: 'S3 storage' },
          ]}
        />
      </Row>
      {s3 ? (
        <>
          {text('endpoint', 'Endpoint', 'The S3 API address.', 'https://s3.eu-central-1.amazonaws.com')}
          {text('bucket', 'Bucket')}
          {text('region', 'Region')}
          {text(
            'public_url',
            'Public address',
            'Where people download the files from.',
            'https://cdn.example.com',
          )}
          {text('access_key', 'Access key')}
          <Row label="Secret key" hint="Stored encrypted. Never shown again.">
            <Secret
              label="S3 secret key"
              isSet={!!m.secret_key}
              ro={ro}
              onReplace={(v) => edit({ secret_key: v })}
            />
          </Row>
          <Row label="Path-style addresses" hint="Turn on for MinIO and most self-hosted S3.">
            <Switch
              label="Path-style addresses"
              checked={!!m.path_style}
              disabled={ro}
              onChange={(path_style) => edit({ path_style })}
            />
          </Row>
        </>
      ) : (
        text('path', 'Folder', 'On the panel’s host.', '/var/lib/calagopus/storage')
      )}
    </div>
  );
}

/** One "Name <address>" field (the preview's) for Calagopus' two: from_name and from_address. */
export function parseFrom(v: string): { from_name: string | null; from_address: string } {
  const m = /^(.*?)\s*<([^>]*)>$/.exec(v);
  return m?.[1] ? { from_name: m[1], from_address: m[2] ?? '' } : { from_name: null, from_address: v };
}

/** Calagopus CaptchaProvider (shared/src/settings/mod.rs, serde tag "type"): each provider's fields, blank. */
export const CAPTCHA: Record<string, { label: string; hint: string; blank: Obj }> = {
  none: {
    label: 'Off',
    hint: 'Anyone can try to sign in or sign up without a check.',
    blank: { type: 'none' },
  },
  turnstile: {
    label: 'Cloudflare Turnstile',
    hint: 'Free and invisible for most people. Keys from the Turnstile dashboard.',
    blank: { type: 'turnstile', site_key: '', secret_key: '' },
  },
  recaptcha: {
    label: 'Google reCAPTCHA',
    hint: 'v2 shows the “I’m not a robot” box; v3 is invisible and scores each visit.',
    blank: { type: 'recaptcha', v3: false, threshold: 0.5, site_key: '', secret_key: '' },
  },
  hcaptcha: {
    label: 'hCaptcha',
    hint: 'A checkbox with picture puzzles when it’s unsure. Keys from the hCaptcha dashboard.',
    blank: { type: 'hcaptcha', site_key: '', secret_key: '' },
  },
  friendly_captcha: {
    label: 'Friendly Captcha',
    hint: 'No puzzles: the browser solves a small task. Site key and API key from Friendly Captcha.',
    blank: { type: 'friendly_captcha', site_key: '', api_key: '' },
  },
  cap: {
    label: 'Cap (self-hosted)',
    hint: 'Your own Cap server, no third party. Site key and secret from its dashboard.',
    blank: { type: 'cap', api_url: '', site_key: '', secret_key: '' },
  },
};

/** What Calagopus would refuse on save (its garde rules), or null. Keys are 1–255 characters. */
export function captchaProblem(c: Obj): string | null {
  const str = (k: string) => (typeof c[k] === 'string' ? (c[k] as string) : '');
  const t = String(c.type);
  if (t === 'none') return null;
  if (!CAPTCHA[t]) return null; // a provider newer than this page: sent back as it was
  const secret = t === 'friendly_captcha' ? 'api_key' : 'secret_key';
  for (const k of ['site_key', secret, ...(t === 'cap' ? ['api_url'] : [])]) {
    const v = str(k);
    if (!v) return 'Fill in every key.';
    if (v.length > 255) return 'Keys can be 255 characters at most.';
  }
  if (t === 'recaptcha') {
    const n = Number(c.threshold);
    if (!(n >= 0 && n <= 1)) return 'The score must be between 0 and 1.';
  }
  if (t === 'cap') {
    if (!/^[a-zA-Z0-9_-]+$/.test(str('site_key'))) return 'A Cap site key is letters, digits, - and _.';
    const u = str('api_url');
    let url: URL | null = null;
    try {
      url = new URL(u);
    } catch {
      url = null;
    }
    if (!url || !/^https?:$/.test(url.protocol) || u.trim() !== u)
      return 'The Cap address must be an http or https address.';
    // Rust's Url keeps an empty "?" or "#" (Some("")), which Calagopus refuses; JS drops them, so look at the text too
    if (url.username || url.password || /[?#]/.test(u))
      return 'The Cap address can’t have a login, ? or # in it.';
  }
  return null;
}

const THRESHOLDS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];

function CaptchaCard({
  saved,
  draft,
  onChange,
  ro,
}: {
  saved: Obj;
  draft: Obj | null;
  onChange: (m: Obj | null) => void;
  ro: boolean;
}) {
  const c = draft ?? saved;
  const t = String(c.type);
  const edit = (patch: Obj) => {
    const n = { ...c, ...patch };
    onChange(JSON.stringify(n) === JSON.stringify(saved) ? null : n);
  };
  const problem = draft ? captchaProblem(draft) : null;
  const key = (k: string, label: string, hint: string) => (
    <Row label={label} hint={hint}>
      <Input
        aria-label={label}
        mono
        disabled={ro}
        value={String(c[k] ?? '')}
        onChange={(e) => edit({ [k]: e.target.value })}
      />
    </Row>
  );
  const secret = (k: string, label: string) => (
    <Row label={label} hint="Stored encrypted. Never shown again.">
      <Secret label={label} isSet={!!c[k]} ro={ro} onReplace={(v) => edit({ [k]: v })} />
    </Row>
  );
  const threshold = Number(c.threshold ?? 0.5);
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>Captcha</h3>
          <small>Stops bots on sign-up, sign-in, password reset and inviting users to a server.</small>
        </div>
      </div>
      <Row label="Provider" hint={CAPTCHA[t]?.hint}>
        <Select
          label="Provider"
          disabled={ro}
          value={t}
          onChange={(v) => onChange(v === saved.type ? null : { ...(CAPTCHA[v]?.blank ?? { type: v }) })}
          options={[
            ...Object.entries(CAPTCHA).map(([value, p]) => ({ value, label: p.label })),
            ...(CAPTCHA[t] ? [] : [{ value: t, label: t }]),
          ]}
        />
      </Row>
      {t === 'recaptcha' ? (
        <>
          <Row label="Invisible (v3)" hint="Use v3 keys for this; v2 keys only work with it off.">
            <Switch label="Invisible (v3)" checked={!!c.v3} disabled={ro} onChange={(v3) => edit({ v3 })} />
          </Row>
          {c.v3 ? (
            <Row
              label="Lowest score let in"
              hint="reCAPTCHA scores each visit from 0 (a bot) to 1 (a person). Lower lets more through."
            >
              <Select
                label="Lowest score let in"
                disabled={ro}
                value={String(threshold)}
                onChange={(v) => edit({ threshold: Number(v) })}
                options={[...new Set([...THRESHOLDS, threshold])]
                  .sort((a, b) => a - b)
                  .map((n) => ({
                    value: String(n),
                    label: n === 0.5 ? '0.5 (Google’s default)' : String(n),
                  }))}
              />
            </Row>
          ) : null}
        </>
      ) : null}
      {t === 'cap'
        ? key('api_url', 'Cap address', 'Where your Cap server answers, like https://cap.example.com.')
        : null}
      {CAPTCHA[t] && t !== 'none' ? (
        <>
          {key('site_key', 'Site key', 'Public: it’s sent to every visitor’s browser.')}
          {t === 'friendly_captcha' ? secret('api_key', 'API key') : secret('secret_key', 'Secret key')}
        </>
      ) : null}
      {problem ? (
        <span className="hint" role="alert" style={{ color: 'var(--bad)' }}>
          {problem}
        </span>
      ) : null}
    </div>
  );
}
