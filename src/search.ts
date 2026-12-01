// Stages 1a (6-view Two-Phase), 1b (WASM/JS 6-view G1-MITM + deep-d1), and 2 (3-axis lockstep IDA* + FWD/INV selector).

import {
  AXIS_MOVE,
  AXIS_SYM,
  Cube,
  INV_MOVE,
  MOVES18,
  NEXT_MOVES,
  conjugateCube,
  cornerParity,
  getFlip,
  getPerm4,
  getPerm8,
  getPermIdx,
  getSlice,
  getTwist,
  invCube,
  simplifyMoves,
} from './cube.ts';
import {
  IN_MOVES2,
  MOVES2,
  N_SLICE,
  NEXT2,
  OFF_AXIS_MOVE,
  OFF_CORNER_PDB,
  OFF_CP_CS,
  OFF_CP_MOVE,
  OFF_FLIP_MOVE,
  OFF_FS_CS,
  OFF_HMAP,
  OFF_NEXT_LEN,
  OFF_NEXT_LIST,
  OFF_P1,
  OFF_PATH,
  OFF_SF,
  OFF_SLICE_MOVE,
  OFF_ST,
  OFF_TWIST_MOVE,
  OFF_TWIST_SYM,
  PARITY_MOVE,
  WASM_PAGES,
  type Tables,
} from './tables.ts';

export interface SolverConfig {
  TP_MAX_LEN: number;
  TP_FIRST_CAP: number;
  TP_POLISH_CAP: number;
  TP_POLISH_MAX_D2: number;
  TAIL_MAX_DEPTH: number;
  MITM_T1_MAX_D1: number;
  MITM_T1_VIEW_CAP: number;
  MITM_T1_SKIP_UB: number;
  MITM_T2_VIEW_CAP: number;
  MITM_T2_LOW_CAP: number;
  MITM_T3_VIEW_CAP: number;
  MITM_T3_MAX4_CAP: number;
  MITM_DEEP_BUDGET: number;
  S2_SKIP_UB: number;
  S2_LEAF_TAIL_MAX: number;
  S2_DIR_PROBE_LIM: number;
  S2_DIR_PROBE_CAP: number;
  GLOBAL_S2_BUDGET: number;
  MAX_CUBE_S2_NODES: number;
  MIN_CUBE_FLOOR: number;
  HIGH_UB_THRESHOLD: number;
  HIGH_UB_WEIGHT: number;
  USE_WASM: boolean;
}

const HMAP = new Uint8Array([0, 8, 9, 10]);
const MOVE_FACE = new Uint8Array([0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5]);

function invertMoveSeq(moves: number[]): number[] {
  const out = new Array<number>(moves.length);
  for (let i = 0; i < moves.length; i++) out[i] = INV_MOVE[moves[moves.length - 1 - i]];
  return out;
}

function unconjugateSeq(moves: ArrayLike<number>, axis: number): number[] {
  const map = AXIS_MOVE[(3 - axis) % 3];
  const out = new Array<number>(moves.length);
  for (let i = 0; i < moves.length; i++) out[i] = map[moves[i]];
  return out;
}

function makeViewCube(orig: Cube, axis: number, isInv: boolean): Cube {
  const base = isInv ? invCube(orig) : orig;
  return axis === 0 ? base.clone() : conjugateCube(base, AXIS_SYM[axis]);
}

export function toOrigCandidate(orig: Cube, viewMoves: number[], axis: number, isInv: boolean): number[] | null {
  let moves = axis === 0 ? viewMoves : unconjugateSeq(viewMoves, axis);
  if (isInv) moves = invertMoveSeq(moves);
  moves = simplifyMoves(moves);
  if (!orig.clone().apply(moves).isSolved()) return null;
  return moves;
}

// ---------------------------------------------------------------- WASM bytecode helpers

const uleb = (n: number): number[] => {
  const out: number[] = [];
  do {
    let b = n & 0x7f;
    n >>>= 7;
    if (n !== 0) b |= 0x80;
    out.push(b);
  } while (n !== 0);
  return out;
};
const sleb = (n: number): number[] => {
  const out: number[] = [];
  let more = true;
  while (more) {
    let b = n & 0x7f;
    n >>= 7;
    if ((n === 0 && (b & 0x40) === 0) || (n === -1 && (b & 0x40) !== 0)) more = false;
    else b |= 0x80;
    out.push(b);
  }
  return out;
};
const wStr = (s: string): number[] => [s.length, ...Array.from(s, (ch) => ch.charCodeAt(0))];
const wSec = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const wVec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];

const I32 = 0x7f, VOID = 0x40;
const funcType = (nParams: number, hasRet = true): number[] => [
  0x60, ...uleb(nParams), ...new Array(nParams).fill(I32), ...(hasRet ? [1, I32] : [0]),
];

const BLOCK = 0x02, LOOP = 0x03, IF = 0x04, END = 0x0b;
const BR = 0x0c, BR_IF = 0x0d, RETURN = 0x0f, CALL = 0x10;
const LOCAL_GET = 0x20, LOCAL_SET = 0x21, LOCAL_TEE = 0x22;
const GLOBAL_GET = 0x23, GLOBAL_SET = 0x24;
const LOAD32 = 0x28, LOAD8_U = 0x2d, LOAD16_U = 0x2f, STORE8 = 0x3a;
const I32_CONST = 0x41, I32_EQZ = 0x45, I32_GT_S = 0x4a, I32_GE_S = 0x4e, I32_LE_S = 0x4c;
const I32_ADD = 0x6a, I32_SUB = 0x6b, I32_MUL = 0x6c, I32_AND = 0x71, I32_OR = 0x72;
const I32_SHL = 0x74, I32_SHR_U = 0x76;

const ic = (n: number): number[] => [I32_CONST, ...sleb(n)];
const lg = (i: number): number[] => [LOCAL_GET, ...uleb(i)];
const ls = (i: number): number[] => [LOCAL_SET, ...uleb(i)];
const lt = (i: number): number[] => [LOCAL_TEE, ...uleb(i)];
const gg = (i: number): number[] => [GLOBAL_GET, ...uleb(i)];
const gs = (i: number): number[] => [GLOBAL_SET, ...uleb(i)];
const l8 = (off: number): number[] => [LOAD8_U, 0, ...uleb(off)];
const l16 = (off: number): number[] => [LOAD16_U, 1, ...uleb(off)];
const l32 = (off: number): number[] => [LOAD32, 2, ...uleb(off)];
const s8 = (off: number): number[] => [STORE8, 0, ...uleb(off)];

// ---------------------------------------------------------------- Stage 1a: 6-view Two-Phase

