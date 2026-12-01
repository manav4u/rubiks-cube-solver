# Solver Build & Verification Report — Round 3 (`rubiks-cube-solver-01`)

**Verdict: `entry-v3` BEATS `v2` on ALL acceptance gates.**

- **Shipping Candidate (`entry-v3/`):** Minified Brotli-11 single-file bundle (`entry-v3/main.ts` **22,410 B** + `entry-v3/LICENSE` **1,065 B** = **23,475 bytes** total, `2.24%` of 1 MiB cap).
- **Clean Source Archive (`entry-v3-clean/`):** **97,133 bytes** across 5 files (`LICENSE` 1,065 B, `cube.ts` 18,025 B, `tables.ts` 23,502 B, `search.ts` 42,406 B, `main.ts` 12,135 B), verified byte-identical to `entry-v3/` across `practice` and all 4 synthetic sets.
- **Banked `v1` & `v2` Untouched:** `entry/`, `entry-clean/`, `entry-v2/`, `entry-v2-clean/`, `entry-submit/`, and `entry-submit-v2/` were never modified. Nothing was submitted.

---

## 1. Acceptance Gates Summary

| Gate | Requirement | `v2` (`entry-v2/`) | `v3` (`entry-v3/`) | Status |
|---|---|---:|---:|---|
| **Practice Score** | `> 835,615` (goal `843,270`) | 835,615 (9/10 opt) | **843,270** (`+7,655`, **10/10 exact HTM opt**) | **PASS** |
| **Mixed Synthetic Mean** (`mix1..3`) | `>= 799,755` (no set `< v2`) | 799,755 | **815,240** (`+15,485`) | **PASS** |
| — `mix1` | `>= 806,501` | 806,501 | **806,501** (`+0`) | **PASS** |
| — `mix2` | `>= 805,506` | 805,506 | **827,667** (`+22,161`) | **PASS** |
| — `mix3` | `>= 787,259` | 787,259 | **811,553** (`+24,294`) | **PASS** |
| **`all18` Score** (`L=18` × 10) | `>= 913,090` | 913,090 | **922,225** (`+9,135`) | **PASS** |
| **Local Practice Wall Time** | `<= 36.0 s` | 29.01–31.29 s (0.5x host) / 15.72 s (1x host) | **18.02–18.17 s** (clean) / **18.51–19.06 s** (min) | **PASS** |
| **Kit Pre-Submit Check** | `5 passed / 0 failed` | 5 / 0 | **5 passed / 0 failed** | **PASS** |
| **Determinism & Parity** | Two-run `diff -rq` + clean/min + JS/WASM | Identical | **Identical** (all 5 sets + clean/min + JS/WASM) | **PASS** |

> **Host Speed Calibration:** On this session's full-speed host (`AMD EPYC 9D25`), banked `v2` (`entry-v3-clean` baseline) ran practice in `15.722 s` (`5.51 s` init), matching `REPORT.md`'s `1x` throughput (~1.95x faster than the throttled `0.5x` period during Round 2, though temporary throttling to ~8.0–10.8 s init also occurred mid-session). `v3`'s practice node budgets (`14.66M` Stage 1b + `5.80M` Stage 2) ran in `18.02–19.06 s` at `1x` speed (~`30–34 s` even under `0.5x` throttling).

---

## 2. Practice Set Results & Per-Cube Breakdown

- **Practice Score (`scores3/scores.json` & `scores3_min/scores.json`):** **`843,270`** (`passed: 1`, `answered: 10`, `instances: 10`) — **10/10 exact HTM optimals**.

| Instance | $L$ | Par | Known Opt | `v2` Len | `v3` Len | `v3` Points | $\Delta$ Moves |
|---|---:|---:|---:|---:|---:|---:|---:|
| `i001` | 16 | 14 | 16 | 16 | **16** | 812.500 | 0 |
| `i002` | 17 | 15 | 17 | 17 | **17** | 822.837 | 0 |
| `i003` | 16 | 14 | 16 | 16 | **16** | 812.500 | 0 |
| `i004` | 16 | 14 | 15 | 15 | **15** | 896.889 | 0 |
| `i005` | 18 | 16 | 17 | 17 | **17** | 908.651 | 0 |
| `i006` | 16 | 14 | 16 | 16 | **16** | 812.500 | 0 |
| `i007` | 16 | 14 | 16 | 16 | **16** | 812.500 | 0 |
| `i008` | 17 | 15 | 17 | 17 | **17** | 822.837 | 0 |
| `i009` | 18 | 16 | 17 | 18 | **17** | 908.651 | **-1** (`+76.552` / `+7,655` total) |
| `i010` | 17 | 15 | 17 | 17 | **17** | 822.837 | 0 |

