import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { pickOption } from '@/test/select';
import { DialogHost, formDialog } from './Dialog';

describe('formDialog', () => {
  it('returns the text, dropdown choice and live hint', async () => {
    render(<DialogHost />);
    let p!: ReturnType<typeof formDialog>;
    act(() => {
      p = formDialog({
        title: 'Compress',
        input: { label: 'Archive name' },
        choice: {
          label: 'Format',
          value: 'tar_gz',
          options: [
            { value: 'tar_gz', label: '.tar.gz' },
            { value: 'zip', label: '.zip' },
          ],
        },
        hint: (v, c) => `Creates ${v || 'x'}.${c}`,
      });
    });
    await userEvent.type(screen.getByLabelText('Archive name'), 'world');
    await pickOption(userEvent.setup(), screen.getByRole('combobox', { name: 'Format' }), '.zip');
    expect(screen.getByText('Creates world.zip')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'OK' }));
    await expect(p).resolves.toEqual({ value: 'world', checked: false, choice: 'zip' });
  });
});
