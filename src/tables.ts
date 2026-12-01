// Startup lookup, symmetry, PDB, Phase-1 2-bit Depth-9, G1 tail, and Two-Phase fallback tables.

import {
  BASIC,
  Cube,
  D4H_INV,
  D4H_SYM,
  INV_MOVE,
  getFlip,
  getPerm4,
  getPerm8,
  getPermIdx,
  getSlice,
  getTwist,
  setFlip,
  setPerm4,
  setPerm8,
  setPermIdx,
  setSlice,
  setTwist,
} from './cube.ts';

export const N_TWIST = 2187;
export const N_FLIP = 2048;
export const N_SLICE = 495;
export const N_CP = 40320;
export const N_CP_CLS = 2768;
export const N_FS_CLS = 64430;

export const MOVES2 = new Uint8Array([0, 1, 2, 4, 7, 9, 10, 11, 13, 16]);
export const IN_MOVES2 = new Uint8Array(18);
for (let i = 0; i < MOVES2.length; i++) IN_MOVES2[MOVES2[i]] = 1;

export const NEXT2: Int8Array[] = Array.from({ length: 7 }, (_, last) => {
  const out: number[] = [];
  for (let i = 0; i < MOVES2.length; i++) {
    const m = MOVES2[i];
    const f = (m / 3) | 0;
    if (last === 6 || (f !== last && f !== last - 3)) out.push(m);
  }
  return Int8Array.from(out);
});

export const PARITY_MOVE = [
  new Uint8Array([1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1]),
  new Uint8Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
];

// Byte offsets inside the single 800-page (51.2 MiB) WebAssembly.Memory
export const OFF_SLICE_MOVE = 0;                                          // 495 * 18 * 2 = 17,820
export const OFF_FLIP_MOVE = OFF_SLICE_MOVE + 495 * 18 * 2;               // 73,728
export const OFF_TWIST_MOVE = OFF_FLIP_MOVE + 2048 * 18 * 2;              // 78,732
export const OFF_TWIST_SYM = OFF_TWIST_MOVE + 2187 * 18 * 2;              // 69,984
export const OFF_CP_MOVE = OFF_TWIST_SYM + 2187 * 16 * 2;                 // 1,451,520
export const OFF_CP_CS = OFF_CP_MOVE + 40320 * 18 * 2;                    // 161,280 (Int32, 4B aligned)
export const OFF_FS_CS = OFF_CP_CS + 40320 * 4;                           // 4,055,040 (Int32, 4B aligned)
export const OFF_CORNER_PDB = OFF_FS_CS + 1013760 * 4;                    // 6,053,616 (Uint8)
export const OFF_P1 = OFF_CORNER_PDB + N_CP_CLS * N_TWIST;                // 35,227,104 (Uint8, 2-bit)
export const OFF_CONST = (OFF_P1 + 35227104 + 63) & ~63;
export const OFF_AXIS_MOVE = OFF_CONST;                                   // 3 * 18 = 54 (64B)
export const OFF_NEXT_LEN = OFF_CONST + 64;                               // 7 bytes
export const OFF_NEXT_LIST = OFF_CONST + 80;                              // 7 * 32 = 224 bytes
export const OFF_HMAP = OFF_CONST + 320;                                  // 5 bytes ([0,8,9,10,leafTailMax])
export const OFF_STACK = OFF_CONST + 384;                                 // 32 * 64 = 2048 bytes
export const OFF_PATH = OFF_STACK + 2048;                                 // 64 bytes
export const OFF_SF = OFF_PATH + 1024;                                    // 2048 * 495 = 1,013,760 bytes
export const OFF_ST = OFF_SF + N_FLIP * N_SLICE;                          // 2187 * 495 = 1,082,565 bytes
export const WASM_PAGES = 800;

