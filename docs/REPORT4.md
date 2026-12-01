# Solver Build & Verification Report — Round 4 (`rubiks-cube-solver-01`)

**Verdict: `entry-v4` BEATS `v3` on ALL acceptance gates.**

- **Recommended Shipping Candidate (`entry-v4/`):** Minified Brotli-11 single-file bundle (`entry-v4/main.ts` **20,798 B** + `entry-v4/LICENSE` **1,065 B** = **21,863 bytes** total, `2.09%` of 1 MiB cap — **1,612 bytes smaller** than `entry-v3/`'s `23,475 B`).
- **Clean Source Archive (`entry-v4-clean/`):** **97,775 bytes** across 5 files (`LICENSE` 1,065 B, `cube.ts` 18,025 B, `tables.ts` 23,502 B, `search.ts` 42,406 B, `main.ts` 12,777 B). `cube.ts`, `tables.ts`, `search.ts`, and `LICENSE` are byte-identical to `entry-v3-clean/` (verified via `diff -q`). Verified byte-identical outputs between `entry-v4-clean/` and `entry-v4/` across `practice` and all 8 synthetic sets.
- **Experiment Archive (`exp4/`):** Reproducible simulation ([`sim_v4.ts`](file:///home/hatch/workspace/makefun-rubiks/exp4/sim_v4.ts)) and bundler ([`build_v4.mjs`](file:///home/hatch/workspace/makefun-rubiks/exp4/build_v4.mjs)).
- **Banked Builds Untouched:** `entry/`, `entry-clean/`, `entry-v2/`, `entry-v2-clean/`, `entry-v3/`, `entry-v3-clean/`, `entry-submit/`, and `entry-submit-v2/` were never modified. Nothing was submitted.

---

## 1. Acceptance Gates Summary

| Gate | Requirement | `v3` (`entry-v3/`) | `v4` (`entry-v4/` & `entry-v4-clean/`) | Status |
|---|---|---:|---:|---|
| **Practice Score** | Exactly `843,270` (10/10 opt) | 843,270 | **843,270** (`+0`, **10/10 exact HTM opt**) | **PASS** |
| **Old Synthetic Sets (`mix1..3`, `all18`)** | Every set `>= v3` | — | **All >= v3** (`+20,450` sum) | **PASS** |
| — `mix1` | `>= 806,501` | 806,501 | **818,923** (`+12,422`) | **PASS** |
| — `mix2` | `>= 827,667` | 827,667 | **835,695** (`+8,028`) | **PASS** |
| — `mix3` | `>= 811,553` | 811,553 | **811,553** (`+0`) | **PASS** |
| — `all18` | `>= 922,225` | 922,225 | **922,225** (`+0`) | **PASS** |
| **Fresh Synthetic Sets (`mix4..6`, `all18_2`)** | `>= v3` & target sim levels | — | **All >= v3** (`+37,766` sum) | **PASS** |
| — `mix4` | `>= 777,921` | 777,921 | **784,915** (`+6,994`) | **PASS** |
| — `mix5` | `>= 836,229` (v3: 829,236) | 829,236 | **842,193** (`+12,957` vs v3) | **PASS** |
| — `mix6` | `>= 781,567` (v3: 763,752) | 763,752 | **781,567** (`+17,815` vs v3) | **PASS** |
| — `all18_2` | `>= 813,840` | 813,840 | **813,840** (`+0`) | **PASS** |
| **All-9-Sets Sum** | Beat v3 (`7,395,965`) | 7,395,965 | **7,454,181** (**`+58,216`**) | **PASS** |
| **Wall Time (all 9 sets)** | `<= 30.0 s` per set (clean) | 18.0–23.2 s | **21.86–25.05 s** clean / **21.60–25.03 s** min | **PASS** |
| **Kit Pre-Submit Check** | `5 passed / 0 failed` | 5 / 0 | **5 passed / 0 failed** | **PASS** |
| **Determinism & Parity** | Two-run `diff -rq` + clean/min | Identical | **Identical** (all 9 sets) | **PASS** |
| **Bundle Size** | `<= 23,475 B` (if no perf loss) | 23,475 B | **21,863 B** (`-1,612 B`) | **PASS** |

---

## 2. Practice Set Results & Per-Cube Breakdown

- **Practice Score (`scores4/scores.json` & `scores4_min/scores.json`):** **`843,270`** (`passed: 1`, `answered: 10`, `instances: 10`) — **10/10 exact HTM optimals**.
- `diff -rq out4a out3_min1` exited `0` (all 10 practice `solution.txt` files are byte-identical to `v3`).

| Instance | $L$ | Par | `v3` Len | `v4` Len | `v4` Points | $\Delta$ Moves |
|---|---:|---:|---:|---:|---:|---:|
| `i001` | 16 | 14 | 16 | **16** | 812.500 | 0 |
| `i002` | 17 | 15 | 17 | **17** | 822.837 | 0 |
| `i003` | 16 | 14 | 16 | **16** | 812.500 | 0 |
| `i004` | 16 | 14 | 15 | **15** | 896.889 | 0 |
| `i005` | 18 | 16 | 17 | **17** | 908.651 | 0 |
| `i006` | 16 | 14 | 16 | **16** | 812.500 | 0 |
| `i007` | 16 | 14 | 16 | **16** | 812.500 | 0 |
| `i008` | 17 | 15 | 17 | **17** | 822.837 | 0 |
| `i009` | 18 | 16 | 17 | **17** | 908.651 | 0 |
| `i010` | 17 | 15 | 17 | **17** | 822.837 | 0 |

---

## 3. Architecture & Scheduling Changes (`entry-v4-clean/main.ts`)

`cube.ts`, `tables.ts`, and `search.ts` are untouched vs `v3`. All `v4` gains come from rebalancing Stage 1b and removing Stage 2's 1.5M cutoff in `entry-v4-clean/main.ts`:

1. **Pre-T2a Fast `T3` Sweep (`MITM_FAST_T3_CAP = 50_000`):**
   - View-by-view round-robin `d1 = 14, maxT = min(3, ub - 1 - 14)` across all 6 views on `ub >= 17` cubes **before** `Tier 2a`.
   - Captures ultra-cheap `d1=14` shortcuts (`mix4/i002` `17 -> 16`, `mix6/i009` `19 -> 16`) without starving `Tier 2a`/`2b`, and records `vw.t3Aborted` so completed views are skipped in `T3a`.
   - **Verified ablation (`exp4/sim_v4.ts`):** Gating the fast sweep at `ub >= 18` instead of `ub >= 17` missed `mix4/i002` (`17 -> 16`), dropping `mix4` from `784,915` to `777,921` (`SUM = 7,447,187` vs `7,454,181`).
2. **Deep Budget & Capped Round-Robin `T3a` Before `T2b` (`MITM_DEEP_BUDGET = 26_000_000`, `MITM_T3A_BUDGET = 3_800_000`, `MITM_T3_VIEW_CAP = 350_000`):**
   - Replaces `v3`'s greedy per-cube `Tier 3` (which allowed the first cube to consume 3.0M of 3.8M and starved later cubes, and ran `Pass B maxT=4` prematurely inside `T3`).
   - Runs `T3a` (`d1 = 14, maxT = 3`, `ub >= 18`, skipping views where fast `T3` already finished) in view-by-view round-robin, capped at `3.8M` so `Tier 2b` retains headroom (`mix3` stays at `811,553`).
   - Raising `MITM_DEEP_BUDGET` from `24M` to `26M` leaves `mix1/i003` at `ub=19` entering Stage 2 so it receives the `HIGH_UB_WEIGHT = 5.0` share to solve `17` (`+12,422`), whereas `agy-round4.log` observed `28M` dropped `mix1/i003` to `18` in `T2b` and starved it behind `i001`/`i002` (`mix1` dropped to `812,195`).
3. **Post-`T2b` Mop-Up (`T3b` Before `T2low`):**
   - With any remaining `remDeep` after `Tier 2b` (`[750_000, 1_000_000]` round-robin on `ub >= 19`):
     - First runs **`T3b`**: view-by-view round-robin `d1 = 14, maxT = 4` (`MITM_T3B_CAP = 750_000`) on `ub >= 19` (`mix5/i003` and `mix5/i010` both drop `19 -> 18`, `+12,957`).
     - Then runs **`T2low`**: view-by-view round-robin `d1 = 13, maxT = 3` (`MITM_T2_LOW_CAP = 250_000`) on `ub == 17` (`mix2/i006` drops `17 -> 16`, `+8,028`).
   - Running `T3b` before `T2low` scored `842,193` on `mix5` (`7,454,181` total), whereas `agy-round4.log` observed `T2low`-first scored `836,229` on `mix5` (`7,448,217` total).
4. **Stage 2 Cutoff Removal (`ub >= 18`):**
   - Removed the `budget >= 1_500_000` gate on `runTwoPlyPrioritized` for `ub >= 18` cubes (`else if (ub >= 18)`), while retaining `HIGH_UB_WEIGHT = 5.0` and the `ub <= 17` `budget >= 900_000` guard for `lim >= 15`.

### Addressing the Four Open Issues from `ROUND4_PROMPT.md`
1. **Capped round-robin `T3a` before `T2b`:** Confirmed — `3.8M` round-robin `T3a` (`350K`/view) runs before `T2b` without starving `T2b`, holding `mix3` at `811,553` while lifting `mix6` to `781,567`.
2. **`T3a` cap >= 300K:** Set `MITM_T3_VIEW_CAP = 350_000` (identical to `v3`), preserving `practice/i008` and `practice = 843,270`.
3. **`mix6/i009` sub-budget starvation:** Solved jointly by the `50K` pre-`T2a` fast `T3` sweep (finds `mix6/i009` `19 -> 16`) and view-by-view round-robin `T3a` (`mix6` reaches `781,567`, `+17,815` vs `v3`).
4. **Fast `T3` sweep before `T2a`:** Confirmed at `50K`/view on `ub >= 17` (`MITM_FAST_T3_CAP = 50_000`), lifting `mix4` (`777,921 -> 784,915`) and `mix6` (`763,752 -> 781,567`) while keeping `mix3` at `811,553` (avoiding the `mix3` `805,074` regression noted in `agy-round4.log` for a `60K` sweep).

---

## 4. Full Benchmark Results Across All 9 Sets (`v3` vs `v4`)

| Set | `v3` Score | `v4` Score | $\Delta$ Score | Improved Cubes (`v3 -> v4`) | Clean Wall (Run 1 / Run 2) | Minified Wall |
|---|---:|---:|---:|---|---:|---:|
| `practice` | 843,270 | **843,270** | `0` | *(all 10 byte-identical)* | 22.232 s / 21.860 s | 22.017 s / 21.602 s |
| `mix1` | 806,501 | **818,923** | **`+12,422`** | `i003: 19 -> 17` | 24.426 s / 24.100 s | 23.871 s |
| `mix2` | 827,667 | **835,695** | **`+8,028`** | `i006: 17 -> 16` | 23.082 s / 23.522 s | 22.373 s |
| `mix3` | 811,553 | **811,553** | `0` | *(none)* | 24.036 s / 24.117 s | 23.600 s |
| `all18` | 922,225 | **922,225** | `0` | *(none)* | 23.927 s / 23.808 s | 23.305 s |
| `mix4` | 777,921 | **784,915** | **`+6,994`** | `i002: 17 -> 16` | 25.050 s / 24.453 s | 25.028 s |
| `mix5` | 829,236 | **842,193** | **`+12,957`** | `i003: 19 -> 18`, `i010: 19 -> 18` | 23.885 s / 24.116 s | 24.354 s |
| `mix6` | 763,752 | **781,567** | **`+17,815`** | `i009: 19 -> 16` | 23.767 s / 23.686 s | 23.420 s |
| `all18_2` | 813,840 | **813,840** | `0` | *(none)* | 24.019 s / 24.496 s | 24.165 s |
| **Total Sum** | **7,395,965** | **7,454,181** | **`+58,216`** | **6 cubes improved, 0 regressed** | **21.86–25.05 s** | **21.60–25.03 s** |

- All 9 sets scored `passed: 1`, `answered: 10`, `instances: 10`.
- `exp4/sim_v4.ts` measured startup `Init: 5.55s` and Stage 1b+2 search time `15.1–17.2s` per set (~`20.7–22.8s` standalone; single-process runs including Node startup/exit and disk I/O ran `21.60–25.05s`, comfortably under the `30.0s` local gate and `60.0s` grader cap).

---

## 5. Determinism, Parity, Memory, Sizes & Kit Check

- **Two-run Determinism (`diff -rq`):**
  - Clean `entry-v4-clean/main.ts`: exit `0` (zero differing bytes) across `practice` (`out4a` vs `out4b`) and all 8 synthetic sets (`out4_${s}a` vs `out4_${s}b`).
  - Minified `entry-v4/main.ts` on `practice` (`out4_min1` vs `out4_min2`): exit `0`.
- **Clean-vs-Minified Byte Parity (`diff -rq`):**
  - `out4_min1` vs `out4a` (`practice`) and `out4_${s}_min1` vs `out4_${s}a` (`mix1`–`mix6`, `all18`, `all18_2`): exit `0` across all 9 sets.
- **JS/WASM Kernel Unchanged:**
  - `diff -q` confirmed `cube.ts`, `tables.ts`, and `search.ts` in `entry-v4-clean/` are byte-identical to `entry-v3-clean/` (no WASM or JS kernel changes; `v3` already verified exact JS/WASM parity on `practice` and `all18`).
- **Peak Memory & Clock Audit:**
  - Peak RSS (`VmHWM` on `entry-v4/main.ts` `practice`): **`183,116 kB`** (~178.8 MiB, `34.9%` of 512 MiB cap).
  - Zero `Date`, `performance`, `hrtime`, or `Math.random` references in `entry-v4-clean/` (verified via `grep -rnE`).
- **Bundle & Clean Sizes:**
  - Minified `entry-v4/main.ts`: **20,798 bytes** (Brotli-11 base64 of `72,330 B` comment/indent-stripped JS generated by [`exp4/build_v4.mjs`](file:///home/hatch/workspace/makefun-rubiks/exp4/build_v4.mjs)).
  - `entry-v4/LICENSE`: **1,065 bytes** (MIT).
  - **Total `entry-v4/`:** **21,863 bytes** (`2.09%` of 1,048,576 B cap, **`-1,612 B`** vs `entry-v3/`'s `23,475 B`).
- **Kit Pre-Submit Check (`node kit/rubiks-cube-solver-01-run-20261129-kit/cli/makefun.mjs check --kit kit/rubiks-cube-solver-01-run-20261129-kit --repo entry-v4 --worktree`):**
  - **Result:** **5 passed, 0 failed**, 15 skipped, 5 checked at submission.
  - Passing checks: `competition_open`, `snapshot` (2 files, `21,863` bytes), `license_osi` (`MIT`), `entrypoint` (`main.ts`, `node22`), `entry_size` (`21,863 <= 1,048,576` bytes).

---

## 6. Recommendation

**Recommend `entry-v4/` over `entry-v3/` for submission.** `entry-v4/` holds `843,270` (`10/10` exact HTM optimals) on `practice`, improves 6 cubes across the 8 synthetic stress sets with zero regressions (`+58,216` total score gain), finishes every set in `21.6–25.1 s` locally, passes all determinism, parity, memory, and kit checks, and reduces the total repository size from `23,475` bytes to **`21,863` bytes**.
