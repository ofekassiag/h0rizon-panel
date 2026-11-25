import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  Button,
  ConfirmDialog,
  DialogTileProvider,
  Field,
  Gallery,
  Input,
  Menu,
  RichDialog,
  Segmented,
  useTheme,
} from './index';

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
    await userEvent.type(screen.getByLabelText(/to confirm/), 'x');
    expect(primary).toBeEnabled();
  });
});

describe('dialog shell', () => {
  it('draws no icon tile, only a tile that is passed', () => {
    render(<RichDialog open onOpenChange={() => {}} title="Rename file" icon="edit" iconTone="bad" />);
    const dlg = screen.getByRole('dialog');
    expect(dlg).toHaveClass('h0d');
    expect(dlg.querySelector('.dic, .rdlg-ic, .h0d-tile')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Rename file' })).toHaveClass('h0d-title');
  });
  it('shows a passed tile beside the title', () => {
    render(
      <RichDialog
        open
        onOpenChange={() => {}}
        title="Kill survival-smp?"
        tile={<img alt="survival-smp icon" />}
      />,
    );
    expect(screen.getByRole('img', { name: 'survival-smp icon' }).closest('.h0d-tile')).not.toBeNull();
  });
  it('a destructive confirm uses the normal primary, focuses Cancel, and passes its tile', async () => {
    render(
      <ConfirmDialog
        open
        onOpenChange={() => {}}
        title="Delete forge-test?"
        tone="bad"
        confirmLabel="Delete server"
        typeToConfirm="forge-test"
        onConfirm={() => {}}
        tile={<span data-testid="t" />}
      />,
    );
    const del = screen.getByRole('button', { name: 'Delete server' });
    expect(del).not.toHaveClass('dfill');
    expect(del).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(screen.getByTestId('t').closest('.h0d-tile')).not.toBeNull();
  });
  it('a type-to-confirm text does not survive a close done through the open prop', async () => {
    const ui = (open: boolean) => (
      <ConfirmDialog
        open={open}
        onOpenChange={() => {}}
        title="Restart panel?"
        tone="bad"
        confirmLabel="Restart panel"
        typeToConfirm="restart"
        onConfirm={() => {}}
      />
    );
    const { rerender } = render(ui(true));
    await userEvent.type(screen.getByRole('textbox'), 'restart');
    expect(screen.getByRole('button', { name: 'Restart panel' })).toBeEnabled();
    rerender(ui(false));
    rerender(ui(true));
    expect(screen.getByRole('textbox')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Restart panel' })).toBeDisabled();
  });
  it('takes the tile from the page context unless the dialog opts out', () => {
    render(
      <DialogTileProvider tile={<img alt="survival-smp icon" />}>
        <RichDialog open onOpenChange={() => {}} title="Restore backup?" />
        <RichDialog open onOpenChange={() => {}} title="Copy to servers" tile={false} />
      </DialogTileProvider>,
    );
    // two modal dialogs open at once hide each other from the a11y tree (Radix hideOthers), hence `hidden`
    const [a, b] = screen.getAllByRole('dialog', { hidden: true });
    expect(a?.querySelector('.h0d-tile img')).not.toBeNull();
    expect(b).toBeDefined();
    expect(b?.querySelector('.h0d-tile')).toBeNull();
  });
  it('a locked dialog ignores Esc', async () => {
    const onOpenChange = vi.fn();
    render(<RichDialog open onOpenChange={onOpenChange} title="Setting up" locked="Locked" />);
    await userEvent.keyboard('{Escape}');
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Setting up' })).toBeInTheDocument();
  });
  it('a locked dialog has no close button', () => {
    render(<RichDialog open onOpenChange={() => {}} title="Setting up" locked="Locked" />);
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(screen.getByText('Locked')).toBeInTheDocument();
  });
});

/** jsdom runs no CSS: make every `data-state="closed"` node report a running animation, so Radix Presence keeps a
 * closing dialog mounted (as a browser does during the exit) and the test can look at it mid-exit. */
function withExit(run: () => Promise<void>) {
  const real = window.getComputedStyle;
  const spy = vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
    const c = real(el, pseudo);
    // Presence keeps the (live) style object from mount, so decide on each read
    const closing = () => (el as Element).getAttribute?.('data-state') === 'closed';
    return new Proxy(c, {
      get: (t, k) => (k === 'animationName' && closing() ? 'h0d-out' : Reflect.get(t, k)),
    });
  });
  return run().finally(() => spy.mockRestore());
}

function Opener({ tone }: { tone?: 'bad' }) {
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(0);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open it
      </button>
      <output>{n}</output>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        tone={tone}
        title="Stop survival-smp?"
        confirmLabel="Stop server"
        onConfirm={() => {
          setN((x) => x + 1);
          setOpen(false);
        }}
      />
    </>
  );
}

describe('dialog motion: a closing dialog', () => {
  it('is inert while it plays its exit, so a second Enter cannot confirm again', () =>
    withExit(async () => {
      render(<Opener />);
      await userEvent.click(screen.getByRole('button', { name: 'Open it' }));
      const primary = screen.getByRole('button', { name: 'Stop server' });
      await userEvent.click(primary);
      expect(screen.getByText('1', { selector: 'output' })).toBeInTheDocument();
      // still mounted (exit running), but inert
      const wrap = document.querySelector('.h0-dlgwrap');
      expect(wrap).not.toBeNull();
      expect(wrap).toHaveAttribute('data-state', 'closed');
      expect(wrap).toHaveAttribute('inert');
    }));
  it('is not inert while open', async () => {
    render(<Opener />);
    await userEvent.click(screen.getByRole('button', { name: 'Open it' }));
    expect(document.querySelector('.h0-dlgwrap')).not.toHaveAttribute('inert');
  });
  it('returns focus to the element that opened it', async () => {
    render(<Opener />);
    const opener = screen.getByRole('button', { name: 'Open it' });
    await userEvent.click(opener);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => expect(opener).toHaveFocus());
  });
  it('reopened during its exit, mounts fresh: a destructive confirm focuses Cancel again', () =>
    withExit(async () => {
      render(<Opener tone="bad" />);
      const opener = screen.getByRole('button', { name: 'Open it' });
      await userEvent.click(opener);
      expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
      await userEvent.keyboard('{Escape}');
      expect(document.querySelector('.h0-dlgwrap[data-state="closed"]')).not.toBeNull();
      await userEvent.click(opener);
      await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus());
      // and the stale close's focus return does not steal it afterwards
      await new Promise((r) => setTimeout(r, 30));
      expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    }));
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

function ClickableRow({ onRow }: { onRow: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: test fixture
    <div onClick={onRow}>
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

describe('Menu inside a clickable row', () => {
  it('opens the dialog an item asks for without clicking the row (portal events bubble in React)', async () => {
    const row = vi.fn();
    render(<ClickableRow onRow={row} />);
    await userEvent.click(screen.getByRole('button', { name: 'Actions' }));
    row.mockClear();
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete…' }));
    expect(await screen.findByRole('dialog', { name: 'Delete it?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(row).not.toHaveBeenCalled();
  });
});
