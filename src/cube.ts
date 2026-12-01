// Cubie-level 3x3x3 cube model matching kit generator/subject/cube.mjs, plus 3D facelet symmetry generators.

export const FACES = 'URFDLB';

export const INV_MOVE = new Uint8Array([
  2, 1, 0, 5, 4, 3, 8, 7, 6, 11, 10, 9, 14, 13, 12, 17, 16, 15,
]);

// Move ordering restriction: no same face consecutively; opposite faces only U<D, R<L, F<B.
export const NEXT_MOVES: Int8Array[] = Array.from({ length: 7 }, (_, last) => {
  const out: number[] = [];
  for (let face = 0; face < 6; face++) {
    if (last === 6 || (face !== last && face !== last - 3)) {
      for (let p = 0; p < 3; p++) out.push(face * 3 + p);
    }
  }
  return Int8Array.from(out);
});

const f = (face: string, n: number): number => 9 * FACES.indexOf(face) + n - 1;

const CORNER_FACELET: readonly (readonly number[])[] = [
  [f('U', 9), f('R', 1), f('F', 3)],
  [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)],
  [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)],
  [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)],
  [f('D', 9), f('R', 9), f('B', 7)],
];

const EDGE_FACELET: readonly (readonly number[])[] = [
  [f('U', 6), f('R', 2)],
  [f('U', 8), f('F', 2)],
  [f('U', 4), f('L', 2)],
  [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)],
  [f('D', 2), f('F', 8)],
  [f('D', 4), f('L', 8)],
  [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)],
  [f('F', 4), f('L', 6)],
  [f('B', 6), f('L', 4)],
  [f('B', 4), f('R', 6)],
];

const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// Basic quarter turns U, R, F, D, L, B (matching cube.mjs exactly)
export const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

export interface CubieLike {
  cp: ArrayLike<number>;
  co: ArrayLike<number>;
  ep: ArrayLike<number>;
  eo: ArrayLike<number>;
}

const _tmpCp = new Uint8Array(8);
const _tmpCo = new Uint8Array(8);
const _tmpEp = new Uint8Array(12);
const _tmpEo = new Uint8Array(12);

export class Cube {
  cp: Uint8Array;
  co: Uint8Array;
  ep: Uint8Array;
  eo: Uint8Array;

