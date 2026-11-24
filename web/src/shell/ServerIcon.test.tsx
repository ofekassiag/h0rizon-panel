import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ServerIcon } from './ServerIcon';

describe('ServerIcon', () => {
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
});
