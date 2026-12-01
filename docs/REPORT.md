# Solver Build & Verification Report (`rubiks-cube-solver-01`)

**Shipping Build:** Minified single-file `v2` WASM build in `entry/` (`entry/main.ts` + `entry/LICENSE`, **18,787 bytes** total).  
**Clean Source Archive:** `entry-clean/` (`82,242` bytes across 5 files; verified byte-identical to `entry/` across every test set).

---

## 1. Practice Set Results

- **Practice Score:** **`816,714`** (`passed: 1`, `answered: 10`, `instances: 10`)
  - `+251,747` vs house baseline (`564,967`)
  - `+105,876` vs interrupted pre-WASM/untuned run (`710,838`)
  - `+75,885` vs `@nuelyd` pooled two-phase (`740,829`)
  - **8 / 10 exact HTM optimals** (`i001`–`i007`, `i010`); `i008` and `i009` at `19` moves.

### Per-Cube Breakdown (`scores_min/checks.json` & `out_min1/*/solution.txt`)

| Instance | $L$ | Par | Known Opt | Solved Len | Points Earned |
|---|---:|---:|---:|---:|---:|
| `i001` | 16 | 14 | 16 | **16** | 812.500 |
| `i002` | 17 | 15 | 17 | **17** | 822.837 |
| `i003` | 16 | 14 | 16 | **16** | 812.500 |
| `i004` | 16 | 14 | 15 | **15** | 896.889 |
| `i005` | 18 | 16 | 17 | **17** | 908.651 |
| `i006` | 16 | 14 | 16 | **16** | 812.500 |
| `i007` | 16 | 14 | 16 | **16** | 812.500 |
| `i008` | 17 | 15 | 17 | **19** | 698.615 |
| `i009` | 18 | 16 | 17 | **19** | 767.313 |
| `i010` | 17 | 15 | 17 | **17** | 822.837 |

**Why `i008` and `i009` finish at 19 moves:** Exhaustive `G1-MITM6` scans across all 6 views (`3 axes × {FWD, INV}`) at `d1 <= 13` found no `<= 17` solution on either `i008` or `i009`, meaning every 17-move optimal path enters $G_1$ at `d1 >= 14` (`t <= 3`) across all 6 views. In Stage 2 (3-axis lockstep), `lim = 16` takes `22.5M` (`i008`) and `15.4M` (`i009`) internal nodes, and `lim = 17` exceeded `25M` nodes without hitting on both `FWD` and `INV`, exceeding the 40 s local / 60 s grader wall-time budget.

---

## 2. Wall Times, Kernel Speedup & Memory

- **Practice Wall Time (`entry/`, minified v2 WASM):**
  - Run 1 (`out_min1`): **`30.419 s`** (`user 30.703 s`, `sys 0.173 s`)
  - Run 2 (`out_min2`): **`30.541 s`** (`user 30.899 s`, `sys 0.163 s`)
- **Practice Wall Time (`entry-clean/`, unminified v2 WASM):**
  - Run 1 (`out1`): **`31.382 s`** (`user 31.600 s`, `sys 0.169 s`)
  - Run 2 (`out2`): **`31.272 s`** (`user 31.657 s`, `sys 0.149 s`)
- **Startup Table Init:** ~`5.37 s` (builds `CornerPDB`, `2-bit Depth-9 p1`, `G1 0..6-Tail` 146,635 states, Phase-2 fallback tables).
- **WASM vs JS Stage-2 Speedup (`i001`–`i005`, `lim = 14..15`, `10,611,622` internal nodes):**
  - JS (`v1`): `17,842 ms` (**`0.59M`** internal nodes/s)
  - WASM (`v2`): `10,011 ms` (**`1.06M`** internal nodes/s) — **`1.78x` speedup** (exceeds `>= 1.3x` gate) with exact node-count and move-sequence match.
- **Peak Memory (`/proc/self/status` `VmHWM` after table + Stage-2 init):** **`187,204 kB`** (~182.8 MiB, under 200 MB target and 512 MiB cap).

---

## 3. Determinism Verification (`diff -rq`)

All comparisons exited `0` with zero differing bytes:
- **Two-run practice determinism (minified):** `diff -rq out_min1 out_min2` -> identical.
- **Two-run practice determinism (clean):** `diff -rq out1 out2` -> identical.
- **Minified vs clean parity (practice):** `diff -rq out1 out_min1` -> identical.
- **Two-run `all18` determinism (clean):** `diff -rq synth/all18/out synth/all18/out2` -> identical.
- **Minified vs clean parity (all 4 synthetic sets):** `diff -rq synth/${s}/out synth/${s}/out_min` -> identical on `mix1`, `mix2`, `mix3`, and `all18`.
- **`v1` JS vs `v2` WASM parity:** identical on `practice` (initial CFG) and `synth/all18` (final tuned CFG).

---

## 4. Synthetic Generalization & Adversarial Stress Sets

Generated with `kit/rubiks-cube-solver-01-run-20261129-kit/program/generator/draw.ts` and scored with `score.ts`:

