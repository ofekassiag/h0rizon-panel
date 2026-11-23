// Which software step the Create-server wizard shows: one panel-wide choice in Admin › Settings › Wizards, kept by
// the H0rizon extension (h0_settings.create_wizard_style; GET/PUT /api/admin/h0rizon/settings/wizard, extension/README).
// Until the extension has the route (older backend) the wizard falls back to Sentence.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { h0json } from '../api';

export type WizardStyle = 'sentence' | 'map' | 'catalog';
export const WIZARD_STYLES: { id: WizardStyle; name: string; line: string }[] = [
  {
    id: 'sentence',
    name: 'Sentence',
    line: 'The choice reads as one sentence; each word opens its options. Narrow.',
  },
  {
    id: 'map',
    name: 'Map',
    line: 'Big type cards, versions on a timeline, a proxy drawn as a network. Wide.',
  },
  {
    id: 'catalog',
    name: 'Catalog',
    line: 'One search field over every software and preset, with a detail pane. Wide.',
  },
];
export const isWizardStyle = (v: unknown): v is WizardStyle =>
  v === 'sentence' || v === 'map' || v === 'catalog';

const URL_ = '/api/admin/h0rizon/settings/wizard';
export const wizardKey = ['admin', 'h0rizon', 'settings', 'wizard'] as const;

/** The saved style, or null when the extension doesn't have the setting yet. */
export function useWizardSetting() {
  return useQuery({
    queryKey: wizardKey,
    queryFn: () =>
      h0json<{ software_style?: unknown }>('GET', URL_)
        .then((d) => (isWizardStyle(d.software_style) ? d.software_style : 'sentence'))
        .catch(() => null),
    staleTime: 300_000,
    retry: false,
  });
}

export const useWizardStyle = (): WizardStyle => useWizardSetting().data ?? 'sentence';

export function useSaveWizardStyle() {
  const qc = useQueryClient();
  return async (style: WizardStyle) => {
    await h0json('PUT', URL_, { software_style: style });
    qc.setQueryData(wizardKey, style);
  };
}
