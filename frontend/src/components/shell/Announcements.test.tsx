import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { type Announcement, AnnouncementList, canDismiss, isDismissed, MiniMarkdown } from './Announcements';

const ann = (o: Partial<Announcement> = {}): Announcement => ({
  uuid: 'a1',
  type: 'info',
  dismissible: true,
  dismissible_end: null,
  title: 'Maintenance',
  content: 'Node **reboot** at 04:00',
  ...o,
});

afterEach(() => localStorage.clear());

describe('announcements', () => {
  it('renders a safe markdown subset without interpreting HTML', () => {
    const { container } = render(
      <MiniMarkdown
        text={
          'Hi <img src=x onerror=alert(1)> **bold** `code`\n\n- one\n- [docs](https://example.com)\n- [bad](javascript:alert(1))'
        }
      />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(container.querySelector('b')?.textContent).toBe('bold');
    expect(container.querySelector('code')?.textContent).toBe('code');
    const links = container.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'https://example.com/');
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer');
    expect(container.querySelectorAll('li')).toHaveLength(3);
  });

  it('follows the stock dismissal rules', () => {
    const now = Date.parse('2026-11-10T00:00:00Z');
    expect(isDismissed(ann())).toBe(false);
    localStorage.setItem('h0:announcement:a1', 'null');
    expect(isDismissed(ann())).toBe(true);
    // a new end date brings it back
    expect(isDismissed(ann({ dismissible_end: '2026-12-01T00:00:00Z' }), now)).toBe(false);
    localStorage.setItem('h0:announcement:a1', '2026-12-01T00:00:00Z');
    expect(isDismissed(ann({ dismissible_end: '2026-12-01T00:00:00Z' }), now)).toBe(true);
    expect(isDismissed(ann({ dismissible: false }))).toBe(false);
    expect(canDismiss(ann({ dismissible_end: '2026-01-01T00:00:00Z' }), now)).toBe(false);
  });

  it('shows and dismisses an announcement', async () => {
    render(<AnnouncementList items={[ann(), ann({ uuid: 'a2', title: 'Pinned', dismissible: false })]} />);
    expect(screen.getByRole('region', { name: 'Announcement: Maintenance' })).toHaveTextContent('reboot');
    expect(screen.queryByRole('button', { name: 'Dismiss Pinned' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss Maintenance' }));
    expect(screen.queryByRole('region', { name: 'Announcement: Maintenance' })).toBeNull();
    expect(localStorage.getItem('h0:announcement:a1')).toBe('null');
  });
});
