import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import type { ApiServer } from '@/lib/api/types';
import { can } from '@/lib/permissions';
import { cronError, defaultTrigger, type Schedule, type Trigger } from '@/lib/schedules/model';
import { toast, toastError } from '@/stores/toast';
import { errMsg, schedKey, scheduleApi } from './api';
import { ScheduleSwitch, TriggerEditor } from './fields';

export function triggerError(t: Trigger): string | null {
  if (t.type === 'cron') return cronError(t.schedule);
  if (t.type === 'schedule_completion' && !t.schedule) return 'Pick the schedule to watch.';
  if (t.type === 'console_line' && !t.contains.trim()) return 'Enter the text to look for.';
  if (t.type === 'console_line' && t.output_into && !t.output_into.variable)
    return 'Name the variable or clear it.';
  return null;
}

/** Create (no `schedule`) or edit name / enabled / triggers. Changing a trigger's type resets its fields (docs). */
export function ScheduleForm({
  server,
  schedule,
  schedules,
  onCancel,
  onSaved,
}: {
  server: ApiServer;
  schedule?: Schedule;
  schedules: { uuid: string; name: string }[];
  onCancel: () => void;
  onSaved: (s: Schedule) => void;
}) {
  const id = server.uuid;
  const qc = useQueryClient();
  const [name, setName] = useState(schedule?.name ?? '');
  const [enabled, setEnabled] = useState(schedule?.enabled ?? true);
  const [triggers, setTriggers] = useState<Trigger[]>(
    (schedule?.triggers as Trigger[]) ?? [defaultTrigger('cron')],
  );
  const errs = triggers.map(triggerError);
  const nameErr = !name.trim() ? 'A name is required.' : name.length > 255 ? 'At most 255 characters.' : null;
  const save = useMutation({
    mutationFn: async () => {
      const body = { name: name.trim(), enabled, triggers };
      if (schedule) {
        await scheduleApi.patch(id, schedule.uuid, body);
        return { ...schedule, ...body };
      }
      return scheduleApi.create(id, { ...body, condition: { type: 'none' } });
    },
    onSuccess: (s) => {
      toast(schedule ? 'Schedule saved' : 'Schedule created. Add its steps next.');
      void qc.invalidateQueries({ queryKey: schedKey(id) });
      onSaved(s as Schedule);
    },
    onError: (e) => toastError(errMsg(e, 'Saving the schedule failed')),
  });
  const others = schedules.filter((s) => s.uuid !== schedule?.uuid);

  return (
    <section className="card" aria-label={schedule ? 'Edit schedule' : 'Create schedule'}>
      <h3 style={{ marginTop: 0 }}>{schedule ? 'Edit schedule' : 'Create schedule'}</h3>
      <div className="lst">
        <div className="lr">
          <div className="grow">
            <b>Schedule name</b>
            {nameErr && name ? <span className="bad">{nameErr}</span> : null}
          </div>
          <input
            className="inp prin"
            style={{ width: 280, textAlign: 'left' }}
            aria-label="Schedule name"
            value={name}
            maxLength={255}
            placeholder="Nightly restart"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="lr">
          <div className="grow">
            <b>Enabled</b>
            <small>A disabled schedule ignores its triggers and can't be run by hand.</small>
          </div>
          <ScheduleSwitch on={enabled} label="Enabled" onChange={setEnabled} />
        </div>
      </div>

      <h3 className="sec2">Triggers</h3>
      <p className="mute" style={{ marginTop: 0 }}>
        The schedule runs whenever any one of these fires. With none, it only runs when started by hand.
      </p>
      <div className="lst">
        {triggers.map((t, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: triggers have no ids; positional editor
          <div key={i} className="lr" style={{ alignItems: 'flex-start' }}>
            <TriggerEditor
              value={t}
              schedules={others}
              timezone={server.timezone || 'UTC'}
              canReadConsole={can(server, 'control.read-console')}
              onChange={(nt) => setTriggers(triggers.map((x, j) => (j === i ? nt : x)))}
            />
            {errs[i] ? <span className="bad">{errs[i]}</span> : null}
            <button
              type="button"
              className="ib"
              aria-label={`Remove trigger ${i + 1}`}
              onClick={() => setTriggers(triggers.filter((_, j) => j !== i))}
            >
              <Icon name="trash" size={14} />
            </button>
          </div>
        ))}
      </div>
      <div className="hdr" style={{ marginTop: 8 }}>
        <button
          type="button"
          className="pbtn ol"
          onClick={() => setTriggers([...triggers, defaultTrigger('cron')])}
        >
          <Icon name="plus" size={14} /> Add trigger
        </button>
        <span className="grow" />
        <button type="button" className="pbtn ol" disabled={save.isPending} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="pbtn wh"
          disabled={!!nameErr || errs.some(Boolean) || save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? 'Saving…' : schedule ? 'Save' : 'Create'}
        </button>
      </div>
    </section>
  );
}
