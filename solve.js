// solve.js — a fast drop-in for makefun-diff 1.0.0 (make.fun's own line diff).
//
// Written from the patch rule in the competition's RULES.txt, not from the
// reference's code: lines are cut after every "\n" (a "\r" is part of its
// line; a last line with no "\n" is a line too), the common prefix is kept,
// then the common suffix of what is left, and between them Myers's greedy
// search runs from the first lines, keeping on each diagonal the path
// reaching furthest into the old text and, when a deletion and an insertion
// reach the same point, the deletion's; it never moves past either text's
// end, prunes no edge diagonal, and follows every run of equal lines as far
// as it goes; the first path to reach both ends is the script.
//
// Speed comes from how the search is run, not from a different answer: the
// lines of both texts are interned once to small integers, so every line
// comparison in the search is one integer compare; the search itself keeps
// only the furthest point per diagonal in one flat Int32Array (row d starts
// at index d*d), never an object per step, and the script is recovered by
// walking that table back from the end, choosing at each step the same
// predecessor the forward search chose (deletion on a tie). The patch is
// then laid out from the script: deletions before insertions in each change
// run, up to 3 kept lines before and after a run, runs at most 6 kept lines
// apart sharing a hunk, and a line with no trailing newline written with
// one and followed by a "%" line.

/** Op codes for the edit script. */
const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** The patch's first word and the kept lines a hunk shows around a change run. */
const FORMAT = 'makefun-diff/1';
const CONTEXT = 3;

/** A text's lines, each with its "\n" (the last one without, when the text
 *  does not end in one), interned to small integers for fast comparison.
 *  `table` is shared between the two texts of one case so equal lines get
 *  equal ids; it is fresh for every run() call, so nothing is cached from
 *  one case to the next. Returns { ids, lines }. */
function tokenize(text, table) {
  const parts = text.split('\n');
  const last = parts.length - 1;
  const count = last + (parts[last] !== '' ? 1 : 0);
  const ids = new Int32Array(count);
  const lines = new Array(count);
  for (let i = 0; i < last; i++) {
    const line = parts[i] + '\n';
    lines[i] = line;
    let id = table.get(line);
    if (id === undefined) {
      id = table.size;
      table.set(line, id);
    }
    ids[i] = id;
  }
  if (parts[last] !== '') {
    const line = parts[last];
    lines[last] = line;
    let id = table.get(line);
    if (id === undefined) {
      id = table.size;
      table.set(line, id);
    }
    ids[last] = id;
  }
  return { ids, lines };
}

/** The edit script of the middle slices as op codes in forward order.
 *  a, b are Int32Arrays of interned line ids. The search keeps, for every
 *  depth d and diagonal k, the furthest old-lines-consumed x in one flat
 *  array (row d at [d*d, (d+1)*(d+1)), -1 for a diagonal the search never
 *  reached), then walks it back from (N, M) to rebuild the script. */
