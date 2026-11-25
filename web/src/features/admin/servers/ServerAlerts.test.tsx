import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { server as msw } from '@/test/msw';
import { ServerAlerts } from './ServerAlerts';
import { renderInRouter } from './testkit';

const T = { timeout: 4000 };

describe('ServerAlerts', () => {
  it('turns on crash and memory alerts for the server', async () => {
    const puts: unknown[] = [];
    msw.use(
      http.get('*/api/admin/h0rizon/servers/s1/watch', () =>
        HttpResponse.json({ crash: false, memory_pct: null }),
      ),
      http.put('*/api/admin/h0rizon/servers/s1/watch', async ({ request }) => {
        const b = await request.json();
        puts.push(b);
        return HttpResponse.json(b);
      }),
    );
    renderInRouter(() => <ServerAlerts uuid="s1" name="smp" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Alerts for smp: no alerts' }, T));
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'crashes' }, T));
    await waitFor(() => expect(puts).toEqual([{ crash: true, memory_pct: null }]), T);
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: '90 % of its limit' }));
    await waitFor(() => expect(puts[1]).toEqual({ crash: true, memory_pct: 90 }), T);
    expect(screen.getByRole('menuitemcheckbox', { name: '90 % of its limit' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('is not there before the extension has watches (404)', async () => {
    msw.use(
      http.get('*/api/admin/h0rizon/servers/s2/watch', () =>
        HttpResponse.json({ errors: ['not found'] }, { status: 404 }),
      ),
    );
    renderInRouter(() => (
      <p>
        sheet
        <ServerAlerts uuid="s2" name="smp" />
      </p>
    ));
    await screen.findByText('sheet', {}, T);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: /Alerts for/ })).toBeNull();
  });
});
