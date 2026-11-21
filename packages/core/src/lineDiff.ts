// Line diff for File history › Changes (the stock frontend uses Monaco's diff editor; we draw a plain unified
// diff). Common lines at both ends are trimmed first, then an LCS table over the rest. Past `limit` (2000) changed lines
// on either side the table would be too big, so the middle is shown as "removed all, added all" instead.

export interface DiffLine {
  kind: 'same' | 'add' | 'del';
  text: string;
  /** 1-based line number in the old (del/same) and new (add/same) text. */
  a?: number;
  b?: number;
}

const split = (s: string) => {
  if (s === '') return [];
  const l = s.replace(/\r\n?/g, '\n').split('\n');
  if (l[l.length - 1] === '') l.pop(); // a final newline is not an extra empty line
  return l;
};

export function lineDiff(oldText: string, newText: string, limit = 2000): DiffLine[] {
  const A = split(oldText);
  const B = split(newText);
  let pre = 0;
  while (pre < A.length && pre < B.length && A[pre] === B[pre]) pre++;
  let suf = 0;
  while (suf < A.length - pre && suf < B.length - pre && A[A.length - 1 - suf] === B[B.length - 1 - suf])
    suf++;
  const a = A.slice(pre, A.length - suf);
  const b = B.slice(pre, B.length - suf);
  const out: DiffLine[] = [];
  for (let i = 0; i < pre; i++) out.push({ kind: 'same', text: A[i] as string, a: i + 1, b: i + 1 });
  const n = a.length;
  const m = b.length;
  if (n > limit || m > limit) {
    for (let i = 0; i < n; i++) out.push({ kind: 'del', text: a[i] as string, a: pre + i + 1 });
    for (let j = 0; j < m; j++) out.push({ kind: 'add', text: b[j] as string, b: pre + j + 1 });
  } else {
    // L[i][j] = LCS length of a[i..] and b[j..]
    const W = m + 1;
    const L = new Uint32Array((n + 1) * W);
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        L[i * W + j] =
          a[i] === b[j]
            ? (L[(i + 1) * W + j + 1] as number) + 1
            : Math.max(L[(i + 1) * W + j] as number, L[i * W + j + 1] as number);
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[i] === b[j]) {
        out.push({ kind: 'same', text: a[i] as string, a: pre + i + 1, b: pre + j + 1 });
        i++;
        j++;
      } else if (i < n && (j >= m || (L[(i + 1) * W + j] as number) >= (L[i * W + j + 1] as number))) {
        // removals before additions, like a unified diff
        out.push({ kind: 'del', text: a[i] as string, a: pre + i + 1 });
        i++;
      } else {
        out.push({ kind: 'add', text: b[j] as string, b: pre + j + 1 });
        j++;
      }
    }
  }
  for (let k = 0; k < suf; k++) {
    const ai = A.length - suf + k;
    const bi = B.length - suf + k;
    out.push({ kind: 'same', text: A[ai] as string, a: ai + 1, b: bi + 1 });
  }
  return out;
}

/** Lines added and removed. */
export const diffStats = (d: DiffLine[]) => ({
  add: d.filter((l) => l.kind === 'add').length,
  del: d.filter((l) => l.kind === 'del').length,
});

/**
 * Only the changed lines with `context` unchanged lines around each change; runs of hidden lines become one
 * `{kind: 'gap', count}` entry.
 */
export function hunks(d: DiffLine[], context = 3): (DiffLine | { kind: 'gap'; count: number })[] {
  const keep = new Uint8Array(d.length);
  d.forEach((l, i) => {
    if (l.kind === 'same') return;
    for (let k = Math.max(0, i - context); k <= Math.min(d.length - 1, i + context); k++) keep[k] = 1;
  });
  const out: (DiffLine | { kind: 'gap'; count: number })[] = [];
  let gap = 0;
  d.forEach((l, i) => {
    if (keep[i]) {
      if (gap) out.push({ kind: 'gap', count: gap });
      gap = 0;
      out.push(l);
    } else gap++;
  });
  if (gap) out.push({ kind: 'gap', count: gap });
  return out;
}