function diffOps(a, b) {
  const N = a.length;
  const M = b.length;
  // One flat table, grown by doubling; row d starts at d*d.
  let cap = 1024;
  let V = new Int32Array(cap);
  V.fill(-1);
  // Depth 0: the common run from the first lines.
  let x = 0;
  let y = 0;
  while (x < N && y < M && a[x] === b[y]) {
    x++;
    y++;
  }
  V[0] = x;
  if (x === N && y === M) return [];
  let D = -1;
  for (let d = 1; d <= N + M; d++) {
    if ((d + 1) * (d + 1) > cap) {
      const grown = new Int32Array(cap * 2);
      grown.fill(-1);
      grown.set(V);
      V = grown;
      cap *= 2;
    }
    const row = d * d;
    const prev = (d - 1) * (d - 1);
    let done = false;
    for (let k = -d; k <= d; k += 2) {
      // The two candidates for this diagonal: one old line past the
      // furthest point on k - 1 (a deletion), or one new line past the
      // furthest point on k + 1 (an insertion). A move past either
      // text's end is no candidate; the deletion wins a tie.
      let xDel = -2;
      let xIns = -2;
      if (k >= 2 - d) {
        const v = V[prev + k + d - 2];
        if (v !== -1 && v < N) xDel = v + 1;
      }
      if (k <= d - 2) {
        const v = V[prev + k + d];
        if (v !== -1 && v - k <= M) xIns = v;
      }
      if (xDel === -2 && xIns === -2) {
        V[row + k + d] = -1;
        continue;
      }
      let x0 = xDel >= xIns ? xDel : xIns;
      let y0 = x0 - k;
      while (x0 < N && y0 < M && a[x0] === b[y0]) {
        x0++;
        y0++;
      }
      V[row + k + d] = x0;
      if (x0 === N && y0 === M) {
        D = d;
        done = true;
        break;
      }
    }
    if (done) break;
  }
  if (D === -1) throw new Error('diff: the search ended without reaching both ends');
  // Walk the table back from (N, M) on diagonal N - M, choosing at each
  // step the same predecessor the forward search chose (deletion on a
  // tie), and collect the ops in reverse.
  const ops = [];
  x = N;
  y = M;
  let k = N - M;
  let d = D;
  while (d > 0) {
    const prev = (d - 1) * (d - 1);
    let xDel = -2;
    let xIns = -2;
    if (k >= 2 - d) {
      const v = V[prev + k + d - 2];
      if (v !== -1 && v < N) xDel = v + 1;
    }
    if (k <= d - 2) {
      const v = V[prev + k + d];
      if (v !== -1 && v - k <= M) xIns = v;
    }
    if (xDel === -2 && xIns === -2) throw new Error('diff: the walk back reached a dead cell');
    const isDel = xDel >= xIns;
    const x0 = isDel ? xDel : xIns;
    while (x > x0) {
      x--;
      y--;
      ops.push(KEEP);
    }
    if (isDel) {
      ops.push(DELETE);
      x = x0 - 1;
      y = x0 - k;
      k = k - 1;
    } else {
      ops.push(INSERT);
      x = x0;
      y = x0 - k - 1;
      k = k + 1;
    }
    d--;
  }
  while (x > 0) {
    x--;
    y--;
    ops.push(KEEP);
  }
  ops.reverse();
  return ops;
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on
 *  a line of its own when the line had none. */
function written(op, line) {
  return line.endsWith('\n') ? op + line : op + line + '\n%\n';
}

/** make.fun's own patch of input.old into input.new, as one string. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const table = new Map();
  const a = tokenize(input.old, table);
  const b = tokenize(input.new, table);
  const n = a.ids.length;
  const m = b.ids.length;
  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a.ids[prefix] === b.ids[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a.ids[n - 1 - suffix] === b.ids[m - 1 - suffix]) suffix++;
  // The edit script of the middle, as runs: the kept prefix, the middle
  // ops merged into runs, the kept suffix.
  const midOps = diffOps(a.ids.subarray(prefix, n - suffix), b.ids.subarray(prefix, m - suffix));
  const runs = [];
  if (prefix > 0) runs.push([KEEP, prefix]);
  let cur = -1;
  let cnt = 0;
  for (const op of midOps) {
    if (op === cur) {
      cnt++;
    } else {
      if (cur !== -1) runs.push([cur, cnt]);
      cur = op;
      cnt = 1;
    }
  }
  if (cur !== -1) runs.push([cur, cnt]);
  if (suffix > 0) runs.push([KEEP, suffix]);

  // The change runs: each a stretch of deletions and insertions between
  // two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const [kind, count] of runs) {
    if (kind === KEEP) {
      o += count;
      p += count;
      continue;
    }
    let c = changes.length ? changes[changes.length - 1] : undefined;
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (kind === DELETE) {
      c.dels += count;
      o += count;
      deleted += count;
    } else {
      c.ins += count;
      p += count;
      inserted += count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks.length ? hunks[hunks.length - 1] : undefined;
    const prev = h ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', a.lines[at]));
      for (let i = 0; i < c.dels; i++) out.push(written('-', a.lines[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written('+', b.lines[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', a.lines[at]));
  }
  return out.join('');
}
