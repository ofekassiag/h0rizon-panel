// The /ds gallery: every primitive in its states, for visual checks against the artifact's previews and for axe.
// Theme switching is part of it so one screenshot run covers Dark, Light and Charcoal.
import { useState } from 'react';
import { Button, Chip, Icon, IconButton, Kbd, Spinner, Tile } from './components/basics';
import {
  Alert,
  EmptyState,
  ProgressBar,
  Skeleton,
  TabPanel,
  Tabs,
  Tooltip,
  toast,
} from './components/feedback';
import {
  Checkbox,
  CheckField,
  Field,
  Input,
  SearchPill,
  Segmented,
  Switch,
  SwitchRow,
  ToggleGroup,
} from './components/forms';
import { ConfirmDialog, Menu, RichDialog, Select } from './components/overlays';
import { ThemePicker } from './components/ThemePicker';
import { ICONS, type IconName } from './icons';

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{title}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function Gallery() {
  const [cb, setCb] = useState(true);
  const [sw, setSw] = useState(false);
  const [seg, setSeg] = useState('4');
  const [rng, setRng] = useState('24h');
  const [tab, setTab] = useState('basic');
  const [sel, setSel] = useState('paper');
  const [name, setName] = useState('survival smp');
  const [rich, setRich] = useState(false);
  const [del, setDel] = useState(false);
  const bad = /\s/.test(name);
  return (
    <div
      className="pv"
      style={{ display: 'flex', flexDirection: 'column', gap: 28, padding: 24, maxWidth: 1100 }}
    >
      <h1 className="h0-sr">Design system gallery</h1>
      <section aria-labelledby="g-theme">
        <h2 id="g-theme">Theme</h2>
        <ThemePicker />
      </section>

      <section aria-labelledby="g-actions">
        <h2 id="g-actions">Actions</h2>
        <dl className="vmx">
          <Row title="Main">
            <Button variant="primary">Create server</Button>
            <Button variant="accent" icon="play">
              Start
            </Button>
            <Button icon="refresh">Restart</Button>
            <Button variant="outline" icon="plus">
              Add world
            </Button>
            <Button variant="ghost">Skip</Button>
            <Button variant="link">View logs</Button>
          </Row>
          <Row title="Destructive">
            <Button variant="danger-outline" icon="trash" onClick={() => setDel(true)}>
              Delete…
            </Button>
          </Row>
          <Row title="Size">
            <Button variant="outline" size="sm">
              Small · 28
            </Button>
            <Button variant="outline">Default · 32</Button>
            <Button variant="outline" size="lg">
              Large · 36
            </Button>
          </Row>
          <Row title="Busy and disabled">
            <Button variant="accent" busy>
              Installing…
            </Button>
            <Button variant="primary" disabled>
              Continue
            </Button>
            <Button variant="outline" kbd={['Ctrl', 'K']} icon="search">
              Search
            </Button>
          </Row>
          <Row title="Icon buttons">
            <IconButton icon="copy" label="Copy address" />
            <IconButton icon="edit" label="Edit" variant="outline" />
            <IconButton icon="download" label="Download" variant="soft" />
            <IconButton icon="play" label="Start" variant="accent" />
            <IconButton icon="trash" label="Delete" variant="danger" />
            <Tooltip
              text={
                <>
                  Restart <Kbd keys={['Ctrl', 'R']} />
                </>
              }
            >
              <IconButton icon="refresh" label="Restart" variant="outline" />
            </Tooltip>
            <Menu
              trigger={<IconButton icon="dots" label="More" variant="outline" />}
              items={[
                {
                  label: 'Save log',
                  icon: 'download',
                  shortcut: ['Ctrl', 'S'],
                  onSelect: () => toast({ title: 'Saved latest.log', tone: 'ok' }),
                },
                { label: 'Pop out', icon: 'out', onSelect: () => {} },
                { kind: 'separator' },
                { label: 'Kill', icon: 'stop', danger: true, onSelect: () => {} },
              ]}
            />
          </Row>
        </dl>
      </section>

      <section aria-labelledby="g-status">
        <h2 id="g-status">Status</h2>
        <div className="ex">
          <Chip tone="running">Running</Chip>
          <Chip tone="starting">Starting</Chip>
          <Chip tone="idle">Offline</Chip>
          <Chip tone="error">Crashed</Chip>
          <Chip>Paper 1.21.4</Chip>
          <Kbd keys={['Ctrl', 'K']} />
          <Spinner size={16} />
          <Tile name="survival-smp" hue={126} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 620, marginTop: 12 }}>
          <Alert
            tone="info"
            title="Paper 1.21.4 build 232 is out"
            action={<Button variant="outline">Update</Button>}
          >
            Fixes a chunk-loading crash. Restart to update.
          </Alert>
          <Alert tone="warn" title="Memory is at 92 %">
            The server may lag or crash when more players join.
          </Alert>
          <Alert tone="error" title="The server crashed on start">
            Two plugins failed to load.
          </Alert>
          <ProgressBar
            value={62}
            title="Downloading Paper 1.21.4"
            detail="62 % · 18 s left"
            hint="30 of 48 MB"
          />
          <ProgressBar title="Reading the instance" detail="Checking files…" />
          <div className="ex">
            <Skeleton w={200} h={18} />
            <Skeleton w={120} h={12} />
          </div>
        </div>
      </section>

      <section aria-labelledby="g-forms">
        <h2 id="g-forms">Forms</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 520 }}>
          <Field
            label="Server name"
            error={bad ? 'No spaces. Try survival-smp' : undefined}
            ok={bad ? undefined : 'Name is free'}
          >
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                invalid={invalid}
                lead="box"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
          <Field label="Software" hint="Releases only">
            {({ id }) => (
              <Select
                id={id}
                value={sel}
                onChange={setSel}
                width="100%"
                options={[
                  { value: 'paper', label: 'Paper', aside: '1.21.4' },
                  { value: 'purpur', label: 'Purpur', aside: '1.21.4' },
                  { value: 'fabric', label: 'Fabric', aside: '0.16.9' },
                  { value: 'forge', label: 'Forge', aside: 'soon', disabled: true },
                ]}
              />
            )}
          </Field>
          <SearchPill label="Search plugins" hotkey="/" />
          <div className="ex">
            <Checkbox checked={cb} onChange={setCb} label="Accept" />
            <Switch checked={sw} onChange={setSw} label="Auto-start" />
            <Segmented
              label="Memory"
              value={seg}
              onChange={setSeg}
              options={[
                { value: '2', label: '2 GB' },
                { value: '4', label: '4 GB' },
                { value: '8', label: '8 GB' },
              ]}
            />
            <ToggleGroup
              label="Range"
              outline
              small
              value={rng}
              onChange={setRng}
              options={['1h', '24h', '7d', '30d'].map((v) => ({ value: v, label: v }))}
            />
          </div>
          <CheckField
            checked={cb}
            onChange={setCb}
            title="Accept the Minecraft EULA"
            description="Required to start the server."
          />
          <div className="lst">
            <SwitchRow
              title="Warn players"
              description="Chat message 5 and 1 minutes before"
              checked={sw}
              onChange={setSw}
            />
          </div>
        </div>
      </section>

      <section aria-labelledby="g-tabs">
        <h2 id="g-tabs">Tabs</h2>
        <Tabs
          label="Files view"
          value={tab}
          onChange={setTab}
          variant="pill"
          items={[
            { value: 'basic', label: 'Basic' },
            { value: 'advanced', label: 'Advanced' },
          ]}
        >
          <TabPanel value="basic">Basic view</TabPanel>
          <TabPanel value="advanced">Advanced view</TabPanel>
        </Tabs>
      </section>

      <section aria-labelledby="g-empty">
        <h2 id="g-empty">Empty states and dialogs</h2>
        <div className="ex" style={{ alignItems: 'stretch' }}>
          <EmptyState
            icon="shield"
            accent
            title="No backups yet"
            actions={
              <Button variant="primary" icon="plus" onClick={() => setRich(true)}>
                Create backup
              </Button>
            }
          >
            Backups you make, and nightly ones, show up here.
          </EmptyState>
        </div>
      </section>

      <section aria-labelledby="g-icons">
        <h2 id="g-icons">Icons</h2>
        <div className="ex" style={{ flexWrap: 'wrap' }}>
          {(Object.keys(ICONS) as IconName[]).map((n) => (
            <span key={n} title={n} style={{ display: 'inline-flex', color: 'var(--mute)' }}>
              <Icon name={n} size={20} label={n} />
            </span>
          ))}
        </div>
      </section>

      <RichDialog
        open={rich}
        onOpenChange={setRich}
        title="Create backup"
        description="A copy of every file on this server. Takes about a minute."
        footerStart="Uses 1 of 3 slots"
        footer={
          <>
            <Button variant="outline" size="lg" onClick={() => setRich(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              onClick={() => {
                setRich(false);
                toast({ title: 'Backup started', tone: 'working' });
              }}
            >
              Create backup
            </Button>
          </>
        }
      >
        <Field label="Name" hint="Letters, numbers, dashes.">
          {({ id, describedBy }) => (
            <Input id={id} aria-describedby={describedBy} defaultValue="before-1.21.4" />
          )}
        </Field>
      </RichDialog>
      <ConfirmDialog
        open={del}
        onOpenChange={setDel}
        tone="bad"
        title="Delete “forge-test”?"
        description="Removes the server for good."
        confirmLabel="Delete server"
        typeToConfirm="forge-test"
        onConfirm={() => setDel(false)}
      >
        <Alert tone="error" icon="trash" title="This can’t be undone">
          Download a backup first if you might want this world later.
        </Alert>
      </ConfirmDialog>
    </div>
  );
}
