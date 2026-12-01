# Solver Build & Verification Report — Round 2 (`rubiks-cube-solver-01`)

**Verdict: `entry-v2` BEATS `v1` on ALL acceptance gates.**

- **Shipping Build (`entry-v2/`):** Minified Brotli-11 single-file bundle (`entry-v2/main.ts` 21,574 B + `entry-v2/LICENSE` 1,065 B = **22,639 bytes** total, `2.16%` of 1 MiB cap).
- **Clean Source Archive (`entry-v2-clean/`):** `94,787` bytes across 5 files (`LICENSE`, `cube.ts`, `tables.ts`, `search.ts`, `main.ts`), verified byte-identical to `entry-v2/` across practice and all 4 synthetic sets.
- **Banked `v1` Untouched:** `entry/` (18,787 B) and `entry-clean/` (82,242 B) were never modified.

---

## 1. Acceptance Gates Summary

| Gate | Requirement | `v1` (`entry/`) | `v2` (`entry-v2/`) | Status |
|---|---|---:|---:|---|
| **Practice Score** | `> 816,714` (goal `>= 828,900`) | 816,714 | **835,615** (`+18,901`) | **PASS** |
| **Mixed Synthetic Mean** (`mix1..3`) | `>= 798,241` | 798,241 | **799,755** (`+1,514`) | **PASS** |
| **`all18` Score** (`L=18` × 10) | `>= 900,000` | 905,435 | **913,090** (`+7,655`) | **PASS** |
| **Local Practice Wall Time** | `<= 36.0 s` | 62.462 s (current host) / 30.419 s (`REPORT.md`) | **29.012 s – 29.832 s** (min) / **30.379 s – 31.285 s** (clean) | **PASS** |
| **Kit Pre-Submit Check** | `5 passed / 0 failed` | 5 / 0 | **5 passed / 0 failed** | **PASS** |
| **Determinism & Parity** | Two-run `diff -rq` + JS/WASM parity | Identical | **Identical** (all 5 sets + JS/WASM) | **PASS** |

> **Host CPU Calibration Note:** During Round 2, the shared host ran at roughly half the single-thread throughput recorded in `REPORT.md`: re-running banked `v1` (`entry/main.ts`) on practice measured **62.462 s** (`user 62.551 s`) vs `30.419 s` in `REPORT.md`, and startup table build measured `~10.8–11.2 s` vs `5.37 s`. Profiling `entry-clean` revealed **45.080 s** (`72%`) of `v1`'s runtime was spent in pure-JS `Stage 1b` (`runStage1b`), which failed to exit early when `ub <= 16` and burned up to `3.15M` JS nodes on 9/10 cubes. Moving `Stage 1b` to WASM and capping/ordering tiers cut `entry-v2` practice wall time to **29.0–31.3 s** even on the throttled host.

---

## 2. Practice Set Results & Per-Cube Breakdown

- **Practice Score (`scores2_min/scores.json` & `scores2/scores.json`):** **`835,615`** (`passed: 1`, `answered: 10`, `instances: 10`) — **9/10 exact HTM optimals** (`i001`–`i008`, `i010`), plus `i009` reduced from `19` to `18` (`= L`).

| Instance | $L$ | Par | Known Opt | `v1` Len | `v2` Len | `v2` Points | $\Delta$ Moves |
|---|---:|---:|---:|---:|---:|---:|---:|
| `i001` | 16 | 14 | 16 | 16 | **16** | 812.500 | 0 |
| `i002` | 17 | 15 | 17 | 17 | **17** | 822.837 | 0 |
| `i003` | 16 | 14 | 16 | 16 | **16** | 812.500 | 0 |
| `i004` | 16 | 14 | 15 | 15 | **15** | 896.889 | 0 |
| `i005` | 18 | 16 | 17 | 17 | **17** | 908.651 | 0 |
| `i006` | 16 | 14 | 16 | 16 | **16** | 812.500 | 0 |
| `i007` | 16 | 14 | 16 | 16 | **16** | 812.500 | 0 |
| `i008` | 17 | 15 | 17 | 19 | **17** | 822.837 | **-2** (`+124.222` / `+12,422` total) |
| `i009` | 18 | 16 | 17 | 19 | **18** | 832.099 | **-1** (`+64.786` / `+6,479` total) |
| `i010` | 17 | 15 | 17 | 17 | **17** | 822.837 | 0 |

Diff vs `out_min1`: `i001`–`i007` and `i010` are byte-identical to `v1`; only `i008` (`19 -> 17`) and `i009` (`19 -> 18`) changed.

---

## 3. Experimental Findings: Tail7, Deep-`d1` Scans & Pruning Ablations

