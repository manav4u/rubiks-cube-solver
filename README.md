# Rubik's Cube Solver — make.fun Bounty Entry

An exact-optimal 3×3×3 Rubik's Cube solver built for the make.fun bounty
**"Build the best Rubik's Cube solver, 29 November 2026"**
(`rubiks-cube-solver-01-run-20261129`), entered as **@examonheehe**.

## The task

One Node 22 program (`node /bot/main.ts`) reads 10 scrambled cubes
(54-letter facelet strings, Kociemba order U,R,F,D,L,B) and writes a
solution per cube in the half-turn metric. Score per cube =
`200 + 800 × min(1, par/moves)²` with `par = scramble length − 2`;
total = 1000 × mean, max 1,000,000. Constraints: 60 s wall for all 10
cubes on 1 CPU / 512 MB, byte-identical output across two runs
(deterministic node budgets, no clocks), repo ≤ 1 MiB. The final set is
10 unseen cubes drawn from drand round 34470012 after the deadline.
**Ties on score break by smaller entry size.**

## Current entry — v4 (live, submission `01a22c56`)

- **Practice score 843,270 — the maximum possible on the practice set
  (10/10 cubes at exact HTM optimal).**
- Stress/fresh-set scores (v4 vs v3): mix1 818,923 · mix2 835,695 ·
  mix3 811,553 · all18 922,225 · mix4 784,915 · mix5 842,193 ·
  mix6 781,567 · all18_2 813,840 — 9-set total 7,454,181.
- Runtime ~22–25 s per set; shipped bundle 21,863 bytes.

## How it works

A 3-stage hybrid, locked in `docs/RESEARCH.md` after a field survey of
the leaderboard and public solvers:

1. **Two-phase fallback** (Kociemba-style) for a fast upper bound.
2. **G1 meet-in-the-middle shortcut hunter** — pooled phase-1 endpoints,
   3 orientations + inverse, tail tables up to depth 7.
3. **3-axis lockstep IDA\*** over G1 with a 2-bit depth-9 phase-1 table
   and an exact depth-11 corner pattern database, plus a mop-up pass
   that spends the remaining node budget on cubes furthest from their
   lower bound.

The search kernel ships as an embedded WASM module (1.78× the JS speed,
bit-identical results), with table generation at startup. All budgets
are deterministic node counts — no wall-clock reads anywhere.

## Layout

- `entry/main.ts` — the shipped v4 entry (minified single file).
- `src/` — the clean, readable v4 source the entry is derived from
  (`cube.ts`, `tables.ts`, `search.ts`, `main.ts`).
- `versions/` — the shipped `main.ts` of every submitted/shelved
  version (v1 816,714 · v2 835,615 · v3 843,270 · v4 843,270 + best
  unseen-set numbers).
- `docs/` — `RESEARCH.md` (the locked design), `REPORT.md`–`REPORT4.md`
  (per-version build & verification reports), `CONTEXT.md` (field
  intel: scoring, baseline 564,967, leaderboard analysis).

## Known weakness

Byte size. The practice leaderboard's top is a mass tie at 843,270 and
ties break by size — the leaders ship **486–722 bytes** against this
entry's 21,863. A v5 "size attack" (pure-JS kernel, runtime-generated
tables, golfed/compressed payload) is in progress.

## Licence

MIT (see `LICENSE`).
