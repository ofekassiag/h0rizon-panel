import { describe, expect, it } from 'vitest';
import { vscodeUrl } from './vscode';

describe('vscodeUrl', () => {
  it('matches the stock panel link format', () => {
    expect(vscodeUrl('u-1', undefined, 'https://panel.example')).toBe(
      'vscode://calagopus.calagopus/open?origin=https%3A%2F%2Fpanel.example&server=u-1&console=1',
    );
    expect(vscodeUrl('u-1', '/plugins/a b.yml', 'https://panel.example')).toContain(
      '&file=%2Fplugins%2Fa%20b.yml',
    );
  });
});