function solveTwoPhaseView(
  c: Cube,
  T: Tables,
  maxLength: number,
  nodeCap: number,
  first: boolean,
  maxD2: number,
): number[] | null {
  const flip0 = getFlip(c);
  const twist0 = getTwist(c);
  const frtobr0 = getPermIdx(c.ep, 8, 11, 11, true);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(c);
  const urftodlf0 = getPermIdx(c.cp, 0, 5, 7);
  const urtoul0 = getPermIdx(c.ep, 0, 2, 11);
  const ubtodf0 = getPermIdx(c.ep, 3, 5, 11);

  const path = new Int8Array(64);
  let best: number[] | null = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  const {
    flipMove,
    twistMove,
    sliceMove,
    FRtoBR,
    URFtoDLF,
    URtoDF,
    URtoUL,
    UBtoDF,
    merge,
    sliceTwist,
    sliceFlip,
    sliceURFtoDLFParity,
    sliceURtoDFParity,
  } = T;

  function phase2(
    depth: number,
    togo: number,
    urtodf: number,
    urftodlf: number,
    frtobr: number,
    parity: number,
    last: number,
  ): boolean {
    if (++spent > nodeCap) {
      stop = true;
      return false;
    }
    const d2 = Math.max(
      sliceURtoDFParity[((urtodf * 24 + frtobr) << 1) | parity],
      sliceURFtoDLFParity[((urftodlf * 24 + frtobr) << 1) | parity],
    );
    if (togo === 0) return d2 === 0;
    if (d2 > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (
        phase2(
          depth + 1,
          togo - 1,
          URtoDF[urtodf * 18 + m],
          URFtoDLF[urftodlf * 18 + m],
          FRtoBR[frtobr * 18 + m],
          PARITY_MOVE[parity][m],
          MOVE_FACE[m],
        )
      ) {
        return true;
      }
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1: number): void {
    let urftodlf = urftodlf0;
    let frtobr = frtobr0;
    let parity = parity0;
    let urtoul = urtoul0;
    let ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = URFtoDLF[urftodlf * 18 + m];
      frtobr = FRtoBR[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urtoul = URtoUL[urtoul * 18 + m];
      ubtodf = UBtoDF[ubtodf * 18 + m];
    }
    const urtodf = merge[urtoul * 336 + ubtodf];
    if (urtodf < 0) return;
    const last = d1 === 0 ? 6 : MOVE_FACE[path[d1 - 1]];
    const d2min = Math.max(
      sliceURtoDFParity[((urtodf * 24 + frtobr) << 1) | parity],
      sliceURFtoDLFParity[((urftodlf * 24 + frtobr) << 1) | parity],
    );
    const d2Limit = Math.min(maxD2, bestLen - 1 - d1);
    for (let d2 = d2min; d2 <= d2Limit; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (first) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth: number, togo: number, flip: number, twist: number, slice: number, last: number): void {
    if (++spent > nodeCap) {
      stop = true;
      return;
    }
    const d1 = Math.max(sliceFlip[flip * N_SLICE + slice], sliceTwist[twist * N_SLICE + slice]);
    if (togo === 0) {
      if (d1 === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (d1 > togo) return;
    const next = NEXT_MOVES[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(
        depth + 1,
        togo - 1,
        flipMove[flip * 18 + m],
        twistMove[twist * 18 + m],
        sliceMove[slice * 18 + m],
        MOVE_FACE[m],
      );
      if (stop) return;
    }
  }

  const h0 = Math.max(sliceFlip[flip0 * N_SLICE + slice0], sliceTwist[twist0 * N_SLICE + slice0]);
  for (let d1 = h0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return best;
}

export function runStage1a(orig: Cube, T: Tables, cfg: SolverConfig): number[] {
  let best: number[] | null = null;
  for (const d2Cap of [10, 12, 16, 32]) {
    const cap = d2Cap <= 12 ? cfg.TP_FIRST_CAP : 500_000;
    const maxLen = d2Cap <= 12 ? cfg.TP_MAX_LEN : 32;
    for (let inv = 0; inv <= 1 && !best; inv++) {
      for (let axis = 0; axis < 3 && !best; axis++) {
        const vc = makeViewCube(orig, axis, inv === 1);
        const res = solveTwoPhaseView(vc, T, maxLen, cap, true, d2Cap);
        if (res) best = toOrigCandidate(orig, res, axis, inv === 1);
      }
    }
    if (best) break;
  }
  if (!best) throw new Error('Stage 1a failed to solve cube');

  for (let inv = 0; inv <= 1; inv++) {
    for (let axis = 0; axis < 3; axis++) {
      const vc = makeViewCube(orig, axis, inv === 1);
      const res = solveTwoPhaseView(vc, T, best.length - 1, cfg.TP_POLISH_CAP, false, cfg.TP_POLISH_MAX_D2);
      if (res) {
        const cand = toOrigCandidate(orig, res, axis, inv === 1);
        if (cand && cand.length < best.length) best = cand;
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------- Shared G1 Tail Reconstruction

function lookupAndReconstructTail(c: Cube, T: Tables, maxTail: number): number[] | null {
  const cp = getPerm8(c.cp);
  const ep8 = getPerm8(c.ep);
  const ep4 = getPerm4(c.ep);
  const key = (cp * 40320 + ep8) * 24 + ep4;
  const v = T.tailMap.get(key);
  if (v === undefined) return null;
  const dist = v >>> 8;
  if (dist > maxTail) return null;
  const tail = new Array<number>(dist);
  const cur = c.clone();
  for (let i = 0; i < dist; i++) {
    const k = (getPerm8(cur.cp) * 40320 + getPerm8(cur.ep)) * 24 + getPerm4(cur.ep);
    const val = T.tailMap.get(k);
    if (val === undefined) return null;
    const m = val & 0xff;
    tail[i] = m;
    cur.turn(m);
  }
  return tail;
}

// ---------------------------------------------------------------- Stage 1b: 6-View 1-Axis WASM/JS G1-MITM

export interface Stage1bView {
  axis: number;
  isInv: boolean;
  vc: Cube;
  cp: number;
  fl: number;
  sl: number;
  tw: number;
  d12Nodes: number;
  t2Aborted: boolean;
}

export function buildStage1bViews(orig: Cube): Stage1bView[] {
  // Alternating INV / FWD across the 3 axes: (1,0), (0,0), (1,1), (0,1), (1,2), (0,2)
  const views: Stage1bView[] = [];
  for (let axis = 0; axis < 3; axis++) {
    for (let inv = 1; inv >= 0; inv--) {
      const vc = makeViewCube(orig, axis, inv === 1);
      views.push({
        axis,
        isInv: inv === 1,
        vc,
        cp: getPerm8(vc.cp),
        fl: getFlip(vc),
        sl: getSlice(vc),
        tw: getTwist(vc),
        d12Nodes: 0,
        t2Aborted: false,
      });
    }
  }
  return views;
}

function buildStage1bWasm(mem: WebAssembly.Memory, onG1: (depth: number, cp: number) => number) {
  // globals: 0:gNodes, 1:gMaxNodes, 2:gAborted, 3:gMaxTail
  // params: 0:depth, 1:rem, 2:last, 3:cp, 4:fl, 5:sl, 6:tw
  // locals (15): 7:rem1, 8:nextLen, 9:nextBase, 10:k, 11:m, 12:cpBase, 13:flBase, 14:slBase, 15:twBase, 16:ncp, 17:nfl, 18:nsl, 19:ntw, 20:tmp, 21:remTot
  const dfsBody: number[] = [
    ...uleb(1), ...uleb(15), I32,
    ...gg(0), ...ic(1), I32_ADD, ...lt(20), ...gs(0),
    ...lg(20), ...gg(1), I32_GT_S,
    IF, VOID, ...ic(1), ...gs(2), ...ic(0), RETURN, END,

    // rem == 0 (only when d1 == 0)
    ...lg(1), I32_EQZ,
    IF, VOID,
      ...lg(4), ...lg(5), I32_OR, ...lg(6), I32_OR, I32_EQZ,
      IF, VOID,
        ...lg(3), ...ic(2), I32_SHL, ...l32(OFF_CP_CS),
        ...ic(4), I32_SHR_U, ...ic(2187), I32_MUL,
        ...l8(OFF_CORNER_PDB),
        ...gg(3), I32_LE_S,
        IF, VOID,
          ...ic(0), ...lg(3), CALL, 0,
          IF, VOID, ...ic(1), RETURN, END,
        END,
      END,
      ...ic(0), RETURN,
    END,

    ...lg(1), ...ic(1), I32_SUB, ...ls(7),
    ...lg(2), ...l8(OFF_NEXT_LEN), ...ls(8),
    ...lg(2), ...ic(5), I32_SHL, ...ic(OFF_NEXT_LIST), I32_ADD, ...ls(9),
    ...lg(3), ...ic(18), I32_MUL, ...ls(12),
    ...lg(4), ...ic(18), I32_MUL, ...ls(13),
    ...lg(5), ...ic(18), I32_MUL, ...ls(14),
    ...lg(6), ...ic(18), I32_MUL, ...ls(15),

    // rem1 == 0: check (nfl | nsl | ntw) == 0 && cornerPDB(ncp, 0) <= gMaxTail
    ...lg(7), I32_EQZ,
    IF, VOID,
      ...ic(0), ...ls(10),
      BLOCK, VOID,
        LOOP, VOID,
          ...lg(10), ...lg(8), I32_GE_S, BR_IF, 1,
          ...lg(9), ...lg(10), I32_ADD, ...l8(0), ...ls(11),
          ...lg(13), ...lg(11), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_FLIP_MOVE), ...ls(17),
          ...lg(14), ...lg(11), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_SLICE_MOVE), ...ls(18),
          ...lg(15), ...lg(11), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_TWIST_MOVE), ...ls(19),
          ...lg(17), ...lg(18), I32_OR, ...lg(19), I32_OR, I32_EQZ,
          IF, VOID,
            ...lg(12), ...lg(11), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_CP_MOVE), ...ls(16),
            ...lg(16), ...ic(2), I32_SHL, ...l32(OFF_CP_CS),
            ...ic(4), I32_SHR_U, ...ic(2187), I32_MUL,
            ...l8(OFF_CORNER_PDB),
            ...gg(3), I32_LE_S,
            IF, VOID,
              ...lg(0), ...lg(11), ...s8(OFF_PATH),
              ...lg(0), ...ic(1), I32_ADD, ...lg(16), CALL, 0,
              IF, VOID, ...ic(1), RETURN, END,
            END,
          END,
          ...lg(10), ...ic(1), I32_ADD, ...ls(10),
          BR, 0,
        END,
      END,
      ...ic(0), RETURN,
    END,

    // general loop (rem1 >= 1)
    ...lg(7), ...gg(3), I32_ADD, ...ls(21),
    ...ic(0), ...ls(10),
    BLOCK, VOID,
      LOOP, VOID,
        ...lg(10), ...lg(8), I32_GE_S, BR_IF, 1,
        BLOCK, VOID,
          ...lg(9), ...lg(10), I32_ADD, ...l8(0), ...ls(11),
          ...lg(13), ...lg(11), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_FLIP_MOVE), ...ls(17),
          ...lg(14), ...lg(11), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_SLICE_MOVE), ...ls(18),
          ...lg(17), ...ic(N_SLICE), I32_MUL, ...lg(18), I32_ADD, ...l8(OFF_SF),
          ...lg(7), I32_GT_S, BR_IF, 0,
          ...lg(15), ...lg(11), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_TWIST_MOVE), ...ls(19),
          ...lg(19), ...ic(N_SLICE), I32_MUL, ...lg(18), I32_ADD, ...l8(OFF_ST),
          ...lg(7), I32_GT_S, BR_IF, 0,
          ...lg(7), ...ic(9), I32_LE_S,
          IF, VOID,
            ...lg(18), ...ic(11), I32_SHL, ...lg(17), I32_OR, ...ic(2), I32_SHL, ...l32(OFF_FS_CS), ...lt(20),
            ...ic(4), I32_SHR_U, ...ic(2187), I32_MUL,
            ...lg(20), ...ic(15), I32_AND, ...ic(2187), I32_MUL, ...lg(19), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_TWIST_SYM),
            I32_ADD, ...lt(20),
            ...ic(2), I32_SHR_U, ...l8(OFF_P1),
            ...lg(20), ...ic(3), I32_AND, ...ic(1), I32_SHL, I32_SHR_U,
            ...ic(3), I32_AND, ...l8(OFF_HMAP),
            ...lg(7), I32_GT_S, BR_IF, 1,
          END,
          ...lg(12), ...lg(11), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_CP_MOVE), ...ls(16),
          ...lg(21), ...ic(10), I32_LE_S,
          IF, VOID,
            ...lg(16), ...ic(2), I32_SHL, ...l32(OFF_CP_CS), ...lt(20),
            ...ic(4), I32_SHR_U, ...ic(2187), I32_MUL,
            ...lg(20), ...ic(15), I32_AND, ...ic(2187), I32_MUL, ...lg(19), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_TWIST_SYM),
            I32_ADD, ...l8(OFF_CORNER_PDB),
            ...lg(21), I32_GT_S, BR_IF, 1,
          END,
          ...lg(0), ...lg(11), ...s8(OFF_PATH),
          ...lg(0), ...ic(1), I32_ADD,
          ...lg(7),
          ...lg(11), ...ic(171), I32_MUL, ...ic(9), I32_SHR_U,
          ...lg(16), ...lg(17), ...lg(18), ...lg(19),
          CALL, 1,
          IF, VOID, ...ic(1), RETURN, END,
          ...gg(2), IF, VOID, ...ic(0), RETURN, END,
        END,
        ...lg(10), ...ic(1), I32_ADD, ...ls(10),
        BR, 0,
      END,
    END,
    ...ic(0), END,
  ];

  const runBody: number[] = [
    0, ...ic(0), ...gs(0), ...lg(6), ...gs(1), ...ic(0), ...gs(2), ...lg(5), ...gs(3),
    ...ic(0), ...lg(0), ...ic(6), ...lg(1), ...lg(2), ...lg(3), ...lg(4), CALL, 1, END,
  ];
  const types = wVec([funcType(2), funcType(7), funcType(7), funcType(0)]);
  const imports = wVec([
    [...wStr('env'), ...wStr('mem'), 0x02, 0x01, ...uleb(WASM_PAGES), ...uleb(WASM_PAGES)],
    [...wStr('env'), ...wStr('g1'), 0x00, 0x00],
  ]);
  const funcs = [4, 1, 2, 3, 3];
  const globals = wVec([[I32, 1, ...ic(0), END], [I32, 1, ...ic(0), END], [I32, 1, ...ic(0), END], [I32, 1, ...ic(0), END]]);
  const exports = wVec([[...wStr('dfs'), 0, 2], [...wStr('getNodes'), 0, 3], [...wStr('getAborted'), 0, 4]]);
  const codes = wVec([dfsBody, runBody, [0, ...gg(0), END], [0, ...gg(2), END]].map((b) => [...uleb(b.length), ...b]));
  const bytes = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...wSec(1, types), ...wSec(2, imports), ...wSec(3, funcs), ...wSec(6, globals), ...wSec(7, exports), ...wSec(10, codes)]);
  return new WebAssembly.Instance(new WebAssembly.Module(bytes), { env: { mem, g1: onG1 } }).exports as {
    dfs: (rem: number, cp: number, fl: number, sl: number, tw: number, maxTail: number, maxNodes: number) => number;
    getNodes: () => number;
    getAborted: () => number;
  };
}

