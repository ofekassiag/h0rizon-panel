import { describe, expect, it } from 'vitest';
import { parseReview } from './spiget';

const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

describe('parseReview', () => {
  it('reads a Spiget review: base64 HTML, the average as stars, unix seconds', () => {
    const r = parseReview({
      author: { id: 376826 },
      rating: { count: 1, average: 5 },
      message: b64('Great plugin<br>Works on 1.21 &amp; up — ✓'),
      version: '2.0.1-b370',
      date: 1492384020,
      resource: 9089,
      id: 136832,
    });
    expect(r).toEqual({
      id: 136832,
      author: 376826,
      rating: 5,
      text: 'Great plugin\nWorks on 1.21 & up — ✓',
      reply: null,
      version: '2.0.1-b370',
      date: '2017-04-16T23:07:00.000Z',
    });
  });

  it('keeps the author reply, tolerates missing fields and drops broken rows', () => {
    const r = parseReview({
      id: 1,
      rating: { average: 3.6 },
      message: '!!',
      responseMessage: b64('<b>Fixed</b> in 2.1'),
    });
    expect(r).toMatchObject({
      rating: 4,
      text: '',
      reply: 'Fixed in 2.1',
      version: null,
      author: null,
      date: null,
    });
    expect(parseReview({ id: 2 })).toBeNull();
    expect(parseReview({ rating: { average: 5 } })).toBeNull();
  });
});
