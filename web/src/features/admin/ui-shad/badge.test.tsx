import { render, screen } from '@testing-library/react';
import { Badge } from './badge';

describe('Badge', () => {
  it.each([
    ['success', 'text-success'],
    ['warning', 'text-warning'],
    ['info', 'text-brand'],
  ] as const)('renders the %s variant', (variant, cls) => {
    render(<Badge variant={variant}>Label</Badge>);
    expect(screen.getByText('Label')).toHaveAttribute('data-variant', variant);
    expect(screen.getByText('Label').className).toContain(cls);
  });
});
