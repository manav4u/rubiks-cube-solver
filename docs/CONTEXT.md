# CONTEXT: make.fun bounty "Build the best Rubik's Cube solver" (rubiks-cube-solver-01-run-20261129)

You are building our entry. Everything you need is in this file and the kit. Read this file fully before writing code.

## What the entry is

A program, not a website. It runs as `node /bot/main.ts` on Node 22 (type-stripping; plain JS or erasable-syntax TS only, Node built-ins only, nothing installed, no network). It reads a set of 10 scrambled 3x3 cubes and writes a solution for each:

- Input: directory in env `MAKEFUN_INPUT_DIR` (default `/input`), subdirs `i001`..`i010`, each with `cube.txt`: a 54-letter facelet string, Kociemba order, faces U, R, F, D, L, B. The kit file `kit/rubiks-cube-solver-01-run-20261129-kit/program/generator/subject/cube.mjs` is the ground truth for the facelet order and the 18 moves.
- Output: for each instance, `<MAKEFUN_OUTPUT_DIR or /output>/<id>/solution.txt` containing space-separated moves in half-turn metric (`U`, `U2`, `U'`, `R`, ... `B'`), at most 1024 bytes. The starter at `kit/.../starter/main.ts` shows the exact I/O contract.

## Scoring (exact, from kit/program/scorer/checker/check.mjs)

- A solution that solves the cube earns `200 + 800 * min(1, par / moves)^2` points, where `par = L - 2` and L is that cube's scramble length (16, 17 or 18; par is 14, 15 or 16). An unsolved or malformed answer earns 0.
- Total score = 1000 x mean points over the 10 cubes, max 1,000,000.
- Every cube is a random 16-18 move scramble with no cancelling neighbours, so an optimal solution is at most L, usually L-2..L. Solving AT par = 1000/cube. Solving in 20 when par is 14 = only 592.

## Hard constraints

- ONE wall budget of 60 seconds for all 10 cubes, 1 CPU, 512 MB RAM. A timeout scores NOTHING. Budget by deterministic node counts, never by reading the clock (the program must not use Date/performance/Math.random as a source of variation).
- The program is executed TWICE on the same set; outputs must be byte-identical or the entry is unranked. Fully deterministic search order and budgets.
- Repository total at most 1 MiB, all files counted. Generate any lookup/pruning tables at startup in code; do not ship table files. Smaller total size wins ties, so keep the code tight (leaders are 1.5-4 KB; do not golf at the expense of score, but no bloat).
- Everything the program runs must be in the repo. No transcripts are required for this competition.

## The field (researched 2026-11-30, practice set, 5,511 entries)

- House baseline (must beat to win anything): make.fun's two-phase 1.0.0, source in `kit/.../baselines/two-phase/`. We ran it locally on the practice set: **564,967** (solves all 10 in ~21-24 moves).
- A good hand-written Kociemba two-phase with pooled phase-1 endpoints scores **740,829** (entrant @nuelyd, public comment).
- The leaders run EXACT OPTIMAL solvers (self-reported **843,270** with 10/10 exact HTM optimum in ~13 s). Their titles describe the recipe: "16-Sym 3-Axis G1-Sandwich" — symmetry-reduced optimal search through the G1 subgroup <U, D, R2, F2, L2, B2>, tried from 3 axes / multiple views.
- Entrant @memekenak's two-phase recipe (public comment): tables computed at startup, phase-1 endpoints pooled and sorted by lower bound before phase 2, each cube attacked from 3 whole-cube orientations plus its inverse, deterministic node budgets, no clocks.

## Your target

**Beat 843,000 on the practice set, finishing in under 40 seconds locally** (this machine is ~1.5 shared CPU; the grader is 1 CPU, so keep margin). Minimum acceptable: comfortably above 740,829.

## Required approach

1. Cubie-level cube model with move tables; coordinate systems and pruning tables computed at startup (measure init time; it counts against the 60 s).
2. A Kociemba two-phase solver as the guaranteed fallback: it must always produce a valid solution for every cube quickly (pooled phase-1 endpoints, sorted by lower bound; try the cube from 3 orientations and its inverse; keep the shortest).
3. An optimal improver on top: IDA* search for the true optimum, e.g. the G1-sandwich (shortest path into G1 + shortest G1 completion, minimised jointly, from 3 axes), with admissible pruning from the phase-1/phase-2 coordinate lower bounds, run under a deterministic per-cube node budget. Spend the budget where it pays: cubes whose two-phase solution is far above par first. Always keep the best solution found so far per cube.
4. `main.ts` at the entry root implementing the I/O contract, plus whatever modules it needs, plus an MIT LICENSE file.

## Work and test protocol

- Build in `~/workspace/makefun-rubiks/entry/`.
- Test locally with the kit (paths relative to ~/workspace/makefun-rubiks):
  - Run: `MAKEFUN_INPUT_DIR=$PWD/kit/rubiks-cube-solver-01-run-20261129-kit/practice/input MAKEFUN_OUTPUT_DIR=$PWD/out node entry/main.ts`
  - Score: `MAKEFUN_OUTPUT_DIR=$PWD/out MAKEFUN_REFERENCE_DIR=$PWD/kit/rubiks-cube-solver-01-run-20261129-kit/practice/reference MAKEFUN_SCORES_DIR=$PWD/scores node kit/rubiks-cube-solver-01-run-20261129-kit/program/scorer/score.ts` then read `scores/scores.json`.
  - Time every run (`time`). Run the solver twice and diff the outputs to prove determinism.
- Iterate until the target is met or clearly plateaued. Report at the end: final practice score, per-cube solution lengths vs par, total wall time, init time, file sizes, and determinism check result.

Do not submit anything; we handle submission ourselves. Decide implementation details yourself; do not ask questions.
