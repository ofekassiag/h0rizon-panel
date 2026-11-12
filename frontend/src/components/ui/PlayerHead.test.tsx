import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { headUrl, PlayerHead } from './PlayerHead';

describe('headUrl', () => {
  it('uses a real (v4) Mojang UUID without dashes', () =>
    expect(headUrl('Steve', '069a79f4-44e9-4726-a5be-fca90e38aaf5', 24)).toBe(
      'https://mc-heads.net/avatar/069a79f444e94726a5befca90e38aaf5/48',
    ));
  it('uses the name for offline-mode (v3) UUIDs', () =>
    expect(headUrl('Steve', '5627dd98-e6be-3c21-b8a8-e92344183641', 24)).toBe(
      'https://mc-heads.net/avatar/Steve/48',
    ));
  it('refuses names Java accounts cannot have', () => expect(headUrl('.Bedrock Guy', null, 24)).toBeNull());
});

describe('PlayerHead', () => {
  it('falls back to initials when the image fails', () => {
    const { container } = render(<PlayerHead name="Alex_02" />);
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
    fireEvent.error(img as HTMLImageElement);
    expect(container).toHaveTextContent('AL');
  });
});