export class Stage1bRunner {
  private T: Tables;
  private cfg: SolverConfig;
  private curOrig!: Cube;
  private curVw!: Stage1bView;
  private curMaxTail = 6;
  private curBestLen = 99;
  private foundSolution: number[] | null = null;
  private tmpEp = new Uint8Array(12);
  private tmpEp2 = new Uint8Array(12);
  private tmpEp3 = new Uint8Array(12);
  private wasm: ReturnType<typeof buildStage1bWasm>;
  private runJS: (d1: number, cp: number, fl: number, sl: number, tw: number, maxTail: number, budget: number) => { hit: number; nodes: number; aborted: boolean };

  constructor(T: Tables, cfg: SolverConfig) {
    this.T = T;
    this.cfg = cfg;
    this.wasm = buildStage1bWasm(T.mem, this.g1Callback);

    const { cpMove, flipMove, sliceMove, twistMove, twistSym, cpToClassSym, fsToClassSym, cornerPDB, p1, sliceFlip, sliceTwist, u8 } = T;
    const g1Cb = this.g1Callback;
    let gNodes = 0, gMaxNodes = 0, gAborted = 0, gMaxTail = 0;

    function dfs(depth: number, rem: number, last: number, cp: number, fl: number, sl: number, tw: number): number {
      if (++gNodes > gMaxNodes) {
        gAborted = 1;
        return 0;
      }
      if (rem === 0) {
        if ((fl | sl | tw) === 0) {
          const ccs = cpToClassSym[cp];
          if (cornerPDB[(ccs >>> 4) * 2187] <= gMaxTail) {
            if (g1Cb(depth, cp)) return 1;
          }
        }
        return 0;
      }
      const rem1 = rem - 1;
      const next = NEXT_MOVES[last];
      const nextLen = next.length;
      const cpBase = cp * 18, flBase = fl * 18, slBase = sl * 18, twBase = tw * 18;

      if (rem1 === 0) {
        for (let k = 0; k < nextLen; k++) {
          const m = next[k];
          const nfl = flipMove[flBase + m];
          const nsl = sliceMove[slBase + m];
          const ntw = twistMove[twBase + m];
          if ((nfl | nsl | ntw) === 0) {
            const ncp = cpMove[cpBase + m];
            const ccs = cpToClassSym[ncp];
            if (cornerPDB[(ccs >>> 4) * 2187] <= gMaxTail) {
              u8[OFF_PATH + depth] = m;
              if (g1Cb(depth + 1, ncp)) return 1;
            }
          }
        }
        return 0;
      }

      const remTot = rem1 + gMaxTail;
      for (let k = 0; k < nextLen; k++) {
        const m = next[k];
        const nfl = flipMove[flBase + m];
        const nsl = sliceMove[slBase + m];
        if (sliceFlip[nfl * N_SLICE + nsl] > rem1) continue;
        const ntw = twistMove[twBase + m];
        if (sliceTwist[ntw * N_SLICE + nsl] > rem1) continue;
        if (rem1 <= 9) {
          const fs = fsToClassSym[(nsl << 11) | nfl];
          const idx = (fs >>> 4) * 2187 + twistSym[(fs & 15) * 2187 + ntw];
          if (HMAP[(p1[idx >>> 2] >>> ((idx & 3) << 1)) & 3] > rem1) continue;
        }
        const ncp = cpMove[cpBase + m];
        if (remTot <= 10) {
          const ccs = cpToClassSym[ncp];
          if (cornerPDB[(ccs >>> 4) * 2187 + twistSym[(ccs & 15) * 2187 + ntw]] > remTot) continue;
        }
        u8[OFF_PATH + depth] = m;
        if (dfs(depth + 1, rem1, MOVE_FACE[m], ncp, nfl, nsl, ntw)) return 1;
        if (gAborted) return 0;
      }
      return 0;
    }

    this.runJS = (d1, cp, fl, sl, tw, maxTail, budget) => {
      gNodes = 0;
      gMaxNodes = budget;
      gAborted = 0;
      gMaxTail = maxTail;
      const hit = dfs(0, d1, 6, cp, fl, sl, tw);
      return { hit, nodes: gNodes < budget ? gNodes : budget, aborted: gAborted !== 0 };
    };
  }