export interface Tables {
  mem: WebAssembly.Memory;
  buf: ArrayBuffer;
  u8: Uint8Array;
  u16: Uint16Array;
  i32: Int32Array;
  sliceMove: Uint16Array;
  flipMove: Uint16Array;
  twistMove: Uint16Array;
  twistSym: Uint16Array;
  cpMove: Uint16Array;
  cpToClassSym: Int32Array;
  fsToClassSym: Int32Array;
  cornerPDB: Uint8Array;
  p1: Uint8Array;
  tailMap: Map<number, number>;
  FRtoBR: Uint16Array;
  URFtoDLF: Uint16Array;
  URtoDF: Uint16Array;
  URtoUL: Uint16Array;
  UBtoDF: Uint16Array;
  merge: Int16Array;
  sliceTwist: Uint8Array;
  sliceFlip: Uint8Array;
  sliceURFtoDLFParity: Uint8Array;
  sliceURtoDFParity: Uint8Array;
}

function buildMoveTableSimple(
  size: number,
  corners: boolean,
  setFn: (c: Cube, i: number) => void,
  getFn: (c: Cube) => number,
  out: Uint16Array,
): void {
  const c = new Cube();
  for (let i = 0; i < size; i++) {
    setFn(c, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        if (corners) c.cornerMultiply(BASIC[j]);
        else c.edgeMultiply(BASIC[j]);
        out[i * 18 + j * 3 + k] = getFn(c);
      }
      if (corners) c.cornerMultiply(BASIC[j]);
      else c.edgeMultiply(BASIC[j]);
    }
  }
}

function buildCornerPDB(
  cpMove: Uint16Array,
  cpToClassSym: Int32Array,
  cpRep: Uint16Array,
  cpSelfSym: Uint16Array,
  twistSym: Uint16Array,
  twistConjMove: Uint16Array,
  cornerPDB: Uint8Array,
): void {
  const cpNextCls = new Uint16Array(N_CP_CLS * 18);
  const cpNextSym = new Uint8Array(N_CP_CLS * 18);
  for (let cls = 0; cls < N_CP_CLS; cls++) {
    const rep = cpRep[cls];
    for (let m = 0; m < 18; m++) {
      const cs = cpToClassSym[cpMove[rep * 18 + m]];
      cpNextCls[cls * 18 + m] = cs >>> 4;
      cpNextSym[cls * 18 + m] = cs & 15;
    }
  }
  cornerPDB.fill(255);
  cornerPDB[0] = 0;
  let q = new Int32Array(1500000);
  let nq = new Int32Array(1500000);
  q[0] = 0;
  let qLen = 1;
  for (let d = 0; d < 9 && qLen > 0; d++) {
    let nLen = 0;
    const nd = d + 1;
    for (let i = 0; i < qLen; i++) {
      const p = q[i];
      const cls = p >>> 12;
      const tw = p & 4095;
      const cBase = cls * 18;
      for (let m = 0; m < 18; m++) {
        const ncls = cpNextCls[cBase + m];
        const s = cpNextSym[cBase + m];
        const ntw = twistConjMove[(s * 18 + m) * N_TWIST + tw];
        const nidx = ncls * N_TWIST + ntw;
        if (cornerPDB[nidx] === 255) {
          cornerPDB[nidx] = nd;
          if (d < 8) nq[nLen++] = (ncls << 12) | ntw;
          const sm = cpSelfSym[ncls];
          if (sm !== 1) {
            for (let k = 1; k < 16; k++) {
              if ((sm >>> k) & 1) {
                const stw = twistSym[k * N_TWIST + ntw];
                const sidx = ncls * N_TWIST + stw;
                if (cornerPDB[sidx] === 255) {
                  cornerPDB[sidx] = nd;
                  if (d < 8) nq[nLen++] = (ncls << 12) | stw;
                }
              }
            }
          }
        }
      }
    }
    const tmp = q; q = nq; nq = tmp;
    qLen = nLen;
  }
  for (let cls = 0; cls < N_CP_CLS; cls++) {
    const row = cls * N_TWIST;
    const cBase = cls * 18;
    for (let tw = 0; tw < N_TWIST; tw++) {
      if (cornerPDB[row + tw] !== 9) continue;
      for (let m = 0; m < 18; m++) {
        const ncls = cpNextCls[cBase + m];
        const s = cpNextSym[cBase + m];
        const ntw = twistConjMove[(s * 18 + m) * N_TWIST + tw];
        const nidx = ncls * N_TWIST + ntw;
        if (cornerPDB[nidx] === 255) {
          cornerPDB[nidx] = 10;
          const sm = cpSelfSym[ncls];
          if (sm !== 1) {
            for (let k = 1; k < 16; k++) {
              if ((sm >>> k) & 1) {
                const sidx = ncls * N_TWIST + twistSym[k * N_TWIST + ntw];
                if (cornerPDB[sidx] === 255) cornerPDB[sidx] = 10;
              }
            }
          }
        }
      }
    }
  }
  for (let i = 0; i < cornerPDB.length; i++) {
    if (cornerPDB[i] === 255) cornerPDB[i] = 11;
  }
}