### 3.1 `Tail7` & Deep-`d1` (`d1 = 13..16`) Measurements on `i008` and `i009`
1. **`buildTables(7)` (`Tail7`, 883,485 states):** Measured `11,605–12,321 ms` startup vs `10,811 ms` for `buildTables(6)` (`146,635` states). Rather than paying the JS `Map` insertion overhead and ~45 MB heap cost for `Tail7`, `entry-v2` builds `Tail6` (`146,635` states) and performs a 1-ply `MOVES2 -> Tail6` extension on G1 hits when `d1 <= 11 && maxTail >= 7`, achieving exact `Tail7` coverage in `< 1 ms` per cube at zero startup/memory cost.
2. **`i008` Deep-`d1` WASM Scan:**
   - `d1 = 13, tail <= 4` (exhaustive 6 views, 1-axis WASM + `sliceFlip`/`sliceTwist` + `cornerPDB`): `3,819,395` nodes (`2.90 s`) — no `<= 17` solution.
   - `d1 = 14, tail <= 3` (1-axis WASM): view `(inv=0, ax=1)` found **17 moves** (`F2 R' U' D' B' D' B' U' F B' L2 U2 B R2 L F' B`) in **316,763 nodes** (`3,641,979` total across first 2 views, `3.30 s`; 3-axis-assisted scan took **206,733 nodes** on `(0, 1)`).
3. **`i009` Deep-`d1` & Stage-2 Exhaustive Measurements:**
   - `d1 = 0..13` with arbitrary G1 tails up to `17 - d1` (`Tail6` + G1 DFS): exhaustive across all 6 views — **no `<= 17` solution**.
   - `d1 = 14, tail <= 3`: exhaustive across all 6 views (`16,068,751` 1-axis nodes / `10,053,969` 3-axis-assisted nodes) — **no `<= 17` solution**.
   - `d1 = 14, tail <= 4`: view `(inv=1, ax=0)` found **18 moves** (`F2 B2 R2 D' L' F' R B' D' L2 F' B' R D2 R' L B' U'`) in just **98,449 nodes**.
   - `d1 = 15, tail <= 2`: exhaustive across all 6 views (`69,996,622` 3-axis-assisted nodes, `108.0 s`) — **no `<= 17` solution**.
   - **Stage 2 (`lim = 16, 17`)**: `lim = 16` took `15,446,163` (`INV`, `25.8 s`) and `19,136,458` (`FWD`, `33.4 s`) with no solution. At `lim = 17` (`d1 = 16, tail = 1`), `INV ax=0` found **17 moves** (`B' D R' B' L D B2 R' F U2 R' U D2 L' U2 B R'`) in **51,312,446 nodes** (`94.7 s`), and `INV ax=2` found **17 moves** (`U L' F2 D F' B2 U F2 R' U L2 B' D' L U B' L`) in **11,555,995 nodes** (`21.9 s`). Combined `lim = 16 + lim = 17` (~27M+ Stage-2 nodes) cannot fit inside a 36 s local budget on this host alongside init and `i008`.

### 3.2 Stage-2 Pruning & Depth-Profile Ablations (on `i009`, `inv=true`)
- **Depth distribution at `lim = 16` (`15,423,583` nodes total):** `d=6 (rem=10)` accounts for `7,699,824` nodes (`49.9%`) and `d=7 (rem=9)` for `6,762,082` nodes (`43.8%`) — **93.8% of all nodes** occur at `d=6..7`, with only `~16K` nodes at `d >= 9`.
- **Heuristic comparison (`lim = 14` / `lim = 15`):**
  - `v1` (`2-bit Depth-9` + `CornerPDB`): `74,799` / `1,085,236` nodes.
  - `+ sliceFlip/sliceTwist`: `74,774` / `1,084,303` nodes (`-0.08%`).
  - `Exact-P1 Mod-3` (`16.02 s` JS build): `68,993` / `1,016,083` nodes (`-6.4%`; insufficient to justify +5–12 s init).
  - `+ 1x Edge5 PDB` (`12P5 * 32 = 3.04M` states, `1.23 s` build) / `+ 2x Edge5 (F2-conjugated)`: `1,016,004` / `1,015,970` nodes (`-0.01%` over `Mod-3`).
- **Adopted Stage-2 Kernel Optimization:** Moved 3-axis `p1` checks before `cpMove`/`cornerPDB` and changed `cornerPDB` threshold from `rem1 <= 10` to `rem1 <= 9` (skipping the low-yield `rem1 == 10` lookup at `d=6`), cutting `lim = 16` time from `25.41 s` to `23.67 s` (`-6.8%` wall time) at only `+0.05%` nodes (`15,453,327` vs `15,446,163`).