  private acceptCandidate(depth: number, tail: number[]): number {
    const raw = Array.from(this.T.u8.subarray(OFF_PATH, OFF_PATH + depth)).concat(tail);
    const cand = toOrigCandidate(this.curOrig, raw, this.curVw.axis, this.curVw.isInv);
    if (cand && cand.length < this.curBestLen) {
      this.foundSolution = cand;
      this.curBestLen = cand.length;
      if (cand.length <= 16 || cand.length <= depth + 3) return 1;
    }
    return 0;
  }

  private g1Callback = (depth: number, cp: number): number => {
    const T = this.T;
    const pathBuf = T.u8;
    let cur = this.tmpEp;
    let nxt = this.tmpEp2;
    cur.set(this.curVw.vc.ep);
    for (let i = 0; i < depth; i++) {
      const mep = MOVES18[pathBuf[OFF_PATH + i]].ep;
      for (let e = 0; e < 12; e++) nxt[e] = cur[mep[e]];
      const t = cur; cur = nxt; nxt = t;
    }
    const key = (cp * 40320 + getPerm8(cur)) * 24 + getPerm4(cur);
    const v = T.tailMap.get(key);
    if (v !== undefined) {
      const td = v >>> 8;
      if (td <= this.curMaxTail) {
        const c = this.curVw.vc.clone();
        for (let i = 0; i < depth; i++) c.turn(pathBuf[OFF_PATH + i]);
        const tail = lookupAndReconstructTail(c, T, this.curMaxTail);
        if (tail && this.acceptCandidate(depth, tail)) return 1;
      }
    }
    // 1-ply MOVES2 -> Tail6 extends exact tail coverage to depth 7 at d1 <= 11 with negligible cost
    if (this.curMaxTail >= 7 && depth <= 11) {
      const cpBase = cp * 18;
      const ep3 = this.tmpEp3;
      const maxT6 = Math.min(6, this.curMaxTail - 1);
      for (let mi = 0; mi < 10; mi++) {
        const m = MOVES2[mi];
        const ncp = T.cpMove[cpBase + m];
        const mep = MOVES18[m].ep;
        for (let e = 0; e < 12; e++) ep3[e] = cur[mep[e]];
        const v2 = T.tailMap.get((ncp * 40320 + getPerm8(ep3)) * 24 + getPerm4(ep3));
        if (v2 !== undefined && (v2 >>> 8) <= maxT6) {
          const c = this.curVw.vc.clone();
          for (let i = 0; i < depth; i++) c.turn(pathBuf[OFF_PATH + i]);
          c.turn(m);
          const tail = lookupAndReconstructTail(c, T, maxT6);
          if (tail && this.acceptCandidate(depth, [m, ...tail])) return 1;
        }
      }
    }
    return 0;
  };

