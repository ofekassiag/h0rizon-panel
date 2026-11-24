import { render, screen } from '@testing-library/react';
import { SoftwareBadge } from './badges';

describe('SoftwareBadge', () => {
  it('keeps the full name readable on hover when the badge cuts it off', () => {
    const name = 'Forge 1.20.1-47.3.12 (NeoForge compatible, 214 mods)';
    render(<SoftwareBadge label={name} icon="/logos/forge.png" />);
    expect(screen.getByText(name)).toHaveAttribute('title', name);
  });
});