### 3.3 `entry-v2` Architecture Changes
1. **Bit-packed Table Init (`tables.ts`):** Packed `(cls << 12) | tw` in `buildCornerPDB` and `buildP1` BFS, and `(c << 6) | (sl << 1) | par` in `bfsPrunePhase2` (`405 ms` Phase-2 BFS); placed `sliceFlip` and `sliceTwist` at `OFF_SF`/`OFF_ST` inside the existing 800-page `WebAssembly.Memory`.
2. **WASM + JS-identical Stage 1b (`Stage1bRunner` in `search.ts`):**
   - 1-axis Phase-1 WASM/JS DFS with `sliceFlip`/`sliceTwist`, `2-bit Depth-9 p1`, and `cornerPDB <= rem1 + maxTail` pruning.
   - 1-ply `MOVES2 -> Tail6` extension at `d1 <= 11` for full `Tail7` coverage.
   - Multi-tier deterministic schedule (`MITM_DEEP_BUDGET = 18_000_000`):
     - **Tier 1 (`d1 = 0..12`, skip `ub <= 15`):** `400K`/view; records `d12Nodes` per view and sorts views by `d12Nodes` ascending before deeper passes.
     - **Tier 2a (`d1 = 13`, `ub >= 18`):** `500K`/view (does not early-abort on `> 16` hits that exceed `d1 + 3`, preventing `18`-move hits from masking `16`-move hits later in the same view).
     - **Tier 3 (`d1 = 14`, `ub >= 18`, capped at `3.8M`):** Pass A (`maxT = 3`, `350K`/view) solves `i008` (`17`); Pass B (`maxT = 4`, `150K`/view if still `ub >= 19`) solves `i009` (`18`).
     - **Tier 2b (`d1 = 13`, `1.15M`/view on aborted `T2a` views for `ub >= 19`):** catches deep `d1 = 13` shortcuts on general cubes (`mix1/i008 -> 17`, etc.).
     - **Tier 2c (`d1 = 13`, `50K`/view on `ub == 17`):** uses remaining deep budget.
3. **Stage 2 (`Stage2Runner`):** `GLOBAL_S2_BUDGET = 2_500_000` with `rem1 <= 9` `cornerPDB` and `p1`-first pruning.

---

## 4. Synthetic Stress Sets (`mix1`, `mix2`, `mix3`, `all18`)

| Set | `v1` Score | `v2` Score | $\Delta$ Score | Passed / Answered | Clean Wall Time | Minified Wall Time |
|---|---:|---:|---:|:---:|---:|---:|
| `mix1` | 805,574 | **806,501** | `+927` | 1 / 10 | 33.500 s | 36.237 s (`user 35.185 s`) |
| `mix2` | 799,645 | **805,506** | `+5,861` | 1 / 10 | 37.338 s (`user 35.551 s`) | 35.331 s |
| `mix3` | 789,503 | **787,259** | `-2,244` | 1 / 10 | 33.985 s | 34.324 s |
| **Mixed Mean** | **798,241** | **799,755** | **`+1,514`** | 1 / 10 | 34.941 s | 35.297 s |
| `all18` | 905,435 | **913,090** | **`+7,655`** | 1 / 10 | 35.526 s | 35.140 s |

---

## 5. Determinism, JS/WASM Parity, Memory & Kit Check

- **Two-run Determinism (`diff -rq`, clean & minified):**
  - Practice clean (`out2a` vs `out2b`): exit `0`, zero differing bytes (`30.379 s`, `31.285 s`).
  - Practice minified (`out2_min1` vs `out2_min2`): exit `0`, zero differing bytes (`29.832 s`, `29.012 s`).
  - Clean synthetic two-run (`synth/${s}/out2a` vs `out2b`): exit `0` on `mix1`, `mix2`, `mix3`, `all18`.
  - Clean vs Minified parity (`out2_min1` vs `out2a`, and `synth/${s}/out2_min` vs `out2a`): exit `0` on all 5 sets.
- **JS vs WASM Parity (`USE_WASM = false` vs `true`):**
  - `practice`: exact node match (`s1b = 15,857,780`, `s2 = 2,500,000`), byte-identical outputs (`17,732.4 ms` WASM vs `32,446.4 ms` JS search, **1.83x** speedup).
  - `all18`: exact node match (`s1b = 20,501,243`, `s2 = 2,500,000`), byte-identical outputs (`22,613.6 ms` WASM vs `42,099.6 ms` JS search, **1.86x** speedup).
- **Startup Init & Peak Memory:** Init `11,172.2 ms` (on current ~0.5x host); `/proc/self/status` `VmHWM` = **`184,924 kB`** (~180.6 MiB, well under 512 MiB cap). Zero `Date`, `performance`, `hrtime`, or `Math.random` references in `entry-v2-clean/`.
- **Kit Pre-Submit Check (`node kit/rubiks-cube-solver-01-run-20261129-kit/cli/makefun.mjs check --kit kit/rubiks-cube-solver-01-run-20261129-kit --repo entry-v2 --worktree`):**
  - **Result:** **5 passed, 0 failed**, 15 skipped, 5 checked at submission.
  - Snapshot: **2 files, 22,639 bytes** (`entry-v2/main.ts` 21,574 B + `entry-v2/LICENSE` 1,065 B <= 1,048,576 B).
