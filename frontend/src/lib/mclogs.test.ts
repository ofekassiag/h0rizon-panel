import { afterEach, describe, expect, it, vi } from 'vitest';
import { fitLog, logInsights, MAX_LINES, pasteLog } from './mclogs';

afterEach(() => vi.unstubAllGlobals());

describe('fitLog', () => {
  it('keeps the newest lines within the line limit', () => {
    const text = Array.from({ length: MAX_LINES + 5 }, (_, i) => `l${i}`).join('\n');
    const r = fitLog(text);
    expect(r.dropped).toBe(5);
    expect(r.text.startsWith('l5\n')).toBe(true);
    expect(r.text.endsWith(`l${MAX_LINES + 4}\n`)).toBe(true);
  });
  it('leaves short logs alone', () => expect(fitLog('a\nb\n')).toEqual({ text: 'a\nb\n', dropped: 0 }));
});

describe('pasteLog', () => {
  it('posts form-encoded content without cookies (no CORS preflight) and returns the link', async () => {
    const fetch = vi.fn(async () =>
      Response.json({ success: true, id: 'Ab1', url: 'https://mclo.gs/Ab1', raw: 'r', lines: 2, errors: 1 }),
    );
    vi.stubGlobal('fetch', fetch);
    const r = await pasteLog('hello');
    expect(r).toMatchObject({ id: 'Ab1', url: 'https://mclo.gs/Ab1', errors: 1 });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.mclo.gs/1/log');
    expect(init.credentials).toBe('omit');
    expect(init.body).toBeInstanceOf(URLSearchParams);
    expect((init.body as URLSearchParams).get('content')).toBe('hello');
  });
  it('reports the API error', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({ success: false, error: 'Too large' }, { status: 400 }),
    );
    await expect(pasteLog('x')).rejects.toThrow('mclo.gs: Too large');
  });
});

describe('logInsights', () => {
  it('maps problems, solutions and information', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        success: true,
        content: {
          insights: {
            problems: [
              {
                message: 'Plugin X is outdated',
                counter: 2,
                entry: { lines: [{ number: 12 }] },
                solutions: [{ message: 'Update X' }],
              },
            ],
            information: [{ label: 'Minecraft version', value: '1.21.4' }],
          },
        },
      }),
    );
    expect(await logInsights('Ab1')).toEqual({
      problems: [{ message: 'Plugin X is outdated', counter: 2, line: 12, solutions: ['Update X'] }],
      information: [{ label: 'Minecraft version', value: '1.21.4' }],
    });
  });
});
