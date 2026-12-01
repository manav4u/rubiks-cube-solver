import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.ts';
import {
  Stage1bRunner,
  Stage2Runner,
  buildStage1bViews,
  initLinearConstTables,
  runStage1a,
  type SolverConfig,
  type Stage1bView,
  type Stage2State,
} from './search.ts';
import { buildTables } from './tables.ts';

const CFG: SolverConfig & {
  MITM_FAST_T3_CAP: number;
  MITM_T3A_BUDGET: number;
  MITM_T3B_CAP: number;
} = {
  // Stage 1a: Two-Phase fallback
  TP_MAX_LEN: 25,
  TP_FIRST_CAP: 50_000,
  TP_POLISH_CAP: 100_000,
  TP_POLISH_MAX_D2: 10,
  // Stage 1b: 6-view 1-axis WASM/JS G1-MITM + deep-d1 small-tail
  TAIL_MAX_DEPTH: 6,
  MITM_T1_MAX_D1: 12,
  MITM_T1_VIEW_CAP: 350_000,
  MITM_T1_SKIP_UB: 15,
  MITM_FAST_T3_CAP: 50_000,
  MITM_T2_VIEW_CAP: 500_000,
  MITM_T2_LOW_CAP: 250_000,
  MITM_T3_VIEW_CAP: 350_000,
  MITM_T3_MAX4_CAP: 750_000,
  MITM_T3A_BUDGET: 3_800_000,
  MITM_T3B_CAP: 750_000,
  MITM_DEEP_BUDGET: 26_000_000,
  // Stage 2: 3-axis lockstep optimal search
  S2_SKIP_UB: 16,
  S2_LEAF_TAIL_MAX: 5,
  S2_DIR_PROBE_LIM: 14,
  S2_DIR_PROBE_CAP: 400_000,
  GLOBAL_S2_BUDGET: 5_800_000,
  MAX_CUBE_S2_NODES: 4_100_000,
  MIN_CUBE_FLOOR: 100_000,
  HIGH_UB_THRESHOLD: 18,
  HIGH_UB_WEIGHT: 5.0,
  USE_WASM: true,
};

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

type ViewEx = Stage1bView & { t3Aborted?: boolean };

interface CubeJob {
  id: string;
  cube: Cube;
  best: number[];
  views: ViewEx[];
  fwd?: Stage2State;
  inv?: Stage2State;
  startH: number;
}