function buildP1(
  flipMove: Uint16Array,
  sliceMove: Uint16Array,
  fsToClassSym: Int32Array,
  fsRepFlip: Uint16Array,
  fsRepSlice: Uint16Array,
  fsSelfSym: Uint16Array,
  twistSym: Uint16Array,
  twistConjMove: Uint16Array,
  p1: Uint8Array,
): void {
  const fsNextCls = new Uint16Array(N_FS_CLS * 18);
  const fsNextSym = new Uint8Array(N_FS_CLS * 18);
  for (let cls = 0; cls < N_FS_CLS; cls++) {
    const fBase = fsRepFlip[cls] * 18;
    const sBase = fsRepSlice[cls] * 18;
    const outBase = cls * 18;
    for (let m = 0; m < 18; m++) {
      const cs = fsToClassSym[(sliceMove[sBase + m] << 11) | flipMove[fBase + m]];
      fsNextCls[outBase + m] = cs >>> 4;
      fsNextSym[outBase + m] = cs & 15;
    }
  }

  p1.fill(0xff);
  p1[0] &= ~3;

  let q = new Int32Array(1200000);
  let nq = new Int32Array(1200000);
  q[0] = 0;
  let qLen = 1;

  for (let d = 0; d <= 7; d++) {
    const xorVal = d < 7 ? 3 : 2; // 3 ^ 3 = 0 (<=7), 3 ^ 2 = 1 (==8)
    let nLen = 0;
    for (let i = 0; i < qLen; i++) {
      const p = q[i];
      const cls = p >>> 12;
      const tw = p & 4095;
      const cBase = cls * 18;
      for (let m = 0; m < 18; m++) {
        const ncls = fsNextCls[cBase + m];
        const s = fsNextSym[cBase + m];
        const ntw = twistConjMove[(s * 18 + m) * N_TWIST + tw];
        const nidx = ncls * N_TWIST + ntw;
        const bIdx = nidx >>> 2;
        const sh = (nidx & 3) << 1;
        const byte = p1[bIdx];
        if (((byte >>> sh) & 3) === 3) {
          p1[bIdx] = byte ^ (xorVal << sh);
          if (d < 7) nq[nLen++] = (ncls << 12) | ntw;
          const sm = fsSelfSym[ncls];
          if (sm !== 1) {
            for (let k = 1; k < 16; k++) {
              if ((sm >>> k) & 1) {
                const stw = twistSym[k * N_TWIST + ntw];
                const sidx = ncls * N_TWIST + stw;
                const sb = sidx >>> 2;
                const ssh = (sidx & 3) << 1;
                const sbyte = p1[sb];
                if (((sbyte >>> ssh) & 3) === 3) {
                  p1[sb] = sbyte ^ (xorVal << ssh);
                  if (d < 7) nq[nLen++] = (ncls << 12) | stw;
                }
              }
            }
          }
        }
      }
    }
    const tmp = q; q = nq; nq = tmp;
    qLen = nLen;
  }

  // L2-cached forward pass d=8 -> d=9
  const d8Twists = new Uint16Array(N_TWIST);
  for (let cls = 0; cls < N_FS_CLS; cls++) {
    let n8 = 0;
    const startIdx = cls * N_TWIST;
    const endIdx = startIdx + N_TWIST;
    const bStart = startIdx >>> 2;
    const bEnd = (endIdx - 1) >>> 2;
    for (let b = bStart; b <= bEnd; b++) {
      const v = p1[b];
      const mask = v & (~v >> 1) & 0x55;
      if (mask === 0) continue;
      const base = b << 2;
      if ((mask & 0x01) && base >= startIdx && base < endIdx) d8Twists[n8++] = base - startIdx;
      if ((mask & 0x04) && base + 1 >= startIdx && base + 1 < endIdx) d8Twists[n8++] = base + 1 - startIdx;
      if ((mask & 0x10) && base + 2 >= startIdx && base + 2 < endIdx) d8Twists[n8++] = base + 2 - startIdx;
      if ((mask & 0x40) && base + 3 >= startIdx && base + 3 < endIdx) d8Twists[n8++] = base + 3 - startIdx;
    }
    if (n8 === 0) continue;
    const cBase = cls * 18;
    for (let m = 0; m < 18; m++) {
      const ncls = fsNextCls[cBase + m];
      const s = fsNextSym[cBase + m];
      const tcmBase = (s * 18 + m) * N_TWIST;
      const pBase = ncls * N_TWIST;
      const sm = fsSelfSym[ncls];
      if (sm === 1) {
        for (let i = 0; i < n8; i++) {
          const nidx = pBase + twistConjMove[tcmBase + d8Twists[i]];
          const bIdx = nidx >>> 2;
          const sh = (nidx & 3) << 1;
          const byte = p1[bIdx];
          if (((byte >>> sh) & 3) === 3) p1[bIdx] = byte ^ (1 << sh);
        }
      } else {
        for (let i = 0; i < n8; i++) {
          const ntw = twistConjMove[tcmBase + d8Twists[i]];
          const nidx = pBase + ntw;
          const bIdx = nidx >>> 2;
          const sh = (nidx & 3) << 1;
          const byte = p1[bIdx];
          if (((byte >>> sh) & 3) === 3) {
            p1[bIdx] = byte ^ (1 << sh);
            for (let k = 1; k < 16; k++) {
              if ((sm >>> k) & 1) {
                const sidx = pBase + twistSym[k * N_TWIST + ntw];
                const sb = sidx >>> 2;
                const ssh = (sidx & 3) << 1;
                const sbyte = p1[sb];
                if (((sbyte >>> ssh) & 3) === 3) p1[sb] = sbyte ^ (1 << ssh);
              }
            }
          }
        }
      }
    }
  }
}

