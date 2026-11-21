import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button, ConfirmDialog, Field, Gallery, Input, Menu, Segmented, useTheme } from './index';

describe('Button', () => {
  it('maps variants to the artifact classes and shows busy state', () => {
    render(
      <>
        <Button variant="primary">Create server</Button>
        <Button variant="danger" busy>
          Deleting…
        </Button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Create server' })).toHaveClass('pbtn', 'wh');
    const busy = screen.getByRole('button', { name: /Deleting/ });
    expect(busy).toHaveClass('pbtn', 'dfill');
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('aria-busy', 'true');
  });
});

describe('Field', () => {
  it('wires the label, and shows the error under the field', () => {
    render(
      <Field label="Folder" error="No spaces. Try skyblock-1-21">
        {({ id, describedBy, invalid }) => <Input id={id} aria-describedby={describedBy} invalid={invalid} />}
      </Field>,
    );
    const input = screen.getByLabelText('Folder');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('No spaces. Try skyblock-1-21');
  });
});

function SegmentedHarness() {
  const [v, setV] = useState('a');
  return (
    <Segmented
      label="Size"
      value={v}
      onChange={setV}
      options={[
        { value: 'a', label: 'A' },
        { value: 'b', label: 'B' },
      ]}
    />
  );
}

describe('Segmented', () => {
  it('is a radio group that moves with arrow keys', async () => {
    render(<SegmentedHarness />);
    const a = screen.getByRole('radio', { name: 'A' });
    a.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'B' })).toHaveAttribute('aria-checked', 'true');
  });
});

describe('ConfirmDialog', () => {
  it('keeps the destructive primary disabled until the name is typed', async () => {
    render(
      <ConfirmDialog
        open
        onOpenChange={() => {}}
        tone="bad"
        title="Delete “x”?"
        confirmLabel="Delete server"
        typeToConfirm="x"
        onConfirm={() => {}}
      />,
    );
    const primary = screen.getByRole('button', { name: 'Delete server' });
    expect(primary).toBeDisabled();
    expect(primary).toHaveClass('dfill');
    await userEvent.type(screen.getByLabelText(/to confirm/), 'x');
    expect(primary).toBeEnabled();
  });
});

describe('theme', () => {
  it('sets data-theme on <html>', () => {
    useTheme.getState().setChoice('charcoal');
    expect(document.documentElement.dataset.theme).toBe('charcoal');
    useTheme.getState().setChoice('dark');
  });
});

describe('Gallery accessibility', () => {
  it('has no serious axe violations (structure; contrast is checked in a real browser)', async () => {
    const { container } = render(<Gallery />);
    const res = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    const serious = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  });
});

describe('Menu inside a clickable row', () => {
  it('opens the dialog an item asks for without clicking the row (portal events bubble in React)', async () => {
    const row = vi.fn();
    function Row() {
      const [open, setOpen] = useState(false);
      return (
        // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: test fixture
        <div onClick={row}>
          <Menu
            trigger={<button type="button">Actions</button>}
            items={[{ label: 'Delete…', danger: true, onSelect: () => setOpen(true) }]}
          />
          <ConfirmDialog
            open={open}
            onOpenChange={setOpen}
            tone="bad"
            title="Delete it?"
            confirmLabel="Delete"
            onConfirm={() => {}}
          />
        </div>
      );
    }
    render(<Row />);
    await userEvent.click(screen.getByRole('button', { name: 'Actions' }));
    row.mockClear();
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete…' }));
    expect(await screen.findByRole('dialog', { name: 'Delete it?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(row).not.toHaveBeenCalled();
  });
});
