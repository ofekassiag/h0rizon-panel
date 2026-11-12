import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Sparkline } from './Sparkline';

describe('Sparkline', () => {
  it('draws nothing until there are two samples', () => {
    const { container } = render(<Sparkline values={[5]} max={100} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('scales to max, clamps above it, and is hidden from screen readers', () => {
    const { container } = render(<Sparkline values={[0, 50, 200]} max={100} width={100} height={22} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden');
    expect(container.querySelector('polyline')?.getAttribute('points')).toBe('0.0,21.0 50.0,11.0 100.0,1.0');
  });
});