function buildTailMap(cpMove: Uint16Array, maxTailDepth: number): Map<number, number> {
  const ep8Move = new Uint16Array(N_CP * 10);
  const ep4Move = new Uint8Array(24 * 10);
  const c = new Cube();
  for (let i = 0; i < N_CP; i++) {
    setPerm8(c.ep, i);
    for (let mi = 0; mi < 10; mi++) {
      const m = MOVES2[mi];
      const f = (m / 3) | 0;
      const p = m % 3;
      for (let k = 0; k <= p; k++) c.edgeMultiply(BASIC[f]);
      ep8Move[i * 10 + mi] = getPerm8(c.ep);
      for (let k = 0; k < 3 - p; k++) c.edgeMultiply(BASIC[f]);
    }
  }
  for (let i = 0; i < 24; i++) {
    setPerm4(c.ep, i);
    for (let mi = 0; mi < 10; mi++) {
      const m = MOVES2[mi];
      const f = (m / 3) | 0;
      const p = m % 3;
      for (let k = 0; k <= p; k++) c.edgeMultiply(BASIC[f]);
      ep4Move[i * 10 + mi] = getPerm4(c.ep);
      for (let k = 0; k < 3 - p; k++) c.edgeMultiply(BASIC[f]);
    }
  }

  const tailMap = new Map<number, number>();
  tailMap.set(0, 0);
  const qCap = maxTailDepth <= 6 ? 30000 : 200000;
  let qCp = new Uint16Array(qCap);
  let qEp8 = new Uint16Array(qCap);
  let qEp4 = new Uint8Array(qCap);
  let nCp = new Uint16Array(qCap);
  let nEp8 = new Uint16Array(qCap);
  let nEp4 = new Uint8Array(qCap);
  qCp[0] = 0;
  qEp8[0] = 0;
  qEp4[0] = 0;
  let qLen = 1;

  for (let d = 0; d < maxTailDepth; d++) {
    const nd = d + 1;
    const pushNext = nd < maxTailDepth;
    let nLen = 0;
    for (let i = 0; i < qLen; i++) {
      const cp = qCp[i];
      const ep8 = qEp8[i];
      const ep4 = qEp4[i];
      const cpBase = cp * 18;
      const e8Base = ep8 * 10;
      const e4Base = ep4 * 10;
      for (let mi = 0; mi < 10; mi++) {
        const m = MOVES2[mi];
        const ncp = cpMove[cpBase + m];
        const nep8 = ep8Move[e8Base + mi];
        const nep4 = ep4Move[e4Base + mi];
        const key = (ncp * 40320 + nep8) * 24 + nep4;
        if (!tailMap.has(key)) {
          tailMap.set(key, (nd << 8) | INV_MOVE[m]);
          if (pushNext) {
            nCp[nLen] = ncp;
            nEp8[nLen] = nep8;
            nEp4[nLen] = nep4;
            nLen++;
          }
        }
      }
    }
    const tc = qCp; qCp = nCp; nCp = tc;
    const t8 = qEp8; qEp8 = nEp8; nEp8 = t8;
    const t4 = qEp4; qEp4 = nEp4; nEp4 = t4;
    qLen = nLen;
  }
  return tailMap;
}