| Set | Seed (`sha256`) | $L$ Distribution | Score (`entry/`) | Passed / Answered | Wall Time (`entry/`) |
|---|---|---|---:|:---:|---:|
| `mix1` | `sha256("synth-mix-1")` | `18,18,17,17,17,18,16,18,16,17` | **805,574** | 1 / 10 | 33.534 s |
| `mix2` | `sha256("synth-mix-2")` | `16,16,17,17,18,17,17,17,17,17` | **799,645** | 1 / 10 | 33.353 s |
| `mix3` | `sha256("synth-mix-3")` | `18,18,18,18,16,16,16,17,16,18` | **789,503** | 1 / 10 | 32.014 s |
| **Mixed Mean** | — | — | **798,241** | 1 / 10 | 32.967 s |
| `all18` (all `L=18`) | `6f367b55067d98598b97a5c2265c10ff444ebb84d900f9549ad8d4521e8a7bbf` | `18` × 10 (`par=16`) | **905,435** | 1 / 10 | 30.103 s |

- On `all18`, every cube solved in `<= 18` moves (3 × 16 moves, 3 × 17 moves, 4 × 18 moves), scoring **905,435** (+73,435 over the `832,000` pass bar).

---

## 5. Final `CFG` Constants (`entry-clean/main.ts` & Bundled `entry/main.ts`)

| Constant | Value | Role |
|---|---:|---|
| `TP_MAX_LEN` | `25` | Stage 1a fallback max length |
| `TP_FIRST_CAP` | `50_000` | Stage 1a initial solve cap |
| `TP_POLISH_CAP` | `200_000` | Stage 1a 6-view quick polish cap |
| `TP_POLISH_MAX_D2` | `10` | Stage 1a polish max Phase-2 depth |
| `TAIL_MAX_DEPTH` | `6` | Exact $G_1$ tail lookup depth (`146,635` states) |
| `MITM6_MAX_D1` | `13` | Stage 1b 6-view `G1-MITM6` max Phase-1 depth |
| `MITM6_NODE_CAP` | `3_150_000` | Stage 1b Phase-1 node cap per cube |
| `MITM6_SKIP_UB` | `16` | Skip Stage 1b when `best.length <= 16` |
| `S2_SKIP_UB` | `16` | Skip Stage 2 when `best.length <= 16` |
| `S2_LEAF_TAIL_MAX` | `5` | Stage 2 `FastLeaf` tail depth |
| `S2_DIR_PROBE_LIM` | `14` | Stage 2 `FWD/INV` tree-size probe depth |
| `S2_DIR_PROBE_CAP` | `400_000` | Combined `FWD + INV` probe node cap |
| `GLOBAL_S2_BUDGET` | `2_500_000` | Stage 2 total internal-node budget |
| `MAX_CUBE_S2_NODES` | `2_500_000` | Stage 2 per-cube internal-node cap |
| `MIN_CUBE_FLOOR` | `100_000` | Rollover reserve floor per remaining cube |
| `HIGH_UB_THRESHOLD` | `18` | High-slack cube priority threshold |
| `HIGH_UB_WEIGHT` | `10.0` | Rollover share multiplier for `ub >= 18` |
| `USE_WASM` | `true` | Hand-assembled `v2` WASM Stage-2 DFS kernel |

---

## 6. File Sizes & Kit Pre-Submit Check

### Shipping Build (`entry/`)
- `entry/LICENSE`: **1,065 bytes**
- `entry/main.ts`: **17,722 bytes** (Brotli-11 compressed single-file bundle of `cube.ts`, `tables.ts`, `search.ts`, `main.ts`)
- **Total:** **18,787 bytes** (`18.3 KiB`, `1.79%` of 1 MiB cap)

### Clean Archive (`entry-clean/`)
- `entry-clean/LICENSE`: 1,065 bytes
- `entry-clean/cube.ts`: 18,025 bytes
- `entry-clean/tables.ts`: 22,969 bytes
- `entry-clean/search.ts`: 33,020 bytes
- `entry-clean/main.ts`: 7,163 bytes
- **Total:** **82,242 bytes** (`80.3 KiB`)

### Kit Check (`node kit/rubiks-cube-solver-01-run-20261129-kit/cli/makefun.mjs check --kit kit/rubiks-cube-solver-01-run-20261129-kit --repo entry --worktree`)
- **Result:** **5 passed, 0 failed**, 15 skipped (transcript gate not bound), 5 checked at submission.
- Passing checks: `competition_open`, `snapshot` (2 files, 18,787 bytes), `license_osi` (MIT), `entrypoint` (`main.ts`, node22), `entry_size` (18,787 bytes <= 1,048,576 bytes).

---

## 7. Ship Decision

Per `RESEARCH.md` Section 8.5, both the clean build (`entry-clean/`) and the minified single-file build (`entry/`) pass every check with byte-identical outputs across practice and all 4 synthetic stress sets. **The minified single-file `entry/` build (`18,787` bytes) ships.**
