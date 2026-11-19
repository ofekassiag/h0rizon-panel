import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAPTCHA, captchaProblem } from '@/features/admin/Settings';
import { ProviderWidget, popupChallenge } from './captchaWidgets';

describe('captchaProblem (Calagopus CaptchaProvider rules)', () => {
  it('lets Off and a complete provider through', () => {
    expect(captchaProblem({ type: 'none' })).toBeNull();
    expect(captchaProblem({ type: 'hcaptcha', site_key: 'a', secret_key: 'b' })).toBeNull();
    expect(captchaProblem({ type: 'friendly_captcha', site_key: 'a', api_key: 'b' })).toBeNull();
    expect(
      captchaProblem({
        type: 'cap',
        api_url: 'https://cap.example.com/',
        site_key: 'my_site-1',
        secret_key: 's',
      }),
    ).toBeNull();
  });
  it('wants every key, and Friendly Captcha’s is api_key', () => {
    for (const [t, p] of Object.entries(CAPTCHA))
      if (t !== 'none') expect(captchaProblem(p.blank)).toBe('Fill in every key.');
    expect(captchaProblem({ type: 'friendly_captcha', site_key: 'a', secret_key: 'b' })).toBe(
      'Fill in every key.',
    );
  });
  it('checks the reCAPTCHA score as Calagopus does, v3 on or off', () => {
    const base = { type: 'recaptcha', site_key: 'a', secret_key: 'b' };
    expect(captchaProblem({ ...base, v3: true, threshold: 1.5 })).toMatch(/between 0 and 1/);
    expect(captchaProblem({ ...base, v3: false, threshold: 1.5 })).toMatch(/between 0 and 1/);
    expect(captchaProblem({ ...base, v3: true, threshold: 0.7 })).toBeNull();
  });
  it('checks the Cap address and site key like validate_cap_api_url', () => {
    const base = { type: 'cap', site_key: 'k', secret_key: 's' };
    expect(captchaProblem({ ...base, api_url: 'ftp://cap.example.com' })).toMatch(/http or https/);
    expect(captchaProblem({ ...base, api_url: ' https://cap.example.com' })).toMatch(/http or https/);
    expect(captchaProblem({ ...base, api_url: 'https://cap.example.com/?a=1' })).toMatch(/can’t have/);
    expect(captchaProblem({ ...base, api_url: 'https://u:p@cap.example.com' })).toMatch(/can’t have/);
    expect(captchaProblem({ ...base, api_url: 'https://cap.example.com?' })).toMatch(/can’t have/);
    expect(captchaProblem({ ...base, api_url: 'https://cap.example.com/#' })).toMatch(/can’t have/);
    expect(captchaProblem({ ...base, site_key: 'bad key', api_url: 'https://cap.example.com' })).toMatch(
      /letters, digits/,
    );
  });
});

describe('popupChallenge', () => {
  it('is true only for providers whose puzzles open outside a dialog', () => {
    expect(popupChallenge({ type: 'hcaptcha' })).toBe(true);
    expect(popupChallenge({ type: 'recaptcha', v3: false })).toBe(true);
    expect(popupChallenge({ type: 'recaptcha', v3: true })).toBe(false);
    for (const type of ['turnstile', 'friendly_captcha', 'cap', 'none'])
      expect(popupChallenge({ type })).toBe(false);
    expect(popupChallenge(undefined)).toBe(false);
  });
});

describe('ProviderWidget', () => {
  afterEach(() => {
    window.hcaptcha = undefined;
  });
  it('renders hCaptcha into its slot and hands over the token', async () => {
    const remove = vi.fn();
    const renderFn = vi.fn((_el: HTMLElement, o: Record<string, unknown>) => {
      setTimeout(() => (o.callback as (t: string) => void)('tok-1'), 0);
      return 'w1';
    });
    window.hcaptcha = { render: renderFn, remove };
    const onToken = vi.fn();
    const { unmount } = render(
      <ProviderWidget provider={{ type: 'hcaptcha', site_key: 'site' }} onToken={onToken} />,
    );
    await waitFor(() => expect(onToken).toHaveBeenLastCalledWith('tok-1'));
    expect(renderFn.mock.calls[0]?.[1]).toMatchObject({ sitekey: 'site' });
    unmount();
    expect(remove).toHaveBeenCalledWith('w1');
  });
  it('says so, with a retry, instead of sending people elsewhere when it can’t render', async () => {
    render(<ProviderWidget provider={{ type: 'mystery', site_key: 'site' }} onToken={() => undefined} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('The human check couldn’t load');
    expect(screen.getByRole('button', { name: 'try again' })).toBeInTheDocument();
  });
});