function bfsPrunePair(
  nA: number,
  moveA: Uint16Array,
  moveB: Uint16Array,
  out: Uint8Array,
): Uint8Array {
  const size = nA * N_SLICE;
  out.fill(255);
  out[0] = 0;
  let q = new Int32Array(size);
  let nq = new Int32Array(size);
  q[0] = 0;
  let qLen = 1;
  let nd = 1;
  while (qLen > 0) {
    let nLen = 0;
    for (let i = 0; i < qLen; i++) {
      const p = q[i];
      const a = p >>> 9;
      const b = p & 511;
      const aBase = a * 18;
      const bBase = b * 18;
      for (let m = 0; m < 18; m++) {
        const na = moveA[aBase + m];
        const nb = moveB[bBase + m];
        const ns = na * N_SLICE + nb;
        if (out[ns] === 255) {
          out[ns] = nd;
          nq[nLen++] = (na << 9) | nb;
        }
      }
    }
    const tmp = q; q = nq; nq = tmp;
    qLen = nLen;
    nd++;
  }
  return out;
}

function bfsPrunePhase2(moveC: Uint16Array, FRtoBR: Uint16Array): Uint8Array {
  const size = 20160 * 24 * 2;
  const t = new Uint8Array(size).fill(255);
  t[0] = 0;
  let q = new Int32Array(size);
  let nq = new Int32Array(size);
  q[0] = 0;
  let qLen = 1;
  let nd = 1;
  while (qLen > 0) {
    let nLen = 0;
    for (let i = 0; i < qLen; i++) {
      const p = q[i];
      const par = p & 1;
      const sl = (p >>> 1) & 31;
      const c = p >>> 6;
      const cBase = c * 18;
      const slBase = sl * 18;
      for (let mi = 0; mi < 10; mi++) {
        const m = MOVES2[mi];
        const nc = moveC[cBase + m];
        const nsl = FRtoBR[slBase + m];
        const npar = PARITY_MOVE[par][m];
        const ns = ((nc * 24 + nsl) << 1) | npar;
        if (t[ns] === 255) {
          t[ns] = nd;
          nq[nLen++] = (nc << 6) | (nsl << 1) | npar;
        }
      }
    }
    const tmp = q; q = nq; nq = tmp;
    qLen = nLen;
    nd++;
  }
  return t;
}

