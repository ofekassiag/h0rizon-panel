import { useState } from 'react';
import { Icon, type IconName } from '@/components/ui/Icon';
import { ICONS } from '@/components/ui/icons';
import { Menu } from '@/components/ui/Menu';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatusChip } from '@/components/ui/Status';
import { toast } from '@/stores/toast';
import { useUi } from '@/stores/ui';

/** Dev-only component gallery (/__ds) for visual review in both themes. */
export function DsGallery() {
  const { theme, toggleTheme } = useUi();
  const [on, setOn] = useState(true);
  const [seg, setSeg] = useState('Survival');
  return (
    <div className="page">
      <div className="wrap">
        <div className="hdr">
          <div>
            <h2>Design system</h2>
            <p className="mute">Components rendered from design/Panel_Design_System.html tokens.</p>
          </div>
          <button type="button" className="pbtn wh" onClick={toggleTheme}>
            Theme: {theme}
          </button>
        </div>
        <div className="card hdr">
          <button type="button" className="pbtn">
            Default
          </button>
          <button type="button" className="pbtn wh">
            White primary
          </button>
          <button type="button" className="pbtn pri">
            Accent
          </button>
          <button type="button" className="pbtn ol">
            Outline
          </button>
          <button type="button" className="pbtn ol dng">
            Danger
          </button>
          <button type="button" className="pbtn" disabled>
            Disabled
          </button>
          <button type="button" className="ib" aria-label="More">
            <Icon name="dots" />
          </button>
          <button type="button" className="pbtn ol" onClick={() => toast('Hello from the toast')}>
            Toast
          </button>
          <Menu
            label="Demo"
            trigger={(p) => (
              <button type="button" className="pbtn ol dd" {...p}>
                Menu <Icon name="chev" size={14} />
              </button>
            )}
            entries={[
              { type: 'label', label: 'Power' },
              { type: 'item', label: 'Start', icon: 'play', onSelect: () => toast('Start') },
              {
                type: 'item',
                label: 'Restart',
                icon: 'refresh',
                hint: <kbd>R</kbd>,
                onSelect: () => toast('Restart'),
              },
              { type: 'sep' },
              { type: 'item', label: 'Delete', icon: 'trash', danger: true, onSelect: () => toast('Delete') },
            ]}
          />
        </div>
        <div className="card hdr">
          <StatusChip info={{ tone: 'running', label: 'Running' }} />
          <StatusChip info={{ tone: 'starting', label: 'Starting' }} />
          <StatusChip info={{ tone: 'stopping', label: 'Stopping' }} />
          <StatusChip info={{ tone: 'error', label: 'Error' }} />
          <StatusChip info={{ tone: 'idle', label: 'Offline' }} />
          <button type="button" role="switch" aria-checked={on} className="swb" onClick={() => setOn(!on)}>
            <span className={on ? 'sw on' : 'sw'}>
              <i />
            </span>{' '}
            Switch
          </button>
          <div className="seg" role="radiogroup" aria-label="Game mode">
            {['Survival', 'Creative', 'Adventure'].map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={seg === m}
                className={seg === m ? 'on' : ''}
                onClick={() => setSeg(m)}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        <div className="stats">
          {['CPU', 'Memory', 'Disk', 'Network'].map((k, i) => (
            <div key={k} className="card stat">
              <small>{k}</small>
              <b>{(i + 1) * 17}%</b>
              <div className="bar">
                <i style={{ width: `${(i + 1) * 17}%` }} />
              </div>
            </div>
          ))}
        </div>
        <div className="lst">
          <div className="lr">
            <span className="rad on" />
            <div className="grow">
              <b>Paper</b>
              <small>High-performance Spigot fork</small>
            </div>
            <span className="chip">Recommended</span>
          </div>
          <div className="lr">
            <span className="rad" />
            <div className="grow">
              <b>Fabric</b>
              <small>Lightweight mod loader</small>
            </div>
          </div>
        </div>
        <div className="term">
          <div className="m">[12:00:01 INFO] Starting minecraft server version 1.21.4</div>
          <div className="w">[12:00:04 WARN] Can't keep up! Is the server overloaded?</div>
          <div className="e">[12:00:05 ERROR] Could not load plugin.yml</div>
        </div>
        <div className="f card">
          <label htmlFor="ds-in">Field</label>
          <input id="ds-in" placeholder="Placeholder" />
          <span className="bad">Inline error message</span>
        </div>
        <div className="card">
          <Skeleton w="60%" h={14} />
          <div style={{ height: 8 }} />
          <Skeleton h={40} r={10} />
        </div>
        <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          {(Object.keys(ICONS) as IconName[]).map((n) => (
            <span
              key={n}
              className="cap"
              style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', width: 64 }}
            >
              <Icon name={n} size={20} />
              {n}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