Diff vs `out2_min1`: `i001`–`i008` and `i010` are byte-identical to `v2`; only `i009/solution.txt` changed (`18 -> 17`).

---

## 3. Experimental Findings

### 3.1 Experiment 1 — 1-Axis vs 3-Axis Stage 1b WASM Comparison
Tested a full hand-assembled 3-axis-assisted Stage 1b WASM kernel (`p1` + `sliceFlip`/`sliceTwist` checked against `rem1` on axis 0 and against `rem1 + maxTail` on axes 1 & 2) against the 1-axis WASM kernel across `T1 + T2a + T3` on all 5 sets:

| Set | 1-Axis Nodes | 1-Axis Time | 3-Axis Nodes | 3-Axis Time | Final `ubs` Match? |
|---|---:|---:|---:|---:|---|
| `practice` | 14,657,780 | **9,440 ms** | 16,365,338 | 12,852 ms | Identical |
| `mix1` | 21,164,726 | **8,740 ms** | 21,053,077 | 10,347 ms | Identical |
| `mix2` | 19,945,025 | **8,629 ms** | 18,093,422 | 10,162 ms | Identical |
| `mix3` | 19,489,174 | **8,854 ms** | 20,616,790 | 16,282 ms | Identical |
| `all18` | 19,301,243 | **13,009 ms** | 16,667,413 | 15,156 ms | Identical |

- Also tested `d1 = 16, tail <= 1` on `practice/i009` across all 6 views (15M cap/view): both 1-axis (`10.5–12.3 s`/view) and 3-axis (`14.3–18.0 s`/view) aborted at 15M without reaching `sol1`.
- **Decision:** Keep **1-axis Stage 1b WASM**; in general Stage 1b (`maxTail = 3..7`), `rem1 + maxTail <= 9` triggers too shallowly in the tree to offset the 3x move-update overhead, making 1-axis **16%–84% faster** in wall time with identical solutions.

### 3.2 Experiment 2 — `CP + FRtoBR` PDB Depth Distribution & Stage-2 Ablations
Built the full $D_{4h}$-reduced `CP_CLS × FRtoBR` PDB (`2,768 × 11,880 = 32,883,840` states = `31.36 MiB`, build time **`6,003.2 ms`** on top of base `5,352 ms` init):
- **Depth distribution:** `d=1`: 4, `d=2`: 23, `d=3`: 243, `d=4`: 2,926, `d=5`: 34,790, `d=6`: 409,386, `d=7`: 4,255,016, `d=8`: **20,912,140** (`63.6%`), `d=9`: **7,268,927** (`22.1%`), `d=10`: **384** (`0.001%`), `d=11`: **0**.
- **Stage-2 node & time comparison:**
  - `i009 INV lim=15`: `1,085,892` nodes (`1,241.7 ms`) without vs `1,079,856` (`1,970.2 ms`, `-0.56%` nodes, `+58.7%` slower) with `CP+FRtoBR`.
  - `i009 INV lim=16`: `15,453,327` nodes (`25,247.5 ms`) without vs `15,346,046` (`35,686.2 ms`, `-0.69%` nodes, `+41.3%` slower) with `CP+FRtoBR`.
  - `mix3/i009 FWD lim=15`: `2,274,577` nodes (`5,504.3 ms`) without vs `2,218,194` (`5,893.7 ms`, `-2.48%` nodes, `+7.1%` slower) with `CP+FRtoBR`.
- **Other pruning ablations tested and rejected:**
  - *3-axis `CornerPDB`:* `0` additional prunes (`c1=0, c2=0`) because corner state `(cp, co)` is $C_3$-isomorphic across axes.
  - *`2-bit Depth-10 p1` (`<=8, 9, 10, >=11`):* `13,935 ms` build (`3.77M` states at `>=11`); `i009 INV lim=16` `15.45M -> 15.27M` (`-1.17%`), slower net time (`24.7 s -> 28.0 s`) because `<=8` loses the `d=8` distinction at `rem1=7`.
- **Decision:** Reject `CP+FRtoBR`, 3-axis `CornerPDB`, and `Depth-10 p1` — `3-axis 2-bit Depth-9 p1 + CornerPDB` already captures slice membership and orientations across all 3 axes.