  runView(
    orig: Cube,
    vw: Stage1bView,
    d1: number,
    maxTail: number,
    bestLen: number,
    budget: number,
  ): { found: number[] | null; nodes: number; aborted: boolean } {
    this.curOrig = orig;
    this.curVw = vw;
    this.curMaxTail = maxTail;
    this.curBestLen = bestLen;
    this.foundSolution = null;

    if (this.cfg.USE_WASM) {
      this.wasm.dfs(d1, vw.cp, vw.fl, vw.sl, vw.tw, maxTail, budget);
      const n = this.wasm.getNodes();
      const nodes = n < budget ? n : budget;
      const aborted = this.wasm.getAborted() !== 0;
      return { found: this.foundSolution, nodes, aborted };
    }
    const res = this.runJS(d1, vw.cp, vw.fl, vw.sl, vw.tw, maxTail, budget);
    return { found: this.foundSolution, nodes: res.nodes, aborted: res.aborted };
  }
}

// ---------------------------------------------------------------- Stage 2: 3-Axis Lockstep Kernel

export interface Stage2State {
  orig: Cube;
  axisCubes: [Cube, Cube, Cube];
  cp: number;
  f0: number; s0: number; t0: number;
  f1: number; s1: number; t1: number;
  f2: number; s2: number; t2: number;
  startH: number;
}

function initStage2State(orig: Cube, isInv: boolean, T: Tables): Stage2State {
  const base = isInv ? invCube(orig) : orig.clone();
  const c0 = base;
  const c1 = conjugateCube(base, AXIS_SYM[1]);
  const c2 = conjugateCube(base, AXIS_SYM[2]);
  const cp = getPerm8(c0.cp);
  const f0 = getFlip(c0), s0 = getSlice(c0), t0 = getTwist(c0);
  const f1 = getFlip(c1), s1 = getSlice(c1), t1 = getTwist(c1);
  const f2 = getFlip(c2), s2 = getSlice(c2), t2 = getTwist(c2);

  const ccs = T.cpToClassSym[cp];
  const hc = T.cornerPDB[(ccs >>> 4) * 2187 + T.twistSym[(ccs & 15) * 2187 + t0]];
  const fs0 = T.fsToClassSym[(s0 << 11) | f0];
  const idx0 = (fs0 >>> 4) * 2187 + T.twistSym[(fs0 & 15) * 2187 + t0];
  const h0 = HMAP[(T.p1[idx0 >>> 2] >>> ((idx0 & 3) << 1)) & 3];
  const fs1 = T.fsToClassSym[(s1 << 11) | f1];
  const idx1 = (fs1 >>> 4) * 2187 + T.twistSym[(fs1 & 15) * 2187 + t1];
  const h1 = HMAP[(T.p1[idx1 >>> 2] >>> ((idx1 & 3) << 1)) & 3];
  const fs2 = T.fsToClassSym[(s2 << 11) | f2];
  const idx2 = (fs2 >>> 4) * 2187 + T.twistSym[(fs2 & 15) * 2187 + t2];
  const h2 = HMAP[(T.p1[idx2 >>> 2] >>> ((idx2 & 3) << 1)) & 3];

  return {
    orig,
    axisCubes: [c0, c1, c2],
    cp,
    f0, s0, t0,
    f1, s1, t1,
    f2, s2, t2,
    startH: Math.max(hc, h0, h1, h2),
  };
}

export function initLinearConstTables(T: Tables, leafTailMax: number): void {
  const { u8 } = T;
  for (let a = 0; a < 3; a++) {
    for (let m = 0; m < 18; m++) u8[OFF_AXIS_MOVE + a * 18 + m] = AXIS_MOVE[a][m];
  }
  for (let last = 0; last < 7; last++) {
    const arr = NEXT_MOVES[last];
    u8[OFF_NEXT_LEN + last] = arr.length;
    for (let k = 0; k < arr.length; k++) u8[OFF_NEXT_LIST + last * 32 + k] = arr[k];
  }
  for (let i = 0; i < 4; i++) u8[OFF_HMAP + i] = HMAP[i];
  u8[OFF_HMAP + 4] = leafTailMax;
}