  constructor(o?: CubieLike) {
    if (o) {
      this.cp = Uint8Array.from(o.cp);
      this.co = Uint8Array.from(o.co);
      this.ep = Uint8Array.from(o.ep);
      this.eo = Uint8Array.from(o.eo);
    } else {
      this.cp = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]);
      this.co = new Uint8Array(8);
      this.ep = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
      this.eo = new Uint8Array(12);
    }
  }

  clone(): Cube {
    return new Cube(this);
  }

  cornerMultiply(m: CubieLike): this {
    for (let to = 0; to < 8; to++) {
      const from = m.cp[to];
      _tmpCp[to] = this.cp[from];
      _tmpCo[to] = (this.co[from] + m.co[to]) % 3;
    }
    this.cp.set(_tmpCp);
    this.co.set(_tmpCo);
    return this;
  }

  edgeMultiply(m: CubieLike): this {
    for (let to = 0; to < 12; to++) {
      const from = m.ep[to];
      _tmpEp[to] = this.ep[from];
      _tmpEo[to] = (this.eo[from] + m.eo[to]) & 1;
    }
    this.ep.set(_tmpEp);
    this.eo.set(_tmpEo);
    return this;
  }

  multiply(m: CubieLike): this {
    return this.cornerMultiply(m).edgeMultiply(m);
  }

  turn(m: number): this {
    const face = BASIC[(m / 3) | 0];
    const p = m % 3;
    for (let k = 0; k <= p; k++) this.cornerMultiply(face).edgeMultiply(face);
    return this;
  }

  apply(moves: ArrayLike<number>): this {
    for (let i = 0; i < moves.length; i++) this.turn(moves[i]);
    return this;
  }

  isSolved(): boolean {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }

  toFacelets(): string {
    const out = new Array<string>(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++) {
      const p = this.cp[i];
      const o = this.co[i];
      for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + o) % 3]] = CORNER_COLOR[p][n];
    }
    for (let i = 0; i < 12; i++) {
      const p = this.ep[i];
      const o = this.eo[i];
      for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + o) & 1]] = EDGE_COLOR[p][n];
    }
    return out.join('');
  }

  static fromFacelets(s: string): Cube | null {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const c = new Cube();
    let seenC = 0;
    for (let i = 0; i < 8; i++) {
      let ori = 0;
      while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
      if (ori === 3) return null;
      const col0 = s[CORNER_FACELET[i][ori]];
      const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
      const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
      let j = -1;
      for (let k = 0; k < 8; k++) {
        if (CORNER_COLOR[k][0] === col0 && CORNER_COLOR[k][1] === col1 && CORNER_COLOR[k][2] === col2) {
          j = k;
          break;
        }
      }
      if (j < 0 || (seenC & (1 << j))) return null;
      seenC |= 1 << j;
      c.cp[i] = j;
      c.co[i] = ori;
    }
    let seenE = 0;
    for (let i = 0; i < 12; i++) {
      const a = s[EDGE_FACELET[i][0]];
      const b = s[EDGE_FACELET[i][1]];
      let j = -1;
      let o = 0;
      for (let k = 0; k < 12; k++) {
        if (EDGE_COLOR[k][0] === a && EDGE_COLOR[k][1] === b) {
          j = k;
          o = 0;
          break;
        }
        if (EDGE_COLOR[k][0] === b && EDGE_COLOR[k][1] === a) {
          j = k;
          o = 1;
          break;
        }
      }
      if (j < 0 || (seenE & (1 << j))) return null;
      seenE |= 1 << j;
      c.ep[i] = j;
      c.eo[i] = o;
    }
    if (c.toFacelets() !== s) return null;
    return c;
  }
}

export const MOVES18: Cube[] = Array.from({ length: 18 }, (_, m) => new Cube().turn(m));

