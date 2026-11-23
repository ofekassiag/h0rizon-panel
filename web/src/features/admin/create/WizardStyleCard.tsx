// Admin › Settings › Wizards: which software step the Create-server wizard shows (panel-wide, saved by the H0rizon
// extension). The card itself is design-system UI like the rest of Settings; only the wizard uses shadcn.
import { canAdmin } from '@h0/core/permissions';
import { ToggleGroup, toast } from '@h0/ds';
import { useState } from 'react';
import { useSaveWizardStyle, useWizardSetting, WIZARD_STYLES, type WizardStyle } from './wizardStyle';

export function WizardStyleCard() {
  const q = useWizardSetting();
  const save = useSaveWizardStyle();
  const [busy, setBusy] = useState(false);
  const ro = !canAdmin('settings.update');
  const cur = q.data ?? 'sentence';
  const line = WIZARD_STYLES.find((s) => s.id === cur)?.line;
  return (
    <div className="acard">
      <div className="acard-h">
        <div className="grow">
          <h3>Create server</h3>
          <small>
            How the software step of Admin › All servers › New server looks. The same for every admin.
          </small>
        </div>
      </div>
      <div className="frow">
        <div className="fl2">
          <b>Software step</b>
          <small>
            {q.data === null
              ? 'Needs the H0rizon extension 1.3 (deploy pending): Sentence until then.'
              : line}
          </small>
        </div>
        <div className="ctl">
          <ToggleGroup<WizardStyle>
            label="Software step"
            value={cur}
            options={WIZARD_STYLES.map((s) => ({
              value: s.id,
              label: s.name,
              disabled: ro || busy || !q.data,
            }))}
            onChange={async (v) => {
              if (v === cur) return;
              setBusy(true);
              try {
                await save(v);
                toast({
                  title: `New servers use the ${WIZARD_STYLES.find((s) => s.id === v)?.name} software step`,
                  tone: 'ok',
                });
              } catch (e) {
                toast({ title: 'Couldn’t save it', description: (e as Error).message, tone: 'error' });
              } finally {
                setBusy(false);
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}