function buildStage2Wasm(
  mem: WebAssembly.Memory,
  leaf: (depth: number, rem: number, g0: number, g1: number, g2: number) => number,
) {
  const dfsBody: number[] = [
    ...uleb(1), ...uleb(30), I32,
    ...gg(0), ...ic(1), I32_ADD, ...lt(41), ...gs(0),
    ...lg(41), ...gg(1), I32_GT_S,
    IF, VOID,
      ...ic(1), ...gs(2),
      ...ic(0), RETURN,
    END,
    ...lg(4), ...lg(5), I32_OR, ...lg(6), I32_OR, ...ls(13),
    ...lg(7), ...lg(8), I32_OR, ...lg(9), I32_OR, ...ls(14),
    ...lg(10), ...lg(11), I32_OR, ...lg(12), I32_OR, ...ls(15),
    ...lg(1), ...ic(0), ...l8(OFF_HMAP + 4), I32_LE_S,
    IF, VOID,
      ...lg(1), I32_EQZ, ...lg(13), I32_EQZ, I32_OR, ...lg(14), I32_EQZ, I32_OR, ...lg(15), I32_EQZ, I32_OR,
      IF, VOID,
        ...lg(0), ...lg(1), ...lg(13), ...lg(14), ...lg(15), CALL, 0,
        IF, VOID, ...ic(1), RETURN, END,
      END,
      ...lg(1), ...ic(1), I32_LE_S,
      IF, VOID, ...ic(0), RETURN, END,
    END,
    ...lg(1), ...ic(1), I32_SUB, ...ls(16),
    ...lg(2), ...l8(OFF_NEXT_LEN), ...ls(17),
    ...lg(2), ...ic(5), I32_SHL, ...ic(OFF_NEXT_LIST), I32_ADD, ...ls(18),
    ...lg(3), ...ic(18), I32_MUL, ...ls(21),
    ...lg(4), ...ic(18), I32_MUL, ...ls(22),
    ...lg(5), ...ic(18), I32_MUL, ...ls(23),
    ...lg(6), ...ic(18), I32_MUL, ...ls(24),
    ...lg(7), ...ic(18), I32_MUL, ...ls(25),
    ...lg(8), ...ic(18), I32_MUL, ...ls(26),
    ...lg(9), ...ic(18), I32_MUL, ...ls(27),
    ...lg(10), ...ic(18), I32_MUL, ...ls(28),
    ...lg(11), ...ic(18), I32_MUL, ...ls(29),
    ...lg(12), ...ic(18), I32_MUL, ...ls(30),
    ...ic(0), ...ls(19),
    BLOCK, VOID,
      LOOP, VOID,
        ...lg(19), ...lg(17), I32_GE_S, BR_IF, 1,
        BLOCK, VOID,
          ...lg(18), ...lg(19), I32_ADD, ...l8(0), ...ls(20),
          // axis 0 p1 first at rem1 <= 9
          ...lg(22), ...lg(20), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_FLIP_MOVE), ...ls(32),
          ...lg(23), ...lg(20), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_SLICE_MOVE), ...ls(33),
          ...lg(24), ...lg(20), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_TWIST_MOVE), ...ls(34),
          ...lg(16), ...ic(9), I32_LE_S,
          IF, VOID,
            ...lg(33), ...ic(11), I32_SHL, ...lg(32), I32_OR, ...ic(2), I32_SHL, ...l32(OFF_FS_CS), ...lt(41),
            ...ic(4), I32_SHR_U, ...ic(2187), I32_MUL,
            ...lg(41), ...ic(15), I32_AND, ...ic(2187), I32_MUL, ...lg(34), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_TWIST_SYM),
            I32_ADD, ...lt(41),
            ...ic(2), I32_SHR_U, ...l8(OFF_P1),
            ...lg(41), ...ic(3), I32_AND, ...ic(1), I32_SHL, I32_SHR_U,
            ...ic(3), I32_AND, ...l8(OFF_HMAP),
            ...lg(16), I32_GT_S, BR_IF, 1,
          END,
          // axis 1
          ...lg(20), ...l8(OFF_AXIS_MOVE + 18), ...ls(42),
          ...lg(25), ...lg(42), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_FLIP_MOVE), ...ls(35),
          ...lg(26), ...lg(42), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_SLICE_MOVE), ...ls(36),
          ...lg(27), ...lg(42), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_TWIST_MOVE), ...ls(37),
          ...lg(16), ...ic(9), I32_LE_S,
          IF, VOID,
            ...lg(36), ...ic(11), I32_SHL, ...lg(35), I32_OR, ...ic(2), I32_SHL, ...l32(OFF_FS_CS), ...lt(41),
            ...ic(4), I32_SHR_U, ...ic(2187), I32_MUL,
            ...lg(41), ...ic(15), I32_AND, ...ic(2187), I32_MUL, ...lg(37), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_TWIST_SYM),
            I32_ADD, ...lt(41),
            ...ic(2), I32_SHR_U, ...l8(OFF_P1),
            ...lg(41), ...ic(3), I32_AND, ...ic(1), I32_SHL, I32_SHR_U,
            ...ic(3), I32_AND, ...l8(OFF_HMAP),
            ...lg(16), I32_GT_S, BR_IF, 1,
          END,
          // axis 2
          ...lg(20), ...l8(OFF_AXIS_MOVE + 36), ...ls(42),
          ...lg(28), ...lg(42), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_FLIP_MOVE), ...ls(38),
          ...lg(29), ...lg(42), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_SLICE_MOVE), ...ls(39),
          ...lg(30), ...lg(42), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_TWIST_MOVE), ...ls(40),
          ...lg(16), ...ic(9), I32_LE_S,
          IF, VOID,
            ...lg(39), ...ic(11), I32_SHL, ...lg(38), I32_OR, ...ic(2), I32_SHL, ...l32(OFF_FS_CS), ...lt(41),
            ...ic(4), I32_SHR_U, ...ic(2187), I32_MUL,
            ...lg(41), ...ic(15), I32_AND, ...ic(2187), I32_MUL, ...lg(40), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_TWIST_SYM),
            I32_ADD, ...lt(41),
            ...ic(2), I32_SHR_U, ...l8(OFF_P1),
            ...lg(41), ...ic(3), I32_AND, ...ic(1), I32_SHL, I32_SHR_U,
            ...ic(3), I32_AND, ...l8(OFF_HMAP),
            ...lg(16), I32_GT_S, BR_IF, 1,
          END,
          // cornerPDB at rem1 <= 9
          ...lg(21), ...lg(20), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_CP_MOVE), ...ls(31),
          ...lg(16), ...ic(9), I32_LE_S,
          IF, VOID,
            ...lg(31), ...ic(2), I32_SHL, ...l32(OFF_CP_CS), ...lt(41),
            ...ic(4), I32_SHR_U, ...ic(2187), I32_MUL,
            ...lg(41), ...ic(15), I32_AND, ...ic(2187), I32_MUL, ...lg(34), I32_ADD, ...ic(1), I32_SHL, ...l16(OFF_TWIST_SYM),
            I32_ADD, ...l8(OFF_CORNER_PDB),
            ...lg(16), I32_GT_S, BR_IF, 1,
          END,
          ...lg(0), ...lg(20), ...s8(OFF_PATH),
          ...lg(0), ...ic(1), I32_ADD,
          ...lg(16),
          ...lg(20), ...ic(171), I32_MUL, ...ic(9), I32_SHR_U,
          ...lg(31), ...lg(32), ...lg(33), ...lg(34),
          ...lg(35), ...lg(36), ...lg(37),
          ...lg(38), ...lg(39), ...lg(40),
          CALL, 1,
          IF, VOID, ...ic(1), RETURN, END,
          ...gg(2), IF, VOID, ...ic(0), RETURN, END,
        END,
        ...lg(19), ...ic(1), I32_ADD, ...ls(19),
        BR, 0,
      END,
    END,
    ...ic(0),
    END,
  ];

  const runBody: number[] = [
    0,
    ...ic(0), ...gs(0),
    ...lg(13), ...gs(1),
    ...ic(0), ...gs(2),
    ...lg(0), ...lg(1), ...lg(2), ...lg(3),
    ...lg(4), ...lg(5), ...lg(6),
    ...lg(7), ...lg(8), ...lg(9),
    ...lg(10), ...lg(11), ...lg(12),
    CALL, 1,
    END,
  ];
  const types = wVec([funcType(5), funcType(13), funcType(14), funcType(0)]);
  const imports = wVec([
    [...wStr('env'), ...wStr('mem'), 0x02, 0x01, ...uleb(WASM_PAGES), ...uleb(WASM_PAGES)],
    [...wStr('env'), ...wStr('leaf'), 0x00, 0x00],
  ]);
  const funcs = [4, 1, 2, 3, 3];
  const globals = wVec([[I32, 1, ...ic(0), END], [I32, 1, ...ic(0), END], [I32, 1, ...ic(0), END]]);
  const exports = wVec([
    [...wStr('dfs'), 0x00, 2],
    [...wStr('getNodes'), 0x00, 3],
    [...wStr('getAborted'), 0x00, 4],
  ]);
  const codes = wVec([dfsBody, runBody, [0, ...gg(0), END], [0, ...gg(2), END]].map((b) => [...uleb(b.length), ...b]));
  const bytes = new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...wSec(1, types), ...wSec(2, imports), ...wSec(3, funcs), ...wSec(6, globals), ...wSec(7, exports), ...wSec(10, codes),
  ]);
  return new WebAssembly.Instance(new WebAssembly.Module(bytes), { env: { mem, leaf } }).exports as {
    dfs: (
      depth: number, rem: number, last: number, cp: number,
      f0: number, s0: number, t0: number,
      f1: number, s1: number, t1: number,
      f2: number, s2: number, t2: number,
      maxNodes: number,
    ) => number;
    getNodes: () => number;
    getAborted: () => number;
  };
}

