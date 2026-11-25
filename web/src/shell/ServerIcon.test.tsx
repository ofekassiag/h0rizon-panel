import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

  it('switching ids: a known-missing id shows initials on the very next render, a good id shows an img', () => {
    const first = render(<ServerIcon id="gone" name="alpha" />);
    fireEvent.error(screen.getByRole('img'));
    first.unmount();
    const { rerender } = render(<ServerIcon id="ok" name="beta" />);
    expect(screen.getByRole('img', { name: 'beta icon' })).toBeInTheDocument();
    rerender(<ServerIcon id="gone" name="alpha" />);
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText('AL')).toBeInTheDocument();
    rerender(<ServerIcon id="ok2" name="gamma" />);
    expect(screen.getByRole('img', { name: 'gamma icon' })).toBeInTheDocument();
  });

  it('tries a failed icon again after 60 s (a 409 while installing is transient)', () => {
    vi.useFakeTimers();
    try {
      const first = render(<ServerIcon id="installing" name="survival-smp" />);
      fireEvent.error(screen.getByRole('img'));
      first.unmount();
      vi.advanceTimersByTime(59_000);
      render(<ServerIcon id="installing" name="survival-smp" />);
      expect(document.querySelector('img')).toBeNull();
      cleanup();
      vi.advanceTimersByTime(2_000);
      render(<ServerIcon id="installing" name="survival-smp" />);
      expect(document.querySelector('img')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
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
