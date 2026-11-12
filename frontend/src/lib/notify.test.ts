import { afterEach, describe, expect, it, vi } from 'vitest';
import { notify, useNotify } from './notify';

class FakeNotification {
  static permission: NotificationPermission = 'default';
  static requestPermission = vi.fn(async () => FakeNotification.permission);
  static shown: { title: string; body?: string }[] = [];
  onclick: (() => void) | null = null;
  constructor(title: string, o?: NotificationOptions) {
    FakeNotification.shown.push({ title, body: o?.body });
  }
  close() {}
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeNotification.shown = [];
  useNotify.setState({ on: false });
});

describe('desktop notifications', () => {
  it('stays off when the browser refuses permission', async () => {
    FakeNotification.permission = 'denied';
    vi.stubGlobal('Notification', FakeNotification);
    expect(await useNotify.getState().set(true)).toBe(false);
    expect(useNotify.getState().on).toBe(false);
  });
  it('notifies only when enabled, permitted and the tab is in the background', async () => {
    FakeNotification.permission = 'granted';
    vi.stubGlobal('Notification', FakeNotification);
    notify('a', 'b');
    expect(FakeNotification.shown).toHaveLength(0); // not enabled
    expect(await useNotify.getState().set(true)).toBe(true);
    const hidden = vi.spyOn(document, 'hidden', 'get');
    hidden.mockReturnValue(false);
    notify('visible', 'x');
    expect(FakeNotification.shown).toHaveLength(0); // page shows it already
    hidden.mockReturnValue(true);
    notify('Survival stopped', 'The server is no longer running.');
    expect(FakeNotification.shown).toEqual([
      { title: 'Survival stopped', body: 'The server is no longer running.' },
    ]);
    hidden.mockRestore();
  });
});