export class Stage2Runner {
  private T: Tables;
  private cfg: SolverConfig;
  private curState!: Stage2State;
  private curIsInv = false;
  private curBestLen = 99;
  private foundSolution: number[] | null = null;
  private runJSKernel: (
    lim: number,
    budget: number,
    lastFace: number,
    cp: number,
    f0: number, s0: number, t0: number,
    f1: number, s1: number, t1: number,
    f2: number, s2: number, t2: number,
  ) => { hit: number; nodes: number; aborted: boolean };
  private wasmKernel: ReturnType<typeof buildStage2Wasm>['dfs'];
  private wasmGetNodes: () => number;
  private wasmGetAborted: () => number;

  constructor(T: Tables, cfg: SolverConfig) {
    this.T = T;
    this.cfg = cfg;
    initLinearConstTables(T, cfg.S2_LEAF_TAIL_MAX);

    const wasmExports = buildStage2Wasm(T.mem, this.leafCallback);
    this.wasmKernel = wasmExports.dfs;
    this.wasmGetNodes = wasmExports.getNodes;
    this.wasmGetAborted = wasmExports.getAborted;

    const { cpMove, flipMove, sliceMove, twistMove, twistSym, cpToClassSym, fsToClassSym, cornerPDB, p1, u8 } = T;
    const ax1 = AXIS_MOVE[1];
    const ax2 = AXIS_MOVE[2];
    const leafTailMax = cfg.S2_LEAF_TAIL_MAX;
    const leafCb = this.leafCallback;

    let gNodes = 0;
    let gMaxNodes = 0;
    let gAborted = 0;

    function dfs(
      depth: number,
      rem: number,
      last: number,
      cp: number,
      f0: number, s0: number, t0: number,
      f1: number, s1: number, t1: number,
      f2: number, s2: number, t2: number,
    ): number {
      if (++gNodes > gMaxNodes) {
        gAborted = 1;
        return 0;
      }
      const g0 = f0 | s0 | t0;
      const g1 = f1 | s1 | t1;
      const g2 = f2 | s2 | t2;
      if (rem <= leafTailMax) {
        if (rem === 0 || g0 === 0 || g1 === 0 || g2 === 0) {
          if (leafCb(depth, rem, g0, g1, g2)) return 1;
        }
        if (rem <= 1) return 0;
      }

      const next = NEXT_MOVES[last];
      const nextLen = next.length;
      const rem1 = rem - 1;
      const cpBase = cp * 18;
      const f0Base = f0 * 18, s0Base = s0 * 18, t0Base = t0 * 18;
      const f1Base = f1 * 18, s1Base = s1 * 18, t1Base = t1 * 18;
      const f2Base = f2 * 18, s2Base = s2 * 18, t2Base = t2 * 18;

      for (let k = 0; k < nextLen; k++) {
        const m = next[k];
        const nf0 = flipMove[f0Base + m];
        const ns0 = sliceMove[s0Base + m];
        const nt0 = twistMove[t0Base + m];
        if (rem1 <= 9) {
          const fs0 = fsToClassSym[(ns0 << 11) | nf0];
          const idx0 = (fs0 >>> 4) * 2187 + twistSym[(fs0 & 15) * 2187 + nt0];
          if (HMAP[(p1[idx0 >>> 2] >>> ((idx0 & 3) << 1)) & 3] > rem1) continue;
        }
        const m1 = ax1[m];
        const nf1 = flipMove[f1Base + m1];
        const ns1 = sliceMove[s1Base + m1];
        const nt1 = twistMove[t1Base + m1];
        if (rem1 <= 9) {
          const fs1 = fsToClassSym[(ns1 << 11) | nf1];
          const idx1 = (fs1 >>> 4) * 2187 + twistSym[(fs1 & 15) * 2187 + nt1];
          if (HMAP[(p1[idx1 >>> 2] >>> ((idx1 & 3) << 1)) & 3] > rem1) continue;
        }
        const m2 = ax2[m];
        const nf2 = flipMove[f2Base + m2];
        const ns2 = sliceMove[s2Base + m2];
        const nt2 = twistMove[t2Base + m2];
        if (rem1 <= 9) {
          const fs2 = fsToClassSym[(ns2 << 11) | nf2];
          const idx2 = (fs2 >>> 4) * 2187 + twistSym[(fs2 & 15) * 2187 + nt2];
          if (HMAP[(p1[idx2 >>> 2] >>> ((idx2 & 3) << 1)) & 3] > rem1) continue;
        }
        const ncp = cpMove[cpBase + m];
        if (rem1 <= 9) {
          const ccs = cpToClassSym[ncp];
          if (cornerPDB[(ccs >>> 4) * 2187 + twistSym[(ccs & 15) * 2187 + nt0]] > rem1) continue;
        }
        u8[OFF_PATH + depth] = m;
        if (dfs(depth + 1, rem1, MOVE_FACE[m], ncp, nf0, ns0, nt0, nf1, ns1, nt1, nf2, ns2, nt2)) {
          return 1;
        }
        if (gAborted) return 0;
      }
      return 0;
    }

    this.runJSKernel = (lim, budget, lastFace, cp, f0, s0, t0, f1, s1, t1, f2, s2, t2) => {
      gNodes = 0;
      gMaxNodes = budget;
      gAborted = 0;
      const hit = dfs(0, lim, lastFace, cp, f0, s0, t0, f1, s1, t1, f2, s2, t2);
      return { hit, nodes: gNodes < budget ? gNodes : budget, aborted: gAborted !== 0 };
    };
  }

