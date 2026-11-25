import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { __resetMissingIcons, Initials, ServerIcon } from './ServerIcon';

describe('ServerIcon', () => {
  beforeEach(() => __resetMissingIcons());

  it("shows the server's icon", () => {
    render(<ServerIcon id="abc123" name="survival-smp" />);
    const img = screen.getByRole('img', { name: 'survival-smp icon' });
    expect(img).toHaveAttribute('src', '/api/client/servers/abc123/h0rizon/minecraft/icon');
  });

  it('falls back to initials when there is no icon', () => {
    render(<ServerIcon id="abc123" name="survival-smp" />);
    fireEvent.error(screen.getByRole('img', { name: 'survival-smp icon' }));
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('SU')).toBeInTheDocument();
  });

  it('tries again for another server', () => {
    const { rerender } = render(<ServerIcon id="a" name="survival-smp" />);
    fireEvent.error(screen.getByRole('img'));
    rerender(<ServerIcon id="b" name="creative" />);
    expect(screen.getByRole('img', { name: 'creative icon' })).toBeInTheDocument();
  });

  it('does not request an icon again for an id that already failed', () => {
    const first = render(<ServerIcon id="gone" name="survival-smp" />);
    fireEvent.error(screen.getByRole('img'));
    first.unmount();
    render(<ServerIcon id="gone" name="survival-smp" />);
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText('SU')).toBeInTheDocument();
  });

  it('shows initials on the same render when the id changes to a known-missing one', () => {
    const { rerender } = render(<ServerIcon id="gone" name="a" />);
    fireEvent.error(screen.getByRole('img'));
    rerender(<ServerIcon id="ok" name="b" />);
    expect(screen.getByRole('img', { name: 'b icon' })).toBeInTheDocument();
    rerender(<ServerIcon id="gone" name="a" />);
    expect(document.querySelector('img')).toBeNull();
  });

  it('is decorative (empty alt) when asked to be', () => {
    render(<ServerIcon id="abc" name="survival-smp" decorative />);
    expect(document.querySelector('img')).toHaveAttribute('alt', '');
  });

  it('respects size', () => {
    render(<ServerIcon id="abc" name="survival-smp" size={52} />);
    expect(document.querySelector('img')).toHaveAttribute('width', '52');
    expect(document.querySelector('img')).toHaveStyle({ width: '52px', height: '52px' });
  });

  it('Initials is aria-hidden and respects size', () => {
    const { container } = render(<Initials name="survival-smp" size={40} />);
    const el = container.firstElementChild as HTMLElement;
    expect(el).toHaveAttribute('aria-hidden', 'true');
    expect(el).toHaveStyle({ width: '40px', height: '40px' });
  });
});
