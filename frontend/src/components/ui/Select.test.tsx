import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Select } from './Select';

function Harness({ onChange }: { onChange: (v: string) => void }) {
  const [v, setV] = useState('');
  return (
    <Select
      aria-label="Node"
      value={v}
      onChange={(x) => {
        setV(x);
        onChange(x);
      }}
      options={[
        { value: '', label: 'Choose…' },
        { group: 'EU', options: [{ value: 'n1', label: 'node1' }] },
        { group: 'US', options: [{ value: 'n2', label: 'node2 (maintenance)', disabled: true }] },
      ]}
    />
  );
}

describe('Select (shadcn/ui)', () => {
  it('maps "" to a real option, groups options, skips disabled ones and reports values', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const box = screen.getByRole('combobox', { name: 'Node' });
    expect(box).toHaveTextContent('Choose…');
    await user.click(box);
    const list = await screen.findByRole('listbox');
    expect(within(list).getByText('EU')).toBeInTheDocument();
    expect(within(list).getByRole('option', { name: 'node2 (maintenance)' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await user.click(within(list).getByRole('option', { name: 'node1' }));
    expect(onChange).toHaveBeenLastCalledWith('n1');
    expect(box).toHaveTextContent('node1');
    await user.click(box);
    await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: 'Choose…' }));
    expect(onChange).toHaveBeenLastCalledWith('');
  });
});