export function buildTables(maxTailDepth: number): Tables {
  const mem = new WebAssembly.Memory({ initial: WASM_PAGES, maximum: WASM_PAGES });
  const buf = mem.buffer;
  const u8 = new Uint8Array(buf);
  const u16 = new Uint16Array(buf);
  const i32 = new Int32Array(buf);

  const sliceMove = new Uint16Array(buf, OFF_SLICE_MOVE, N_SLICE * 18);
  const flipMove = new Uint16Array(buf, OFF_FLIP_MOVE, N_FLIP * 18);
  const twistMove = new Uint16Array(buf, OFF_TWIST_MOVE, N_TWIST * 18);
  const twistSym = new Uint16Array(buf, OFF_TWIST_SYM, N_TWIST * 16);
  const cpMove = new Uint16Array(buf, OFF_CP_MOVE, N_CP * 18);
  const cpToClassSym = new Int32Array(buf, OFF_CP_CS, N_CP);
  const fsToClassSym = new Int32Array(buf, OFF_FS_CS, N_SLICE * N_FLIP);
  const cornerPDB = new Uint8Array(buf, OFF_CORNER_PDB, N_CP_CLS * N_TWIST);
  const p1 = new Uint8Array(buf, OFF_P1, 35227104);
  const sliceFlip = new Uint8Array(buf, OFF_SF, N_FLIP * N_SLICE);
  const sliceTwist = new Uint8Array(buf, OFF_ST, N_TWIST * N_SLICE);

  buildMoveTableSimple(N_SLICE, false, setSlice, getSlice, sliceMove);
  buildMoveTableSimple(N_FLIP, false, setFlip, getFlip, flipMove);
  buildMoveTableSimple(N_TWIST, true, setTwist, getTwist, twistMove);
  buildMoveTableSimple(N_CP, true, (c, i) => setPerm8(c.cp, i), (c) => getPerm8(c.cp), cpMove);

  const cSlotTo = Array.from({ length: 16 }, () => new Uint8Array(8));
  const eSlotTo = Array.from({ length: 16 }, () => new Uint8Array(12));
  {
    const cPrim = [8, 6, 0, 2, 29, 27, 33, 35];
    const ePrim = [5, 7, 3, 1, 32, 28, 30, 34, 23, 21, 50, 48];
    const eSec = [10, 19, 37, 46, 16, 25, 43, 52, 12, 41, 39, 14];
    const cLookup = new Int8Array(54).fill(-1);
    for (let i = 0; i < 8; i++) cLookup[cPrim[i]] = i;
    const eLookup = new Int8Array(54).fill(-1);
    for (let i = 0; i < 12; i++) {
      eLookup[ePrim[i]] = i;
      eLookup[eSec[i]] = i;
    }
    for (let g = 0; g < 16; g++) {
      const perm = D4H_SYM[g].perm;
      for (let i = 0; i < 8; i++) cSlotTo[g][i] = cLookup[perm[cPrim[i]]];
      for (let i = 0; i < 12; i++) eSlotTo[g][i] = eLookup[perm[ePrim[i]]];
    }
  }

  const tmpArr = new Uint8Array(12);
  const tmpArr2 = new Uint8Array(12);
  const tmpCube = new Cube();
  for (let g = 0; g < 16; g++) {
    const mirror = (g & 1) !== 0;
    const map = cSlotTo[g];
    for (let tw = 0; tw < N_TWIST; tw++) {
      setTwist(tmpCube, tw);
      for (let i = 0; i < 8; i++) {
        const o = tmpCube.co[i];
        tmpArr[map[i]] = mirror ? (o === 0 ? 0 : 3 - o) : o;
      }
      let v = 0;
      for (let i = 0; i < 7; i++) v = 3 * v + tmpArr[i];
      twistSym[g * N_TWIST + tw] = v;
    }
  }

  const cpSym = new Uint16Array(16 * N_CP);
  for (let g = 0; g < 16; g++) {
    const map = cSlotTo[g];
    for (let cp = 0; cp < N_CP; cp++) {
      setPerm8(tmpArr, cp);
      for (let i = 0; i < 8; i++) tmpArr2[map[i]] = map[tmpArr[i]];
      cpSym[g * N_CP + cp] = getPerm8(tmpArr2);
    }
  }

  cpToClassSym.fill(-1);
  const cpRep = new Uint16Array(N_CP_CLS);
  const cpSelfSym = new Uint16Array(N_CP_CLS);
  let numCpCls = 0;
  for (let cp = 0; cp < N_CP; cp++) {
    if (cpToClassSym[cp] >= 0) continue;
    const cls = numCpCls++;
    cpRep[cls] = cp;
    let mask = 0;
    for (let g = 0; g < 16; g++) {
      const cp2 = cpSym[g * N_CP + cp];
      if (cp2 === cp) mask |= 1 << g;
      if (cpToClassSym[cp2] < 0) cpToClassSym[cp2] = (cls << 4) | D4H_INV[g];
    }
    cpSelfSym[cls] = mask;
  }

  const flipPerm = new Uint16Array(16 * N_FLIP);
  const sliceGen = new Uint16Array(16 * N_SLICE);
  const sliceXor = new Uint16Array(16 * N_SLICE);
  for (let g = 0; g < 16; g++) {
    const map = eSlotTo[g];
    const oddU4 = ((g >>> 2) & 1) !== 0;
    for (let fl = 0; fl < N_FLIP; fl++) {
      setFlip(tmpCube, fl);
      for (let i = 0; i < 12; i++) tmpArr[map[i]] = tmpCube.eo[i];
      let v = 0;
      for (let i = 0; i < 11; i++) v = (v << 1) | tmpArr[i];
      flipPerm[g * N_FLIP + fl] = v;
    }
    for (let sl = 0; sl < N_SLICE; sl++) {
      setSlice(tmpCube, sl);
      let x = 0;
      for (let i = 0; i < 12; i++) {
        const p = tmpCube.ep[i];
        const j = map[i];
        tmpArr[j] = map[p];
        tmpArr2[j] = oddU4 && ((i >= 8) !== (p >= 8)) ? 1 : 0;
      }
      for (let i = 0; i < 11; i++) x = (x << 1) | tmpArr2[i];
      sliceXor[g * N_SLICE + sl] = x;
      for (let i = 0; i < 12; i++) tmpCube.ep[i] = tmpArr[i];
      sliceGen[g * N_SLICE + sl] = getSlice(tmpCube);
    }
  }

  fsToClassSym.fill(-1);
  const fsRepFlip = new Uint16Array(N_FS_CLS);
  const fsRepSlice = new Uint16Array(N_FS_CLS);
  const fsSelfSym = new Uint16Array(N_FS_CLS);
  let numFsCls = 0;
  for (let sl = 0; sl < N_SLICE; sl++) {
    for (let fl = 0; fl < N_FLIP; fl++) {
      const idx = (sl << 11) | fl;
      if (fsToClassSym[idx] >= 0) continue;
      const cls = numFsCls++;
      fsRepFlip[cls] = fl;
      fsRepSlice[cls] = sl;
      let mask = 0;
      for (let g = 0; g < 16; g++) {
        const sl2 = sliceGen[g * N_SLICE + sl];
        const fl2 = flipPerm[g * N_FLIP + fl] ^ sliceXor[g * N_SLICE + sl];
        if (sl2 === sl && fl2 === fl) mask |= 1 << g;
        const idx2 = (sl2 << 11) | fl2;
        if (fsToClassSym[idx2] < 0) fsToClassSym[idx2] = (cls << 4) | D4H_INV[g];
      }
      fsSelfSym[cls] = mask;
    }
  }

  const twistConjMove = new Uint16Array(16 * 18 * N_TWIST);
  for (let s = 0; s < 16; s++) {
    const sBase = s * N_TWIST;
    for (let m = 0; m < 18; m++) {
      const dst = (s * 18 + m) * N_TWIST;
      for (let tw = 0; tw < N_TWIST; tw++) {
        twistConjMove[dst + tw] = twistSym[sBase + twistMove[tw * 18 + m]];
      }
    }
  }

  buildCornerPDB(cpMove, cpToClassSym, cpRep, cpSelfSym, twistSym, twistConjMove, cornerPDB);
  buildP1(flipMove, sliceMove, fsToClassSym, fsRepFlip, fsRepSlice, fsSelfSym, twistSym, twistConjMove, p1);
  const tailMap = buildTailMap(cpMove, maxTailDepth);

  const FRtoBR = new Uint16Array(11880 * 18);
  const URFtoDLF = new Uint16Array(20160 * 18);
  const URtoDF = new Uint16Array(20160 * 18);
  const URtoUL = new Uint16Array(1320 * 18);
  const UBtoDF = new Uint16Array(1320 * 18);
  buildMoveTableSimple(11880, false, (c, i) => setPermIdx(c.ep, 8, 11, 11, i, true), (c) => getPermIdx(c.ep, 8, 11, 11, true), FRtoBR);
  buildMoveTableSimple(20160, true, (c, i) => setPermIdx(c.cp, 0, 5, 7, i), (c) => getPermIdx(c.cp, 0, 5, 7), URFtoDLF);
  buildMoveTableSimple(20160, false, (c, i) => setPermIdx(c.ep, 0, 5, 11, i), (c) => getPermIdx(c.ep, 0, 5, 11), URtoDF);
  buildMoveTableSimple(1320, false, (c, i) => setPermIdx(c.ep, 0, 2, 11, i), (c) => getPermIdx(c.ep, 0, 2, 11), URtoUL);
  buildMoveTableSimple(1320, false, (c, i) => setPermIdx(c.ep, 3, 5, 11, i), (c) => getPermIdx(c.ep, 3, 5, 11), UBtoDF);

  const merge = new Int16Array(336 * 336);
  {
    const a = new Cube();
    const b = new Cube();
    for (let x = 0; x < 336; x++) {
      for (let y = 0; y < 336; y++) {
        setPermIdx(a.ep, 0, 2, 11, x);
        setPermIdx(b.ep, 3, 5, 11, y);
        let bad = false;
        for (let i = 0; i < 8; i++) {
          if (a.ep[i] !== 255) {
            if (b.ep[i] !== 255) { bad = true; break; }
            b.ep[i] = a.ep[i];
          }
        }
        merge[x * 336 + y] = bad ? -1 : getPermIdx(b.ep, 0, 5, 11);
      }
    }
  }

  bfsPrunePair(N_TWIST, twistMove, sliceMove, sliceTwist);
  bfsPrunePair(N_FLIP, flipMove, sliceMove, sliceFlip);
  const sliceURFtoDLFParity = bfsPrunePhase2(URFtoDLF, FRtoBR);
  const sliceURtoDFParity = bfsPrunePhase2(URtoDF, FRtoBR);

  return {
    mem,
    buf,
    u8,
    u16,
    i32,
    sliceMove,
    flipMove,
    twistMove,
    twistSym,
    cpMove,
    cpToClassSym,
    fsToClassSym,
    cornerPDB,
    p1,
    tailMap,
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
  };
}
