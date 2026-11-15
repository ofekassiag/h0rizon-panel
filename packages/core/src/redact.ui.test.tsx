import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useAddr, useRedact } from './redact';

function Probe() {
  return <span>{useAddr('198.51.100.20:25565')}</span>;
}

describe('privacy mode', () => {
  afterEach(() => act(() => useRedact.getState().set(false)));
  it('masks addresses live when switched on and remembers it', () => {
    render(<Probe />);
    expect(screen.getByText('198.51.100.20:25565')).toBeInTheDocument();
    act(() => useRedact.getState().set(true));
    expect(screen.getByText('*************:25565')).toBeInTheDocument();
    expect(localStorage.getItem('h0:redact-addresses')).toBe('1');
  });
});
