[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/mochilkity-cmyk/diff-speed-01-run-20261126/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/mochilkity-cmyk/diff-speed-01-run-20261126/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

# Diff two texts faster

A faster drop-in for make.fun's own makefun-diff 1.0.0: `solve.js` returns
exactly makefun-diff's patch for every `{ old, new }` input, and `main.ts`
runs it over every case in `/input/cases.json` into `/output/answers.json`.

How it is fast: the lines of both texts are interned once to small integers,
so every line comparison in the search is one integer compare; the Myers
search keeps only the furthest point per diagonal in one flat `Int32Array`
(row `d` starts at index `d*d`), never an object per step, and recovers the
script by walking that table back from the end, choosing at each step the
same predecessor the forward search chose (deletion on a tie). The patch
layout follows the competition's rule: deletions before insertions in each
change run, up to 3 kept lines before and after a run, runs at most 6 kept
lines apart sharing a hunk, and a line with no trailing newline written
with one and followed by a `%` line.

Dependency-free, stdlib only, deterministic: two runs write byte-identical
outputs.