### 3.3 Experiment 3 — Suboptimal-Cube Scan & Root Causes in `v2`
Profiled every cube across `practice`, `mix1`, `mix2`, `mix3`, and `all18` where `v2` exceeded `L` or `opt`:

| Cube | $L$ | `v2` Len | Best Found | Route / Class | Why `v2` Missed It |
|---|---:|---:|---:|---|---|
| `practice/i009` | 18 | 18 | **17** | `Stage 2 lim=17` (`INV`: `R B'`, rank 17/243 by `n12`) | `GLOBAL_S2_BUDGET=2.5M`; full `lim=16` (`15.45M`) + `lim=17` (`11.56M` on `ax=2`) exceeded budget |
| `mix3/i009` | 16 | 19 | **16** | `Stage 1b d1=13, tail<=5` (`vi=1`, **655,950** nodes) | `T2a` capped at `500K`; `T2b` exhausted `18M` on `i001, i002, i004` before reaching `i009` (`+17,815` pts!) |
| `mix3/i001` | 18 | 19 | **18** | `Stage 1b d1=13, tail<=5` (`vi=4`, **911,428** nodes) | `T2b` missed under `v2` Stage 2 / `T2b` order (`+6,479` pts) |
| `mix3/i010` | 18 | 19 | 19 | `S1b d1=14, t<=4` (`vi=1`, `2.07M` nodes -> `18`) | Above `T3` `150K` cap; left at 19 to protect budget |
| `mix2/i002` | 16 | 17 | **15** | `Stage 2 lim=15` (`INV`, **1,736,209** nodes) | `ub=17` placed after `ub>=18` cubes; `S2` left only `100K` (`+15,433` pts!) |
| `mix2/i003` | 17 | 18 | **17** | `Stage 2 lim=17` (`FWD`: `R D'`, rank 10/243 by `n12`, `1.97M` nodes) | `S2` `2.5M` budget exhausted before `lim=17` (`+6,728` pts) |
| `mix2/i008` | 17 | 18 | 18 | `S1b d1=14, t<=3` (`vi=4`, `1.74M` nodes -> `17`) | Above `T3` `350K` cap |
| `mix1/i003` | 17 | 19 | 19 | `S1b d1=13, t<=5` (`951K`) / `S2 FWD lim=17` (`416K`, rank 1/243) | `T2b` exhausted `remDeep` on `i001`; `S2` `lim=14` picked `INV` (`188K < 195K`) |
| `all18/i008` | 18 | 17 | **15** | `Stage 2 lim=15` (`<= 2.1M` nodes) | `ub=17, slack=8` only received `100K` in `v2` (`+9,135` pts!) |

---

## 4. `v3` Architecture Changes (`entry-v3-clean/` & `entry-v3/`)

1. **Fair Round-Robin `Stage 1b` (`main.ts`):**
   - `MITM_T1_VIEW_CAP = 350_000` (down from `400K` — retains all `T1` solutions while trimming `T1` nodes on cubes like `i007`).
   - Removed ineffective `Tier 2c` (`0` wins across all 50 cubes in `v2`, saving `1.2M` nodes on `practice`).
   - Raised `MITM_DEEP_BUDGET = 24_000_000` (`0` extra cost on `practice`, which stops with `12.97M` unused) and replaced greedy per-cube `Tier 2b` with **view-by-view round-robin** in two steps (`750K` then `1.0M` per aborted view on `ub >= 19`), preventing a single `i001` from starving `mix3/i009` (`655K`) and `mix3/i001` (`911K`).
2. **2-Ply Largest-Subtree-First Stage-2 Search (`Stage2Runner.runTwoPlyPrioritized` in `search.ts`):**
   - For deep targets (`ub >= 18`, `budget >= 1.5M`), instead of burning the entire budget on an unfinishable exhaustive `lim = 16` (`15–22M` nodes), probes all 243 valid 2-move prefixes at `lim = 12` (`~75–100K` nodes total), sorts prefixes descending by `lim = 12` subtree size (`np`), and searches the top `25` prefixes at `targetLim = min(17, ub - 1)` in two deterministic budget slices (`180K` then `550K`).
   - Generalized directly from IDA* subtree-size heuristic intuition: finds `practice/i009 = 17` (rank 17/243, `~3.4M` nodes) and `mix2/i003 = 17` (rank 10/243, `~1.97M` nodes).