export function invCube(a: Cube): Cube {
  const r = new Cube();
  for (let i = 0; i < 8; i++) {
    const p = a.cp[i];
    r.cp[p] = i;
    r.co[p] = (3 - a.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    const p = a.ep[i];
    r.ep[p] = i;
    r.eo[p] = a.eo[i];
  }
  return r;
}

export const moveName = (m: number): string => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

export function parseMoves(text: string): number[] | null {
  const out: number[] = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

/** Deterministic HTM move canonicalizer: merges consecutive same-face moves and reorders opposite faces (U<D, R<L, F<B). */
export function simplifyMoves(moves: number[]): number[] {
  const out = moves.slice();
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < out.length - 1; i++) {
      const m1 = out[i];
      const m2 = out[i + 1];
      const f1 = (m1 / 3) | 0;
      const f2 = (m2 / 3) | 0;
      if (f1 === f2) {
        const p = ((m1 % 3) + 1 + (m2 % 3) + 1) & 3;
        if (p === 0) out.splice(i, 2);
        else out.splice(i, 2, f1 * 3 + p - 1);
        changed = true;
        break;
      }
      if (f1 - 3 === f2) {
        out[i] = m2;
        out[i + 1] = m1;
        changed = true;
        break;
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- 3D Facelet Symmetries

type Vec3 = readonly [number, number, number];
type Mat3 = (v: Vec3) => Vec3;

// Face basis: [normal, right, down] in standard coordinates (x: R+, y: U+, z: F+)
const FACE_BASIS: readonly [Vec3, Vec3, Vec3][] = [
  [[0, 1, 0], [1, 0, 0], [0, 0, 1]],   // U
  [[1, 0, 0], [0, 0, -1], [0, -1, 0]], // R
  [[0, 0, 1], [1, 0, 0], [0, -1, 0]],  // F
  [[0, -1, 0], [1, 0, 0], [0, 0, -1]], // D
  [[-1, 0, 0], [0, 0, 1], [0, -1, 0]], // L
  [[0, 0, -1], [-1, 0, 0], [0, -1, 0]],// B
];

const FACELET_POS: Vec3[] = [];
const FACELET_NORM: Vec3[] = [];
for (let fi = 0; fi < 6; fi++) {
  const [n, r, d] = FACE_BASIS[fi];
  for (let row = -1; row <= 1; row++) {
    for (let col = -1; col <= 1; col++) {
      FACELET_POS.push([
        n[0] + col * r[0] + row * d[0],
        n[1] + col * r[1] + row * d[1],
        n[2] + col * r[2] + row * d[2],
      ]);
      FACELET_NORM.push(n);
    }
  }
}

function buildFaceletSym(mat: Mat3): { perm: Uint8Array; faceMap: Uint8Array } {
  const perm = new Uint8Array(54);
  const faceMap = new Uint8Array(6);
  const findFace = (v: Vec3): number => {
    for (let i = 0; i < 6; i++) {
      const n = FACE_BASIS[i][0];
      if (n[0] === v[0] && n[1] === v[1] && n[2] === v[2]) return i;
    }
    throw new Error('bad face');
  };
  for (let fi = 0; fi < 6; fi++) faceMap[fi] = findFace(mat(FACE_BASIS[fi][0]));
  for (let i = 0; i < 54; i++) {
    const p2 = mat(FACELET_POS[i]);
    const n2 = mat(FACELET_NORM[i]);
    let found = -1;
    for (let j = 0; j < 54; j++) {
      if (
        FACELET_POS[j][0] === p2[0] &&
        FACELET_POS[j][1] === p2[1] &&
        FACELET_POS[j][2] === p2[2] &&
        FACELET_NORM[j][0] === n2[0] &&
        FACELET_NORM[j][1] === n2[1] &&
        FACELET_NORM[j][2] === n2[2]
      ) {
        found = j;
        break;
      }
    }
    if (found < 0) throw new Error('bad facelet sym');
    perm[i] = found;
  }
  return { perm, faceMap };
}

export function applyFaceletSym(s: string, sym: { perm: Uint8Array; faceMap: Uint8Array }): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 54; i++) {
    out[sym.perm[i]] = FACES[sym.faceMap[FACES.indexOf(s[i])]];
  }
  return out.join('');
}

export function conjugateCube(c: Cube, sym: { perm: Uint8Array; faceMap: Uint8Array }): Cube {
  const res = Cube.fromFacelets(applyFaceletSym(c.toFacelets(), sym));
  if (!res) throw new Error('invalid symmetry conjugation');
  return res;
}

const matCompose = (a: Mat3, b: Mat3): Mat3 => (v) => a(b(v));
const matId: Mat3 = (v) => v;
const matURF3: Mat3 = ([x, y, z]) => [y, z, x];
const matU4: Mat3 = ([x, y, z]) => [-z, y, x];
const matF2: Mat3 = ([x, y, z]) => [-x, -y, z];
const matLR2: Mat3 = ([x, y, z]) => [-x, y, z];

export const AXIS_SYM = [
  buildFaceletSym(matId),
  buildFaceletSym(matURF3),
  buildFaceletSym(matCompose(matURF3, matURF3)),
];

export const D4H_SYM = Array.from({ length: 16 }, (_, g) => {
  let m: Mat3 = matId;
  const u4 = (g >>> 2) & 3;
  const f2 = (g >>> 1) & 1;
  const lr2 = g & 1;
  if (lr2) m = matCompose(matLR2, m);
  if (f2) m = matCompose(matF2, m);
  for (let k = 0; k < u4; k++) m = matCompose(matU4, m);
  return buildFaceletSym(m);
});

function matchMove(c: Cube): number {
  for (let m = 0; m < 18; m++) {
    const ref = MOVES18[m];
    let ok = true;
    for (let i = 0; i < 8; i++) if (c.cp[i] !== ref.cp[i] || c.co[i] !== ref.co[i]) { ok = false; break; }
    if (!ok) continue;
    for (let i = 0; i < 12; i++) if (c.ep[i] !== ref.ep[i] || c.eo[i] !== ref.eo[i]) { ok = false; break; }
    if (ok) return m;
  }
  throw new Error('move match failed');
}

export const AXIS_MOVE: Uint8Array[] = AXIS_SYM.map((sym) => {
  const row = new Uint8Array(18);
  for (let m = 0; m < 18; m++) row[m] = matchMove(conjugateCube(MOVES18[m], sym));
  return row;
});

export const D4H_MOVE: Uint8Array[] = D4H_SYM.map((sym) => {
  const row = new Uint8Array(18);
  for (let m = 0; m < 18; m++) row[m] = matchMove(conjugateCube(MOVES18[m], sym));
  return row;
});

// D4H_INV[g] is h such that D4H_SYM[h](D4H_SYM[g](s)) === s
export const D4H_INV = new Uint8Array(16);
{
  const test = MOVES18[0].toFacelets(); // wait: U is invariant under U4, use F (m=6) which breaks all symmetries? No, use a mixed state!
  const probe = new Cube().apply([0, 3, 6]).toFacelets();
  for (let g = 0; g < 16; g++) {
    const sg = applyFaceletSym(probe, D4H_SYM[g]);
    for (let h = 0; h < 16; h++) {
      if (applyFaceletSym(sg, D4H_SYM[h]) === probe) {
        D4H_INV[g] = h;
        break;
      }
    }
  }
}

// ---------------------------------------------------------------- Coordinates

const Cnk = (n: number, k: number): number => {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
};

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

const rotL = (a: Int32Array | Uint8Array, l: number, r: number): void => {
  const t = a[l];
  for (let i = l; i < r; i++) a[i] = a[i + 1];
  a[r] = t;
};

const rotR = (a: Int32Array | Uint8Array, l: number, r: number): void => {
  const t = a[r];
  for (let i = r; i > l; i--) a[i] = a[i - 1];
  a[l] = t;
};

export function getTwist(c: Cube): number {
  let v = 0;
  for (let i = 0; i < 7; i++) v = 3 * v + c.co[i];
  return v;
}

export function setTwist(c: Cube, twist: number): void {
  let parity = 0;
  for (let i = 6; i >= 0; i--) {
    const ori = twist % 3;
    twist = (twist / 3) | 0;
    c.co[i] = ori;
    parity += ori;
  }
  c.co[7] = (3 - (parity % 3)) % 3;
}

export function getFlip(c: Cube): number {
  let v = 0;
  for (let i = 0; i < 11; i++) v = (v << 1) | c.eo[i];
  return v;
}

export function setFlip(c: Cube, flip: number): void {
  let parity = 0;
  for (let i = 10; i >= 0; i--) {
    const ori = flip & 1;
    flip >>>= 1;
    c.eo[i] = ori;
    parity ^= ori;
  }
  c.eo[11] = parity;
}

// UD-slice combination coordinate 0..494 (matching (FRtoBR / 24) | 0 in cubejs)
export function getSlice(c: Cube): number {
  let a = 0;
  let x = 0;
  for (let j = 11; j >= 0; j--) {
    if (c.ep[j] >= 8) {
      a += Cnk(11 - j, x + 1);
      x++;
    }
  }
  return a;
}

export function setSlice(c: Cube, slice: number): void {
  let a = slice;
  let x = 3;
  let nextSlice = 8;
  let nextNon = 0;
  for (let j = 0; j < 12; j++) {
    const k = Cnk(11 - j, x + 1);
    if (a - k >= 0) {
      c.ep[j] = nextSlice++;
      a -= k;
      x--;
    } else {
      c.ep[j] = nextNon++;
    }
  }
}

const tmpPerm = new Int32Array(12);

export function getPerm8(perm: Uint8Array): number {
  for (let i = 0; i < 8; i++) tmpPerm[i] = perm[i];
  let b = 0;
  for (let j = 7; j >= 1; j--) {
    let k = 0;
    while (tmpPerm[j] !== j) {
      rotL(tmpPerm, 0, j);
      k++;
    }
    b = (j + 1) * b + k;
  }
  return b;
}

export function setPerm8(perm: Uint8Array, idx: number): void {
  for (let i = 0; i < 8; i++) perm[i] = i;
  let b = idx;
  for (let j = 1; j < 8; j++) {
    let k = b % (j + 1);
    b = (b / (j + 1)) | 0;
    while (k-- > 0) rotR(perm, 0, j);
  }
}

export function getPerm4(ep: Uint8Array): number {
  for (let i = 0; i < 4; i++) tmpPerm[i] = ep[8 + i] - 8;
  let b = 0;
  for (let j = 3; j >= 1; j--) {
    let k = 0;
    while (tmpPerm[j] !== j) {
      rotL(tmpPerm, 0, j);
      k++;
    }
    b = (j + 1) * b + k;
  }
  return b;
}

export function setPerm4(ep: Uint8Array, idx: number): void {
  for (let i = 0; i < 4; i++) ep[8 + i] = 8 + i;
  let b = idx;
  for (let j = 1; j < 4; j++) {
    let k = b % (j + 1);
    b = (b / (j + 1)) | 0;
    while (k-- > 0) rotR(ep, 8, 8 + j);
  }
}

export function getPermIdx(
  perm: Uint8Array,
  start: number,
  end: number,
  maxAll: number,
  fromEnd = false,
): number {
  const maxOur = end - start;
  const maxB = FACT[maxOur + 1];
  for (let i = 0; i <= maxOur; i++) tmpPerm[i] = -1;
  let a = 0;
  let x = 0;
  if (fromEnd) {
    for (let j = maxAll; j >= 0; j--) {
      if (start <= perm[j] && perm[j] <= end) {
        a += Cnk(maxAll - j, x + 1);
        tmpPerm[maxOur - x] = perm[j];
        x++;
      }
    }
  } else {
    for (let j = 0; j <= maxAll; j++) {
      if (start <= perm[j] && perm[j] <= end) {
        a += Cnk(j, x + 1);
        tmpPerm[x] = perm[j];
        x++;
      }
    }
  }
  let b = 0;
  for (let j = maxOur; j >= 0; j--) {
    let k = 0;
    while (tmpPerm[j] !== start + j) {
      rotL(tmpPerm, 0, j);
      k++;
    }
    b = (j + 1) * b + k;
  }
  return a * maxB + b;
}

export function setPermIdx(
  perm: Uint8Array,
  start: number,
  end: number,
  maxAll: number,
  index: number,
  fromEnd = false,
): void {
  const maxOur = end - start;
  const maxB = FACT[maxOur + 1];
  for (let i = 0; i <= maxOur; i++) tmpPerm[i] = i + start;
  let b = index % maxB;
  let a = (index / maxB) | 0;
  for (let i = 0; i <= maxAll; i++) perm[i] = 255;
  for (let j = 1; j <= maxOur; j++) {
    let k = b % (j + 1);
    b = (b / (j + 1)) | 0;
    while (k-- > 0) rotR(tmpPerm, 0, j);
  }
  let x = maxOur;
  if (fromEnd) {
    for (let j = 0; j <= maxAll; j++) {
      const c = Cnk(maxAll - j, x + 1);
      if (a - c >= 0) {
        perm[j] = tmpPerm[maxOur - x];
        a -= c;
        x--;
      }
    }
  } else {
    for (let j = maxAll; j >= 0; j--) {
      const c = Cnk(j, x + 1);
      if (a - c >= 0) {
        perm[j] = tmpPerm[x];
        a -= c;
        x--;
      }
    }
  }
}

export function cornerParity(c: Cube): number {
  let s = 0;
  for (let i = 7; i >= 1; i--) {
    for (let j = i - 1; j >= 0; j--) if (c.cp[j] > c.cp[i]) s++;
  }
  return s & 1;
}