function cmpUbDescIdAsc(a: CubeJob, b: CubeJob): number {
  return b.best.length !== a.best.length ? b.best.length - a.best.length : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function cmpIdAsc(a: CubeJob, b: CubeJob): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function writeSolution(id: string, moves: number[]): void {
  const dir = join(OUTPUT_DIR, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}

const ids = readdirSync(INPUT_DIR).sort();
const T = buildTables(CFG.TAIL_MAX_DEPTH);
initLinearConstTables(T, CFG.S2_LEAF_TAIL_MAX);

const jobs: CubeJob[] = [];
for (let i = 0; i < ids.length; i++) {
  const id = ids[i];
  const facelets = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const best = runStage1a(cube, T, CFG);
  writeSolution(id, best);
  jobs.push({ id, cube, best, views: [], startH: 0 });
}

// Stage 1b: WASM/JS 6-view 1-axis G1-MITM
const s1b = new Stage1bRunner(T, CFG);

// Tier 1: d1 = 0..12 (with 1-ply Tail7 at d1 <= 11)
for (let i = 0; i < jobs.length; i++) {
  const job = jobs[i];
  if (job.best.length <= CFG.MITM_T1_SKIP_UB) continue;
  job.views = buildStage1bViews(job.cube);
  for (let d1 = 0; d1 <= CFG.MITM_T1_MAX_D1 && d1 < job.best.length && job.best.length > CFG.MITM_T1_SKIP_UB; d1++) {
    const maxT = Math.min(d1 <= 11 ? 7 : CFG.TAIL_MAX_DEPTH, job.best.length - 1 - d1);
    if (maxT < 0) break;
    for (let vi = 0; vi < job.views.length && d1 < job.best.length && job.best.length > CFG.MITM_T1_SKIP_UB; vi++) {
      const cap = Math.min(CFG.MITM_T1_VIEW_CAP);
      const res = s1b.runView(job.cube, job.views[vi], d1, maxT, job.best.length, cap);
      if (d1 === CFG.MITM_T1_MAX_D1) job.views[vi].d12Nodes = res.nodes;
      if (res.found && res.found.length < job.best.length) {
        job.best = res.found;
        writeSolution(job.id, job.best);
      }
    }
  }
  job.views.sort((a, b) => a.d12Nodes - b.d12Nodes);
}

let remDeep = CFG.MITM_DEEP_BUDGET;

function runRoundRobinD1(
  list: CubeJob[],
  d1: number,
  maxTailCap: number,
  viewCap: number,
  budgetLimit: number,
  matchJob: (job: CubeJob) => boolean,
  skipView?: (vw: ViewEx) => boolean,
  onViewRes?: (vw: ViewEx, aborted: boolean) => void,
): number {
  let rem = budgetLimit;
  for (let vi = 0; vi < 6 && rem > 0; vi++) {
    for (let i = 0; i < list.length && rem > 0; i++) {
      const job = list[i];
      if (!matchJob(job)) continue;
      if (job.views.length === 0) job.views = buildStage1bViews(job.cube);
      const vw = job.views[vi];
      if (!vw || (skipView && skipView(vw))) continue;
      const maxT = Math.min(maxTailCap, job.best.length - 1 - d1);
      if (maxT < 0) continue;
      const res = s1b.runView(job.cube, vw, d1, maxT, job.best.length, Math.min(viewCap, rem));
      if (onViewRes) onViewRes(vw, res.aborted);
      rem -= res.nodes;
      if (res.found && res.found.length < job.best.length) {
        job.best = res.found;
        writeSolution(job.id, job.best);
      }
    }
  }
  return budgetLimit - rem;
}

// Fast T3 sweep (50K/view) across all 6 views on ub >= 17 before T2a
if (remDeep > 0) {
  const fastT3Jobs = jobs.filter((j) => j.best.length >= 17).sort(cmpUbDescIdAsc);
  remDeep -= runRoundRobinD1(
    fastT3Jobs,
    14,
    3,
    CFG.MITM_FAST_T3_CAP,
    remDeep,
    (j) => j.best.length >= 17,
    undefined,
    (vw, aborted) => { vw.t3Aborted = aborted; },
  );
}

// Tier 2a: d1 = 13 on high-slack cubes (ub >= 18) FIRST
const t2HighJobs = jobs.filter((j) => j.best.length >= 18).sort(cmpUbDescIdAsc);

for (let i = 0; i < t2HighJobs.length && remDeep > 0; i++) {
  const job = t2HighJobs[i];
  if (job.best.length <= 16) continue;
  if (job.views.length === 0) job.views = buildStage1bViews(job.cube);
  for (let vi = 0; vi < job.views.length && remDeep > 0 && job.best.length > 16; vi++) {
    const maxT = Math.min(CFG.TAIL_MAX_DEPTH, job.best.length - 1 - 13);
    if (maxT < 0) break;
    const cap = Math.min(CFG.MITM_T2_VIEW_CAP, remDeep);
    const res = s1b.runView(job.cube, job.views[vi], 13, maxT, job.best.length, cap);
    job.views[vi].t2Aborted = res.aborted;
    remDeep -= res.nodes;
    if (res.found && res.found.length < job.best.length) {
      job.best = res.found;
      writeSolution(job.id, job.best);
    }
  }
}

// Tier 3a: capped round-robin d1 = 14, maxT = 3 on cubes still at ub >= 18 before T2b
if (remDeep > 0) {
  const t3aJobs = jobs.filter((j) => j.best.length >= 18).sort(cmpUbDescIdAsc);
  remDeep -= runRoundRobinD1(
    t3aJobs,
    14,
    3,
    CFG.MITM_T3_VIEW_CAP,
    Math.min(remDeep, CFG.MITM_T3A_BUDGET),
    (j) => j.best.length >= 18,
    (vw) => vw.t3Aborted === false,
  );
}

// Tier 2b: view-by-view round-robin d1 = 13 pass (750K then 1.0M) on aborted views of cubes still >= 19
const t2DeepJobs = jobs.filter((j) => j.best.length >= 19).sort(cmpUbDescIdAsc);

for (const capStep of [750_000, 1_000_000]) {
  if (remDeep <= 0) break;
  remDeep -= runRoundRobinD1(
    t2DeepJobs,
    13,
    CFG.TAIL_MAX_DEPTH,
    capStep,
    remDeep,
    (j) => j.best.length >= 19,
    (vw) => !vw.t2Aborted,
    (vw, aborted) => { vw.t2Aborted = aborted; },
  );
}

// Post-T2b mop-up: T3b (d1 = 14, maxT = 4 on ub >= 19) BEFORE T2low (d1 = 13, maxT = 3 on ub == 17)
if (remDeep > 0) {
  const t3bJobs = jobs.filter((j) => j.best.length >= 19).sort(cmpUbDescIdAsc);
  remDeep -= runRoundRobinD1(t3bJobs, 14, 4, CFG.MITM_T3B_CAP, remDeep, (j) => j.best.length >= 19);
}

if (remDeep > 0) {
  const t2LowJobs = jobs.filter((j) => j.best.length === 17).sort(cmpIdAsc);
  remDeep -= runRoundRobinD1(t2LowJobs, 13, 3, CFG.MITM_T2_LOW_CAP, remDeep, (j) => j.best.length === 17);
}

// Stage 2: 3-axis lockstep optimal improver with FWD/INV selector & rollover budget
const s2 = new Stage2Runner(T, CFG);
const queue: CubeJob[] = [];
for (let i = 0; i < jobs.length; i++) {
  const job = jobs[i];
  if (job.best.length <= CFG.S2_SKIP_UB) continue;
  const prep = s2.prepareCube(job.cube);
  job.fwd = prep.fwd;
  job.inv = prep.inv;
  job.startH = prep.startH;
  queue.push(job);
}

queue.sort((a, b) => {
  const aEasy = a.best.length <= 16 ? 0 : 1;
  const bEasy = b.best.length <= 16 ? 0 : 1;
  if (aEasy !== bEasy) return aEasy - bEasy;
  if (aEasy === 0) {
    if (a.best.length !== b.best.length) return a.best.length - b.best.length;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  }
  const aSlack = a.best.length - a.startH;
  const bSlack = b.best.length - b.startH;
  if (aSlack !== bSlack) return bSlack - aSlack;
  if (a.best.length !== b.best.length) return a.best.length - b.best.length;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
});

let remGlobal = CFG.GLOBAL_S2_BUDGET;

for (let i = 0; i < queue.length && remGlobal > 0; i++) {
  const job = queue[i];
  const remCubes = queue.length - i;
  let ub = job.best.length;
  if (ub <= CFG.S2_SKIP_UB) continue;

  let share = Math.floor(remGlobal / remCubes);
  if (ub === 17 && ub - job.startH >= 8) {
    const maxReserve = remGlobal - (remCubes - 1) * CFG.MIN_CUBE_FLOOR;
    share = Math.min(2_100_000, Math.max(share, maxReserve));
  } else if (ub >= CFG.HIGH_UB_THRESHOLD && remCubes >= 2) {
    const weighted = Math.floor(share * CFG.HIGH_UB_WEIGHT);
    const maxReserve = remGlobal - (remCubes - 1) * CFG.MIN_CUBE_FLOOR;
    share = Math.min(weighted, Math.max(share, maxReserve));
  }
  let budget = Math.max(0, Math.min(CFG.MAX_CUBE_S2_NODES, remGlobal, share));
  if (budget <= 0) break;

  const fwd = job.fwd!;
  const inv = job.inv!;
  const probeLim = Math.min(CFG.S2_DIR_PROBE_LIM, ub - 1);
  const probeCap = Math.min(CFG.S2_DIR_PROBE_CAP, budget);
  const halfProbe = (probeCap / 2) | 0;

  let useInv = false;
  let startLim = job.startH;

  if (halfProbe > 0 && probeLim >= job.startH) {
    let fwdTotal = 0;
    let fwdAtLim = 0;
    let fwdAborted = false;
    let fwdAbortedLim = job.startH;
    let fwdSolved = false;

    for (let lim = job.startH; lim <= probeLim && fwdTotal < halfProbe; lim++) {
      const res = s2.runLim(fwd, false, lim, ub, halfProbe - fwdTotal);
      fwdTotal += res.nodes;
      fwdAtLim = res.nodes;
      if (res.found) {
        job.best = res.found;
        ub = job.best.length;
        writeSolution(job.id, job.best);
        fwdSolved = true;
        break;
      }
      if (res.aborted) {
        fwdAborted = true;
        fwdAbortedLim = lim;
        break;
      }
    }
    remGlobal -= fwdTotal;
    budget -= fwdTotal;

    if (!fwdSolved && ub > CFG.S2_SKIP_UB && budget > 0) {
      const invCap = Math.min(halfProbe, probeCap - fwdTotal, budget);
      if (!fwdAborted) {
        const cap = Math.min(invCap, fwdAtLim);
        if (cap > 0) {
          const res = s2.runLim(inv, true, probeLim, ub, cap);
          remGlobal -= res.nodes;
          budget -= res.nodes;
          if (res.found) {
            job.best = res.found;
            ub = job.best.length;
            writeSolution(job.id, job.best);
          } else if (!res.aborted && res.nodes < fwdAtLim) {
            useInv = true;
          }
        }
        startLim = probeLim + 1;
      } else {
        let invTotal = 0;
        let invAborted = false;
        let invSolved = false;
        for (let lim = job.startH; lim <= probeLim && invTotal < invCap; lim++) {
          const res = s2.runLim(inv, true, lim, ub, invCap - invTotal);
          invTotal += res.nodes;
          if (res.found) {
            job.best = res.found;
            ub = job.best.length;
            writeSolution(job.id, job.best);
            invSolved = true;
            break;
          }
          if (res.aborted) {
            invAborted = true;
            break;
          }
        }
        remGlobal -= invTotal;
        budget -= invTotal;
        if (!invSolved) {
          if (!invAborted) {
            useInv = true;
            startLim = probeLim + 1;
          } else {
            useInv = false;
            startLim = fwdAbortedLim;
          }
        }
      }
    }
  }

  if (ub > CFG.S2_SKIP_UB && budget > 0) {
    if (ub <= 17 && startLim < ub) {
      if (startLim < 15 || budget >= 900_000) {
        const st = useInv ? inv : fwd;
        for (let lim = startLim; lim < ub && budget > 0; lim++) {
          if (lim >= 15 && budget < 900_000) break;
          const res = s2.runLim(st, useInv, lim, ub, budget);
          remGlobal -= res.nodes;
          budget -= res.nodes;
          if (res.found) {
            job.best = res.found;
            ub = job.best.length;
            writeSolution(job.id, job.best);
            break;
          }
          if (res.aborted) break;
        }
      }
    } else if (ub >= 18) {
      const targetLim = Math.min(17, ub - 1);
      const res = s2.runTwoPlyPrioritized(job.cube, useInv, targetLim, ub, budget, (cand) => {
        job.best = cand;
        ub = cand.length;
        writeSolution(job.id, job.best);
      });
      remGlobal -= res.nodes;
      budget -= res.nodes;
    }
  }
}