3. **Slack-First Stage-2 Queue & Budget (`GLOBAL_S2_BUDGET = 5_800_000`, `MAX_CUBE_S2_NODES = 4_100_000`):**
   - Sorts Stage-2 queue by `slack = ub - startH` descending, tie-breaking by `ub` ascending (giving `ub == 17, slack >= 8` cubes up to `2.1M` nodes for exhaustive `lim = 15` before `ub >= 18` cubes consume the pool, recovering `mix2/i002 -> 15` and `all18/i008 -> 15`).
   - Skips futile partial `lim = 15` runs on `ub <= 17` when remaining cube budget `< 900K` after `lim = 14`.

---

## 5. Synthetic Stress Sets (`mix1`, `mix2`, `mix3`, `all18`)

| Set | `v2` Score | `v3` Score | $\Delta$ Score | Passed / Answered | Clean Wall Time (Run 1 / Run 2) | Minified Wall Time (Run 1 / Run 2) |
|---|---:|---:|---:|:---:|---:|---:|
| `mix1` | 806,501 | **806,501** | `0` | 1 / 10 | 23.287 s / 22.939 s | 23.246 s / 27.382 s |
| `mix2` | 805,506 | **827,667** | **`+22,161`** | 1 / 10 | 20.375 s / 20.633 s | 30.249 s / 30.674 s |
| `mix3` | 787,259 | **811,553** | **`+24,294`** | 1 / 10 | 22.648 s / 22.225 s | 32.911 s / 27.376 s |
| **Mixed Mean** | **799,755** | **815,240** | **`+15,485`** | 1 / 10 | **21.951 s** | **28.640 s** |
| `all18` | 913,090 | **922,225** | **`+9,135`** | 1 / 10 | 19.761 s / 20.107 s | 19.973 s / 19.634 s |

*(Note: brief host CPU throttling occurred during the `mix2`/`mix3` minified runs; all runs completed well under 36 s.)*

---

## 6. Determinism, JS/WASM Parity, Memory, Sizes & Kit Check

- **Two-run Determinism (`diff -rq`, clean & minified):**
  - Practice clean (`out3a` vs `out3b`): exit `0`, zero differing bytes (`18.018 s`, `18.174 s`).
  - Practice minified (`out3_min1` vs `out3_min2`): exit `0`, zero differing bytes (`18.507 s`, `19.058 s`).
  - Clean synthetic two-run (`out3_${s}a` vs `out3_${s}b`): exit `0` on `mix1`, `mix2`, `mix3`, `all18`.
  - Minified synthetic two-run (`out3_${s}_min1` vs `out3_${s}_min2`): exit `0` on `mix1`, `mix2`, `mix3`, `all18`.
  - Clean vs Minified parity (`out3_min1` vs `out3a`, and `out3_${s}_min1` vs `out3_${s}a`): exit `0` on all 5 sets.
- **JS vs WASM Parity (`USE_WASM = false` vs `true`):**
  - `practice`: exact node match (`s1b = 14,657,780`, `s2 = 5,800,000`), byte-identical outputs (`19,174.2 ms` WASM vs `32,022.2 ms` JS search, **1.67x** speedup).
  - `all18`: exact node match (`s1b = 19,251,243`, `s2 = 5,800,000`), byte-identical outputs (`21,384.9 ms` WASM vs `38,110.5 ms` JS search, **1.78x** speedup).
- **Startup Init, Peak Memory & Clock Audit:**
  - Startup init: `5,391–7,958 ms` (host-dependent).
  - Peak memory (`/proc/self/status` `VmHWM`): **`185,160 kB`** (~180.8 MiB, well under 512 MiB cap).
  - Zero `Date`, `performance`, `hrtime`, or `Math.random` references in `entry-v3-clean/` (verified via `grep`).
- **File Sizes (`entry-v3/`):**
  - `entry-v3/main.ts`: **22,410 bytes** (Brotli-11 single-file bundle of `88,610 B` stripped JS)
  - `entry-v3/LICENSE`: **1,065 bytes**
  - **Total:** **23,475 bytes** (`2.24%` of 1,048,576 B cap)
- **Kit Pre-Submit Check (`node kit/rubiks-cube-solver-01-run-20261129-kit/cli/makefun.mjs check --kit kit/rubiks-cube-solver-01-run-20261129-kit --repo entry-v3 --worktree`):**
  - **Result:** **5 passed, 0 failed**, 15 skipped, 5 checked at submission.
  - Passing checks: `competition_open`, `snapshot` (2 files, 23,475 bytes), `license_osi` (MIT), `entrypoint` (`main.ts`, node22), `entry_size` (23,475 bytes <= 1,048,576 bytes).