  private leafCallback = (
    depth: number,
    rem: number,
    g0: number,
    g1: number,
    g2: number,
  ): number => {
    const T = this.T;
    const pathBuf = T.u8;
    const axes = [g0, g1, g2];
    for (let a = 0; a < 3; a++) {
      if (axes[a] !== 0) continue;
      const c = this.curState.axisCubes[a].clone();
      const map = AXIS_MOVE[a];
      for (let i = 0; i < depth; i++) c.turn(map[pathBuf[OFF_PATH + i]]);
      const maxT = Math.min(rem, this.curBestLen - 1 - depth);
      if (maxT < 0) continue;
      const tail = lookupAndReconstructTail(c, T, maxT);
      if (tail) {
        const prefix = new Array<number>(depth);
        for (let i = 0; i < depth; i++) prefix[i] = pathBuf[OFF_PATH + i];
        const raw = prefix.concat(a === 0 ? tail : unconjugateSeq(tail, a));
        const cand = toOrigCandidate(this.curState.orig, raw, 0, this.curIsInv);
        if (cand && cand.length < this.curBestLen) {
          this.foundSolution = cand;
          return 1;
        }
      }
    }
    return 0;
  };

  runLim(
    st: Stage2State,
    isInv: boolean,
    lim: number,
    bestLen: number,
    budget: number,
    lastFace = 6,
  ): { found: number[] | null; nodes: number; aborted: boolean } {
    this.curState = st;
    this.curIsInv = isInv;
    this.curBestLen = bestLen;
    this.foundSolution = null;

    if (this.cfg.USE_WASM) {
      const hit = this.wasmKernel(
        0, lim, lastFace,
        st.cp,
        st.f0, st.s0, st.t0,
        st.f1, st.s1, st.t1,
        st.f2, st.s2, st.t2,
        budget,
      );
      const n = this.wasmGetNodes();
      const nodes = n < budget ? n : budget;
      const aborted = this.wasmGetAborted() !== 0;
      return { found: hit ? this.foundSolution : null, nodes, aborted };
    }

    const res = this.runJSKernel(
      lim, budget, lastFace,
      st.cp,
      st.f0, st.s0, st.t0,
      st.f1, st.s1, st.t1,
      st.f2, st.s2, st.t2,
    );
    return {
      found: res.hit ? this.foundSolution : null,
      nodes: res.nodes,
      aborted: res.aborted,
    };
  }

  prepareCube(orig: Cube): { fwd: Stage2State; inv: Stage2State; startH: number } {
    const fwd = initStage2State(orig, false, this.T);
    const inv = initStage2State(orig, true, this.T);
    const startH = Math.max(fwd.startH, inv.startH);
    return { fwd, inv, startH };
  }

  /**
   * 2-ply largest-subtree-first prioritized Stage-2 search for deep limits (lim >= 16)
   * that exceed the per-cube node budget when searched exhaustively.
   */
  runTwoPlyPrioritized(
    orig: Cube,
    isInv: boolean,
    targetLim: number,
    bestLen: number,
    budget: number,
    onImprove: (cand: number[]) => void,
  ): { nodes: number; bestLen: number } {
    let rem = budget;
    let ub = bestLen;
    const base = isInv ? invCube(orig) : orig.clone();
    const list: { m1: number; m2: number; np: number; st: Stage2State }[] = [];

    for (let m1 = 0; m1 < 18 && rem > 0 && ub > targetLim; m1++) {
      const c1 = base.clone().turn(m1);
      const f1 = (m1 / 3) | 0;
      const next = NEXT_MOVES[f1];
      for (let j = 0; j < next.length && rem > 0 && ub > targetLim; j++) {
        const m2 = next[j];
        const c2 = c1.clone().turn(m2);
        const st = initStage2State(c2, false, this.T);
        const r = this.runLim(st, false, 12, ub - 2, rem);
        rem -= r.nodes;
        if (r.found) {
          const cand = toOrigCandidate(orig, [m1, m2, ...r.found], 0, isInv);
          if (cand && cand.length < ub) {
            ub = cand.length;
            onImprove(cand);
          }
          break;
        }
        list.push({ m1, m2, np: r.nodes, st });
      }
    }

    if (ub > targetLim && rem > 0) {
      list.sort((a, b) => b.np - a.np);
      const topK = Math.min(25, list.length);
      for (const sliceCap of [180_000, 550_000]) {
        for (let k = 0; k < topK && rem > 0 && ub > targetLim; k++) {
          const cap = Math.min(sliceCap, rem);
          const item = list[k];
          const r = this.runLim(item.st, false, targetLim - 2, ub - 2, cap);
          rem -= r.nodes;
          if (r.found) {
            const cand = toOrigCandidate(orig, [item.m1, item.m2, ...r.found], 0, isInv);
            if (cand && cand.length < ub) {
              ub = cand.length;
              onImprove(cand);
            }
            break;
          }
        }
        if (ub <= targetLim) break;
      }
    }

    return { nodes: budget - rem, bestLen: ub };
  }
}
