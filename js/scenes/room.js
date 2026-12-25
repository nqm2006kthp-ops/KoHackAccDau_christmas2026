// Scene 3 — Exact 3D raycast port of 030-christmas-eve/film/livingroom.py,
// with a 3D flat cream envelope & red wax seal lying on the side table top.
import { W, H } from '../config.js';
import { ROOM_MUSIC, hz } from '../audio.js';
import {
  INF, clamp, smooth, frac, hash01, vnoise, rng, randNormal,
  v3sub, v3cross, v3norm, v3dot,
  makeBox, makeCyl, makeEll, makeCone, makeOBox,
  hitOne, normalOne, shadowedOne, splat1, tonemapToRGBA,
} from '../util.js';

const RX = 6.0, RY = 3.0, RZ = 5.0;
const EYE = [4.25, 1.65, 0.25];
const LOOK = [1.05, 0.55, 4.65];
const FOV = 66.0;

const WOOD = [0.50, 0.30, 0.14], DARK = [0.20, 0.115, 0.06], CREAM = [0.84, 0.75, 0.58];
const FLOORC = [0.50, 0.28, 0.12], CASE = [0.90, 0.86, 0.78], BRASS = [0.80, 0.60, 0.25];
const RED = [0.74, 0.10, 0.09], GREEN = [0.10, 0.36, 0.14], GOLD = [0.92, 0.68, 0.20], WHITE = [0.95, 0.94, 0.90];
const FIR = [0.05, 0.21, 0.09], VELVET = [0.15, 0.40, 0.40];
const WX0 = 1.45, WX1 = 3.25, WY0 = 0.85, WY1 = 2.60;
const PANES = [3, 2], BAR = 0.05;
const BZ0 = 1.95, BZ1 = 3.85, BX = 0.45;
const FZ0 = 2.30, FZ1 = 3.50, FTOP = 1.00;
const FZ = (FZ0 + FZ1) / 2;
const MANT = 1.42;
const TREE = [1.15, 4.25];
const TIERS = [
  [0.40, 0.74, 1.42], [0.82, 0.65, 1.76], [1.24, 0.53, 2.08],
  [1.63, 0.40, 2.36], [1.99, 0.27, 2.64],
];
const STAR = [TREE[0], 2.75, TREE[1]];
const RUG = [2.00, 2.20, 0.95, 1.00];
const TABLE = [3.80, 2.72];
const MUG = [3.73, 0.575, 2.66];
const CAT = [2.45, 0.012, 1.65];
const SIDE = [6.5, 1.9, 1.6];
const KNIT = [0.84, 0.77, 0.62];
const ZB = RZ + 22.0;
const LAMP = [-3.6, 2.75, RZ + 13.6];
const MOON = v3norm([0.30, 0.62, 0.72]);

// Flat 3D envelope resting horizontally on the side tabletop (y = 0.577)
const ENV_POS = [3.89, 0.577, 2.57];
const ENV_YAW = 0.42;
const ENV_U = [Math.cos(ENV_YAW), 0, Math.sin(ENV_YAW)];
const ENV_V = [-Math.sin(ENV_YAW), 0, Math.cos(ENV_YAW)];
const ENV_HW = 0.080, ENV_HD = 0.056, ENV_HH = 0.004;

// Camera basis
const CF = v3norm(v3sub(LOOK, EYE));
const CR = v3norm(v3cross([0, 1, 0], CF));
const CU = v3cross(CF, CR);
const FOC = (W / 2) / Math.tan((FOV * Math.PI / 180) / 2);

function project1(p) {
  const vx = p[0] - EYE[0], vy = p[1] - EYE[1], vz = p[2] - EYE[2];
  const zc = Math.max(vx * CF[0] + vy * CF[1] + vz * CF[2], 1e-3);
  const px = W / 2 + FOC * (vx * CR[0] + vy * CR[1] + vz * CR[2]) / zc;
  const py = H / 2 - FOC * (vx * CU[0] + vy * CU[1] + vz * CU[2]) / zc;
  return [px, py, Math.hypot(vx, vy, vz)];
}

export const ENVELOPE_SCREEN = (() => {
  const [x, y] = project1([ENV_POS[0], ENV_POS[1] + 0.005, ENV_POS[2]]);
  return { x, y };
})();

const CANDLES = [[2.12, 0.17], [2.90, 0.25], [3.70, 0.13]];
const CANDLE = CANDLES.map(([z, h]) => [0.56, MANT + 0.024 + h + 0.035, z]);
const FIRE1 = [0.41, 0.48, FZ - 0.18], FIRE2 = [0.41, 0.40, FZ + 0.20];

const STRING = [
  [1.0, 0.78, 0.42], [1.0, 0.16, 0.10], [1.0, 0.62, 0.12], [0.16, 1.0, 0.30],
  [1.0, 0.80, 0.46], [0.22, 0.42, 1.0], [1.0, 0.62, 0.12], [1.0, 0.25, 0.62],
];

function garlandPt(k) {
  const z = BZ0 - 0.05 + (BZ1 - BZ0 + 0.10) * k;
  const sag = Math.abs(Math.sin(Math.PI * k * 4));
  return [0.75 + 0.02 * sag, MANT + 0.02 - 0.08 * sag, z];
}

function treeR(y) {
  let m = 0;
  for (const [yb, rb, ya] of TIERS) {
    if (y >= yb && y <= ya) {
      const r = rb * (ya - y) / (ya - yb);
      if (r > m) m = r;
    }
  }
  return m;
}

function onTree(a, y, out = 0) {
  const r = treeR(y) + out;
  return [TREE[0] + r * Math.cos(a), y, TREE[1] + r * Math.sin(a)];
}

// Build string of 88 fairy light bulbs (garland + tree spiral)
const { BULB, BCOL, NG, NB, PATH, CAND_AT } = (() => {
  const pos = [], col = [], kind = [];
  for (let i = 0; i < 14; i++) {
    const p = garlandPt(0.02 + (0.96 * i) / 13);
    pos.push([p[0] + 0.045, p[1] - 0.02, p[2]]);
    col.push([1.0, 0.74, 0.36]);
    kind.push('garland');
  }
  let a = Math.atan2(BZ1 - TREE[1], 0.75 - TREE[0]);
  let y = 0.50;
  while (y < 2.56) {
    const r = Math.max(treeR(y), 0.07);
    pos.push(onTree(a, y + 0.02 * Math.sin(pos.length * 2.4), 0.03));
    col.push(STRING[pos.length % STRING.length]);
    kind.push('tree');
    const da = 0.164 / Math.hypot(r, 0.40 / (2 * Math.PI));
    a += da;
    y += 0.40 * da / (2 * Math.PI);
  }
  const ng = 14;
  const candAt = CANDLE.map((c) => {
    let bestI = 0, bestD = 1e9;
    for (let i = 0; i < ng; i++) {
      const d = Math.abs(pos[i][2] - c[2]);
      if (d < bestD) { bestD = d; bestI = i; }
    }
    return bestI;
  });
  return { BULB: pos, BCOL: col, NG: ng, NB: pos.length, PATH: [...pos, STAR], CAND_AT: candAt };
})();

// Cat geometry helpers
const CK = 1.15;
const CATU = [-CR[0], 0, -CR[2]];
const cfh = Math.hypot(CF[0], CF[2]);
const CATN = [-CF[0] / cfh, 0, -CF[2] / cfh];
const FUR = [0.97, 0.95, 0.90], TABBY = [0.40, 0.34, 0.30];
const CURL = {
  rump: [-0.13, 0.12, -0.02, 0.19, 0.12],
  mid: [0.0, 0.13, -0.04, 0.20, 0.135],
  shoulder: [0.12, 0.12, 0.02, 0.17, 0.12],
  chest: [0.14, 0.10, 0.06, 0.12, 0.10],
  head: [0.24, 0.13, 0.17, 0.140, 0.120],
  paw: [0.16, 0.035, 0.31, 0.047, 0.035],
  hind: [-0.10, 0.07, 0.0, 0.07, 0.06],
};
const TAIL = Array.from({ length: 10 }, (_, i) => {
  const a = 1.45 + (-0.55 - 1.45) * (i / 9);
  return [-0.31 * Math.sin(a), 0.05, 0.29 * Math.cos(a)];
});
const BREATH = { rump: 0.5, mid: 1.0, shoulder: 0.7 };

function lay(u, y, n) {
  return [
    CAT[0] + (CATU[0] * u + CATN[0] * n) * CK,
    CAT[1] + y * CK,
    CAT[2] + (CATU[2] * u + CATN[2] * n) * CK,
  ];
}

function buildCat(q, grp = 'cat') {
  const out = [];
  const blob = (c, rh, ry, col, tag) => out.push(makeEll(c, [rh * CK, ry * CK, rh * CK], col, tag, grp));
  for (const k of ['rump', 'mid', 'shoulder']) {
    const [u, y, n, rh, ry] = CURL[k];
    const up = ry * 0.09 * q.breath * BREATH[k];
    blob(lay(u, y + up, n), rh, ry + up, FUR, 'catback');
  }
  {
    const [u, y, n, rh, ry] = CURL.chest;
    blob(lay(u, y, n), rh, ry, FUR, 'catchest');
  }
  const [hu, hy, hn, hrh, hry] = CURL.head;
  const h = lay(hu, hy + 0.012 * q.breath, hn);
  blob(h, hrh, hry, FUR, 'cathead');
  blob([h[0] + CATN[0] * 0.092 * CK, h[1] - 0.046 * CK, h[2] + CATN[2] * 0.092 * CK], 0.070, 0.050, FUR, 'catmuzzle');
  for (const [s, tw] of [[-1, q.ear], [1, 0.0]]) {
    const apex = [
      h[0] + CR[0] * (0.088 + 0.040 * tw) * s * CK,
      h[1] + (0.215 - 0.050 * tw) * CK,
      h[2] + CR[2] * (0.088 + 0.040 * tw) * s * CK,
    ];
    out.push(makeCone(apex, 0.066 * CK, 0.150 * CK, TABBY, 'catear', grp));
  }
  const [su, sy, sn] = CURL.shoulder;
  const [pu, py, pn, prh, pry] = CURL.paw;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const k = 0.25 + 0.75 * (i / 4);
      const base = lay(su + (pu - su) * k, sy * 0.55 + (py - sy * 0.55) * k, sn + 0.04 + (pn - sn - 0.04) * k);
      const c = [base[0] + CR[0] * 0.058 * s * CK, base[1], base[2] + CR[2] * 0.058 * s * CK];
      blob(c, prh * (1.15 - 0.15 * k), pry + (prh - pry) * (1 - k), FUR, 'catpaw');
    }
    const [u, y, n, rh, ry] = CURL.hind;
    blob(lay(u, y, n + 0.085 * s), rh, ry, FUR, 'catback');
    blob(lay(u - 0.02, 0.03, n + 0.085 * s), 0.05, 0.03, FUR, 'catpaw');
  }
  TAIL.forEach(([u, y, n], i) => blob(lay(u, y, n), 0.052 - 0.001 * i, 0.05, TABBY, 'cattail'));
  return { prims: out, head: h };
}

function buildPrims() {
  const P = [];
  const box = (lo, hi, col, tag = '', grp = 'in') => P.push(makeBox(lo, hi, col, tag, grp));
  const cyl = (ax, c, r, hl, col, tag = '', grp = 'in') => P.push(makeCyl(ax, c, r, hl, col, tag, grp));
  const ell = (c, r, col, tag = '', grp = 'in') => P.push(makeEll(c, r, col, tag, grp));
  const cone = (apex, r, h, col, tag = '', grp = 'in') => P.push(makeCone(apex, r, h, col, tag, grp));

  // shell
  box([-1, -0.2, -3], [RX + 1, 0, RZ], FLOORC, 'floor', 'shell');
  box([-1, RY, -3], [RX + 1, RY + 0.1, RZ + 0.2], [0.62, 0.52, 0.38], 'ceil', 'shell');
  for (const z of [1.5, 3.3]) box([0, RY - 0.20, z - 0.09], [RX + 1, RY, z + 0.09], DARK, 'beam', 'shell');
  box([0, RY - 0.12, RZ - 0.08], [RX + 1, RY, RZ], DARK, 'beam', 'shell');
  box([0, RY - 0.12, -3], [0.08, RY, RZ], DARK, 'beam', 'shell');
  box([-0.16, 0, -3], [0, RY, RZ + 0.16], CREAM, 'wall', 'shell');
  box([-0.16, 0, RZ], [WX0, RY, RZ + 0.16], CREAM, 'wall', 'shell');
  box([WX0, 0, RZ], [WX1, WY0, RZ + 0.16], CREAM, 'wall', 'shell');
  box([WX0, WY1, RZ], [WX1, RY, RZ + 0.16], CREAM, 'wall', 'shell');
  box([WX1, 0, RZ], [RX + 1, RY, RZ + 0.16], CREAM, 'wall', 'shell');
  box([WX0 - 0.14, WY0 - 0.06, RZ - 0.12], [WX1 + 0.14, WY0, RZ + 0.16], CASE, 'frame', 'shell');
  box([WX0 - 0.09, WY0, RZ - 0.04], [WX0, WY1 + 0.09, RZ + 0.16], CASE, 'frame', 'shell');
  box([WX1, WY0, RZ - 0.04], [WX1 + 0.09, WY1 + 0.09, RZ + 0.16], CASE, 'frame', 'shell');
  box([WX0, WY1, RZ - 0.04], [WX1, WY1 + 0.09, RZ + 0.16], CASE, 'frame', 'shell');
  for (let i = 1; i < PANES[0]; i++) {
    const u = WX0 + (WX1 - WX0) * i / PANES[0];
    box([u - BAR / 2, WY0, RZ + 0.03], [u + BAR / 2, WY1, RZ + 0.09], CASE, 'frame', 'shell');
  }
  for (let j = 1; j < PANES[1]; j++) {
    const v = WY0 + (WY1 - WY0) * j / PANES[1];
    box([WX0, v - BAR / 2, RZ + 0.03], [WX1, v + BAR / 2, RZ + 0.09], CASE, 'frame', 'shell');
  }
  for (const [x0, x1] of [[WX0 - 0.36, WX0 - 0.07], [WX1 + 0.07, WX1 + 0.36]]) {
    box([x0, 0.42, RZ - 0.10], [x1, WY1 + 0.20, RZ - 0.03], [0.52, 0.10, 0.10], 'curtain');
  }
  cyl(0, [(WX0 + WX1) / 2, WY1 + 0.22, RZ - 0.07], 0.022, (WX1 - WX0) / 2 + 0.45, BRASS, '', 'deco');

  // fireplace
  const S = [0.50, 0.45, 0.40];
  box([0, 0, BZ0], [BX, FTOP, FZ0], S, 'stone');
  box([0, 0, FZ1], [BX, FTOP, BZ1], S, 'stone');
  box([0, FTOP, BZ0], [BX, RY, BZ1], S, 'stone');
  box([0, 0, FZ0], [0.20, FTOP, FZ1], [0.05, 0.04, 0.04], 'soot');
  box([0.20, 0.0, FZ0], [0.21, FTOP, FZ1], [0.03, 0.02, 0.02], 'fire', 'lamp');
  box([BX, 0, BZ0 + 0.08], [1.04, 0.05, BZ1 - 0.08], [0.40, 0.37, 0.34], 'hearth');
  for (const z of [FZ - 0.34, FZ + 0.34]) {
    box([0.22, 0, z - 0.02], [0.44, 0.07, z + 0.02], [0.03, 0.03, 0.03], '', 'deco');
    box([0.41, 0, z - 0.02], [0.44, 0.26, z + 0.02], [0.03, 0.03, 0.03], '', 'deco');
  }
  for (const [x, y, r] of [[0.28, 0.125, 0.055], [0.38, 0.12, 0.05], [0.33, 0.205, 0.045]]) {
    cyl(2, [x, y, FZ + (y > 0.2 ? 0.03 : 0)], r, 0.44, [0.10, 0.06, 0.04], 'log', 'deco');
  }
  box([BX, MANT - 0.10, BZ0 - 0.07], [0.74, MANT, BZ1 + 0.07], [0.30, 0.17, 0.08], 'mantel');
  for (const z of [BZ0 + 0.10, BZ1 - 0.10]) {
    box([BX, MANT - 0.30, z - 0.05], [0.62, MANT - 0.10, z + 0.05], [0.26, 0.15, 0.07], 'mantel', 'deco');
  }
  for (const [z0, col, cuff, tag] of [
    [2.14, RED, WHITE, 'sock'], [2.62, GREEN, WHITE, 'sock'],
    [3.12, WHITE, RED, 'sockstripe'], [3.62, RED, WHITE, 'sock'],
  ]) {
    box([0.74, 0.99, z0 - 0.065], [0.78, 1.26, z0 + 0.065], col, tag, 'deco');
    ell([0.76, 0.99, z0 + 0.05], [0.026, 0.065, 0.115], col, tag, 'deco');
    box([0.735, 1.24, z0 - 0.075], [0.785, 1.33, z0 + 0.075], cuff, 'cuff', 'deco');
  }
  for (let i = 0; i < 40; i++) {
    const [gx, gy, gz] = garlandPt(i / 39);
    ell([gx - 0.01, gy, gz], [0.045, 0.042, 0.06], FIR, 'garland', 'deco');
  }
  for (const [z, h] of CANDLES) {
    cyl(1, [0.56, MANT + 0.012, z], 0.05, 0.012, BRASS, '', 'deco');
    cyl(1, [0.56, MANT + 0.024 + h / 2, z], 0.026, h / 2, [0.93, 0.88, 0.76], 'candle', 'deco');
  }
  box([BX, MANT, 2.36], [BX + 0.025, MANT + 0.27, 2.58], [0.80, 0.70, 0.50], 'photo1', 'deco');
  box([BX, MANT, 3.22], [BX + 0.025, MANT + 0.21, 3.44], [0.60, 0.70, 0.80], 'photo2', 'deco');
  const wy = 2.24, wz = FZ, wr = 0.27;
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * 2 * Math.PI;
    ell([BX + 0.04, wy + wr * Math.cos(a), wz + wr * Math.sin(a)], [0.05, 0.078, 0.078], FIR, 'wreath', 'deco');
  }
  for (const dz of [-0.065, 0.065]) {
    ell([BX + 0.09, wy - wr, wz + dz], [0.03, 0.05, 0.065], RED, 'bow', 'deco');
    box([BX + 0.07, wy - wr - 0.17, wz + dz * 0.9 - 0.02], [BX + 0.10, wy - wr, wz + dz * 0.9 + 0.02], RED, 'bow', 'deco');
  }

  // tree
  const [tx, tz] = TREE;
  cyl(1, [tx, 0.22, tz], 0.06, 0.22, [0.22, 0.13, 0.07], '', 'tree');
  cone([tx, 0.13, tz], 0.86, 0.13, [0.66, 0.09, 0.09], 'skirt', 'deco');
  for (const [yb, rb, ya] of TIERS) cone([tx, ya, tz], rb, ya - yb, FIR, 'fir', 'tree');
  const TOCAM = Math.atan2(EYE[2] - TREE[1], EYE[0] - TREE[0]);
  const BAUBLES = [[0.85, 0.08, 0.08], [0.95, 0.68, 0.18], [0.14, 0.34, 0.85], [0.86, 0.88, 0.92], [0.62, 0.16, 0.62]];
  const R = rng(4);
  const placed = [];
  while (placed.length < 30) {
    const a = TOCAM + (R() * 3.4 - 1.7), y = 0.52 + R() * (2.34 - 0.52);
    const p = onTree(a, y, 0.0); p[1] -= 0.035;
    if (treeR(y) > 0.10 && placed.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 0.20)) {
      placed.push(p);
      ell(p, [0.052, 0.052, 0.052], BAUBLES[placed.length % 5], 'bauble', 'deco');
    }
  }
  cyl(1, [STAR[0], STAR[1] - 0.10, STAR[2]], 0.012, 0.05, GOLD, '', 'deco');
  for (const [x0, x1, h, z0, z1, y0, col, rib, tag] of [
    [1.42, 1.80, 0.27, 3.36, 3.66, 0, RED, WHITE, 'giftdots'],
    [1.08, 1.36, 0.42, 3.42, 3.66, 0, [0.16, 0.30, 0.62], GOLD, 'giftstripe'],
    [1.86, 2.22, 0.22, 3.76, 4.08, 0, [0.14, 0.42, 0.20], RED, 'gift'],
    [1.50, 1.72, 0.15, 3.42, 3.62, 0.27, WHITE, RED, 'gift'],
    [2.08, 2.30, 0.34, 4.26, 4.48, 0, GOLD, RED, 'giftstripe'],
    [1.88, 2.06, 0.15, 3.40, 3.58, 0, [0.60, 0.20, 0.55], WHITE, 'gift'],
    [0.52, 0.76, 0.20, 3.98, 4.20, 0.0, WHITE, GREEN, 'giftdots'],
  ]) {
    box([x0, y0, z0], [x1, y0 + h, z1], col, tag);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, e = 0.004;
    box([cx - 0.025, y0, z0 - e], [cx + 0.025, y0 + h + e, z1 + e], rib, 'ribbon', 'deco');
    box([x0 - e, y0, cz - 0.025], [x1 + e, y0 + h + e, cz + 0.025], rib, 'ribbon', 'deco');
    for (const d of [-0.04, 0.04]) ell([cx + d, y0 + h + 0.025, cz], [0.045, 0.03, 0.025], rib, 'ribbon', 'deco');
  }

  // furniture
  const [rcx, rcz, rhx, rhz] = RUG;
  box([rcx - rhx, 0, rcz - rhz], [rcx + rhx, 0.012, rcz + rhz], [0.55, 0.10, 0.09], 'rug', 'deco');
  const a0 = 2.52, a1 = 3.40, z0 = 2.74, z1 = 3.56;
  box([a0 + 0.02, 0.10, z0 + 0.03], [a1 - 0.02, 0.40, z1], VELVET, 'velvet');
  ell([(a0 + a1) / 2, 0.42, z0 + 0.36], [0.26, 0.075, 0.36], [0.18, 0.46, 0.45], 'velvet');
  for (const x of [a0, a1 - 0.20]) {
    box([x, 0.10, z0], [x + 0.20, 0.64, z1], VELVET, 'velvet');
    cyl(2, [x + 0.10, 0.64, (z0 + z1) / 2], 0.115, (z1 - z0) / 2, VELVET, 'velvet');
  }
  box([a0 + 0.04, 0.30, z1 - 0.22], [a1 - 0.04, 1.02, z1], VELVET, 'velvet');
  cyl(0, [(a0 + a1) / 2, 1.02, z1 - 0.11], 0.11, (a1 - a0) / 2 - 0.04, VELVET, 'velvet');
  ell([(a0 + a1) / 2, 0.76, z1 - 0.22], [0.26, 0.27, 0.08], [0.18, 0.46, 0.45], 'velvet');
  for (const x of [a0 + 0.03, a1 - 0.10]) {
    for (const z of [z0 + 0.03, z1 - 0.10]) box([x, 0, z], [x + 0.07, 0.10, z + 0.07], DARK, '', 'deco');
  }
  const kx = a1 - 0.20;
  cyl(2, [kx + 0.10, 0.64, z0 + 0.25], 0.135, 0.27, KNIT, 'knit');
  cyl(2, [kx + 0.10, 0.645, z0 + 0.20], 0.152, 0.13, KNIT, 'knit');
  for (let k = 0; k < 8; k++) {
    const z = z0 - 0.01 + 0.068 * k, hem = 0.25 + 0.05 * Math.sin(k * 1.9) + 0.010 * k;
    cyl(1, [a1 + 0.014, (0.66 + hem) / 2, z], 0.043, (0.66 - hem) / 2, KNIT, 'knit');
    cyl(1, [a1 + 0.014, hem - 0.03, z], 0.036, 0.03, KNIT, 'fringe', 'deco');
  }
  for (let k = 0; k < 4; k++) {
    const xx = kx + 0.02 + 0.062 * k, hem = 0.44 - 0.055 * k;
    cyl(1, [xx, (0.66 + hem) / 2, z0 - 0.014], 0.041, (0.66 - hem) / 2, KNIT, 'knitf');
    cyl(1, [xx, hem - 0.03, z0 - 0.014], 0.034, 0.03, KNIT, 'fringe', 'deco');
  }
  ell([kx - 0.01, 0.57, z0 + 0.24], [0.07, 0.11, 0.21], KNIT, 'knit');
  ell([kx - 0.13, 0.495, z0 + 0.25], [0.18, 0.035, 0.21], KNIT, 'knit');
  for (let k = 0; k < 4; k++) {
    const xx = kx - 0.26 + 0.062 * k, hem = 0.40 - 0.035 * k;
    cyl(1, [xx, (0.50 + hem) / 2, z0 + 0.02], 0.04, (0.50 - hem) / 2, KNIT, 'knitf');
    cyl(1, [xx, hem - 0.025, z0 + 0.02], 0.033, 0.025, KNIT, 'fringe', 'deco');
  }

  // side table
  const [stx, stz] = TABLE;
  cyl(1, [stx, 0.555, stz], 0.27, 0.018, [0.58, 0.36, 0.17], 'tabletop');
  cyl(1, [stx, 0.575, stz], 0.21, 0.002, [0.93, 0.90, 0.82], 'doily', 'deco');
  cyl(1, [stx, 0.28, stz], 0.03, 0.27, DARK);
  cyl(1, [stx, 0.015, stz], 0.15, 0.015, DARK, '', 'deco');

  // cocoa mug
  const [mx, my, mz] = MUG;
  cyl(1, [mx, my + 0.075, mz], 0.068, 0.075, [0.80, 0.12, 0.10], 'mug');
  cyl(1, [mx, my + 0.148, mz], 0.056, 0.004, [0.30, 0.15, 0.07], 'cocoa', 'deco');
  ell([mx + 0.015, my + 0.154, mz - 0.01], [0.018, 0.012, 0.018], WHITE, '', 'deco');
  ell([mx - 0.02, my + 0.154, mz + 0.012], [0.016, 0.012, 0.016], WHITE, '', 'deco');
  box([mx - 0.115, my + 0.04, mz - 0.012], [mx - 0.065, my + 0.115, mz + 0.012], [0.80, 0.12, 0.10], '', 'deco');

  // cookies
  const px = stx + 0.07, pz = stz + 0.10;
  cyl(1, [px, 0.578, pz], 0.125, 0.006, WHITE, 'plate', 'deco');
  for (const [dx, dz, dy] of [[-0.045, -0.03, 0], [0.05, -0.02, 0], [0.0, 0.055, 0], [0.0, 0.0, 0.016]]) {
    cyl(1, [px + dx, 0.592 + dy, pz + dz], 0.042, 0.008, [0.72, 0.48, 0.22], 'cookie', 'deco');
  }

  // FLAT 3D CREAM ENVELOPE + RED WAX SEAL resting horizontally on the tabletop plane!
  P.push(makeOBox(
    [ENV_POS[0], ENV_POS[1] + ENV_HH, ENV_POS[2]],
    [ENV_U, [0, 1, 0], ENV_V],
    [ENV_HW, ENV_HH, ENV_HD],
    [0.95, 0.89, 0.75], 'envelope', 'deco',
  ));
  cyl(1, [ENV_POS[0], ENV_POS[1] + ENV_HH * 2 + 0.0025, ENV_POS[2]], 0.017, 0.0028, [0.76, 0.09, 0.10], 'waxseal', 'deco');

  // bookshelf
  const b0 = 3.74, b1 = 4.60;
  box([b0, 0, RZ - 0.34], [b1, 2.18, RZ], [0.30, 0.18, 0.09], 'shelf');
  for (const y of [0.08, 0.60, 1.12, 1.64]) {
    box([b0 + 0.05, y, RZ - 0.352], [b1 - 0.05, y + 0.44, RZ - 0.34], [0.5, 0.5, 0.5], 'books', 'deco');
  }
  cyl(1, [b0 + 0.22, 2.26, RZ - 0.17], 0.08, 0.08, [0.70, 0.30, 0.16], '', 'deco');
  for (const [dx, dy, dz] of [[0, 0.22, 0], [-0.10, 0.17, 0.03], [0.10, 0.18, -0.03], [0, 0.15, -0.09]]) {
    ell([b0 + 0.22 + dx, 2.26 + dy, RZ - 0.17 + dz], [0.10, 0.06, 0.10], [0.80, 0.08, 0.10], 'poinsettia', 'deco');
  }

  // outdoors
  box([-90, -1, RZ + 0.16], [90, -0.15, ZB], [0.80, 0.85, 0.95], 'snow', 'out');
  box([WX0 - 0.12, WY0 - 0.03, RZ + 0.16], [WX1 + 0.12, WY0 + 0.075, RZ + 0.32], [0.85, 0.90, 1.0], 'snowcap', 'out');
  box([-60, -0.15, RZ + 4.5], [60, 0.42, RZ + 4.9], [0.30, 0.28, 0.27], 'lowwall', 'out');
  box([-60, 0.42, RZ + 4.45], [60, 0.55, RZ + 4.95], [0.85, 0.90, 1.0], 'snowcap', 'out');
  const ppx = 0.75, ppz = RZ + 8.0;
  cyl(1, [ppx, 0.2, ppz], 0.10, 0.4, [0.16, 0.10, 0.07], '', 'out');
  for (const [yb, rb, ya] of [[0.35, 1.05, 1.70], [1.05, 0.85, 2.35], [1.75, 0.62, 2.95], [2.40, 0.40, 3.45]]) {
    cone([ppx, ya, ppz], rb, ya - yb, [0.06, 0.20, 0.12], 'pine', 'out');
  }
  const [lx, ly, lz] = LAMP;
  box([lx - 0.05, -0.15, lz - 0.05], [lx + 0.05, ly - 0.16, lz + 0.05], [0.05, 0.06, 0.06], '', 'out');
  box([lx - 0.16, ly - 0.16, lz - 0.16], [lx + 0.16, ly + 0.16, lz + 0.16], [1.0, 0.80, 0.45], 'lampglass', 'lamp');
  box([lx - 0.22, ly + 0.16, lz - 0.22], [lx + 0.22, ly + 0.26, lz + 0.22], [0.85, 0.90, 1.0], 'snowcap', 'out');
  box([-90, -1, ZB], [90, 30, ZB + 0.1], [0.05, 0.07, 0.14], 'backdrop', 'out');

  const ghost = buildCat({ breath: 0, ear: 0 }, 'ghost').prims;
  return P.concat(ghost);
}

const SPINES = [
  [0.72, 0.20, 0.16], [0.20, 0.36, 0.62], [0.90, 0.80, 0.52], [0.24, 0.50, 0.30],
  [0.88, 0.56, 0.18], [0.50, 0.26, 0.48], [0.92, 0.90, 0.84], [0.16, 0.22, 0.36],
];
const STONES = [
  [0.56, 0.50, 0.44], [0.42, 0.38, 0.35], [0.64, 0.55, 0.44],
  [0.36, 0.34, 0.34], [0.58, 0.46, 0.37], [0.48, 0.46, 0.45],
];
const HOUSES = [
  [-15.6, 5.0, 2.6, 2.0, [0.20, 0.17, 0.16]],
  [-9.9, 5.4, 2.9, 2.1, [0.30, 0.13, 0.10]],
  [-4.1, 4.8, 2.6, 2.3, [0.32, 0.28, 0.22]],
  [1.6, 5.2, 2.8, 2.0, [0.20, 0.17, 0.16]],
];

function pickColor(arr, k) {
  const idx = Math.max(0, Math.min(arr.length - 1, Math.floor(k * arr.length)));
  return arr[idx];
}

// Timing helpers matching livingroom.py
const LOOP = ROOM_MUSIC.LOOP;
const T_STAR = ROOM_MUSIC.T_STAR;
const T_CODA = ROOM_MUSIC.T_CODA;
const T_LAST = ROOM_MUSIC.T_LAST;
const T_GLINT = 0.25;
const T_POP = 18.28;

const VERSE = ROOM_MUSIC.MELODY.filter((m) => m[3] === 'verse');
const CODA = ROOM_MUSIC.MELODY.filter((m) => m[3] === 'coda');
const NOTE_T = ROOM_MUSIC.MELODY.map((m) => m[0]);
const PITCH = [...new Set(ROOM_MUSIC.MELODY.map((m) => hz(m[2])))].sort((a, b) => a - b);
const NOTE_G = ROOM_MUSIC.MELODY.map((m) => PITCH.indexOf(hz(m[2])) % 4);

function makeRunner(notes) {
  const at = notes.map((n) => n[0]);
  const done = [0];
  let acc = 0;
  for (let i = 0; i < notes.length - 1; i++) { acc += notes[i][1]; done.push(acc); }
  const total = done[done.length - 1] || 1;
  return (t) => {
    let k = 0;
    while (k < at.length - 2 && at[k + 1] <= t) k++;
    const x = clamp((t - at[k]) / (0.6 * (at[k + 1] - at[k])));
    return NB * (done[k] + (done[k + 1] - done[k]) * (1 - (1 - x) * (1 - x))) / total;
  };
}
const runVerse = makeRunner(VERSE);
const runCoda = makeRunner(CODA);

const { CLOCK, RAN, T_ON, T_OFF } = (() => {
  const n = Math.floor(LOOP * 240);
  const clk = new Float32Array(n);
  const ran = new Float32Array(n);
  const ranC = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / 240;
    clk[i] = t;
    ran[i] = runVerse(t);
    ranC[i] = runCoda(t);
  }
  const ton = new Float32Array(NB);
  const toff = new Float32Array(NB);
  let i1 = 0, i2 = 0;
  for (let b = 0; b < NB; b++) {
    const target = b + 0.5;
    while (i1 < n - 1 && ran[i1] < target) i1++;
    while (i2 < n - 1 && ranC[i2] < target) i2++;
    ton[b] = clk[i1];
    toff[b] = clk[i2];
  }
  return { CLOCK: clk, RAN: ran, T_ON: ton, T_OFF: toff };
})();

function interpRanToClock(q) {
  if (q <= RAN[0]) return CLOCK[0];
  const last = RAN.length - 1;
  if (q >= RAN[last]) return CLOCK[last];
  let lo = 0, hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (RAN[mid] <= q) lo = mid; else hi = mid;
  }
  return CLOCK[lo];
}

function roadPt(q) {
  q = clamp(q, 0, NB);
  const i = Math.min(Math.floor(q), NB - 1);
  const f = q - i;
  const a = PATH[i], b = PATH[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

function pose(t) {
  const a = ((t / (LOOP / 8)) % 1 + 1) % 1;
  const breath = a < 0.42 ? -Math.cos(Math.PI * a / 0.42) : Math.cos(Math.PI * (a - 0.42) / 0.58);
  const d = ((t % LOOP) + LOOP) % LOOP - T_POP - 0.07;
  const ear = Math.exp(-((d / 0.09) ** 2)) + 0.45 * Math.exp(-(((d - 0.30) / 0.09) ** 2));
  return { breath, ear };
}

function story(t) {
  const tt = Math.max(0, t);
  const s = runVerse(tt);
  const star =
    smooth(T_STAR, T_STAR + 0.2, tt) *
    (1 + 1.2 * Math.exp(-Math.max(tt - T_STAR, 0) * 1.6)) *
    (1 + 0.04 * Math.sin(tt * 2.2));
  const a = tt - T_STAR - 0.25;
  const fire = a < 0 ? 0.0 :
    smooth(0, 0.9, a) *
    (1 + 0.75 * Math.exp(-Math.max(a - 0.9, 0) * 0.9));
  const side = smooth(T_STAR + 0.3, T_STAR + 1.8, tt);
  const out = 0.05 + 0.20 * smooth(0.3 * NB, NB, s) + 0.75 * smooth(T_STAR, T_STAR + 1.6, tt);
  const glint = smooth(T_GLINT, T_GLINT + 0.5, tt) * (1 - smooth(T_STAR, T_STAR + 0.15, tt));
  return { t: tt, s, star, fire, side, out, glint, cat: pose(tt) };
}

const BACK = [0.45, 0.45, -0.77];
const WARMW = [1.0, 0.78, 0.50];
const FIREC = [1.0, 0.61, 0.31];
const SIDEC = [1.0, 0.80, 0.56];
const NIGHT = [0.11, 0.17, 0.34];

export class RoomScene {
  constructor() {
    this.name = 'Scene 3 · Christmas Eve';
    this.hover = false;
    this.info = { fire: 0, bulbs: 0, totalBulbs: NB, snow: 0 };
    this._baked = false;
    this._bakeJob = null;
    this._glimpseRGBA = null;
    this.img = new Float32Array(W * H * 3);
    this.rgba = new Uint8ClampedArray(W * H * 4);
    this._lv = new Float32Array(NB);
    this._cand = new Float32Array(3);

    // Precompute deterministic snow particles (1500 flakes)
    const Rs = rng(17);
    this.snowN = 1500;
    this.snowBase = new Float32Array(this.snowN * 3);
    this.snowPh = new Float32Array(this.snowN);
    this.snowTurns = new Uint8Array(this.snowN);
    this.snowSway = new Uint8Array(this.snowN);
    for (let i = 0; i < this.snowN; i++) {
      this.snowBase[i * 3] = Rs() * 26 - 18;
      this.snowBase[i * 3 + 1] = Rs() * 8.0 - 0.3;
      this.snowBase[i * 3 + 2] = Rs() * 21.0 + RZ + 0.5;
      this.snowPh[i] = Rs() * 6.283185;
      this.snowTurns[i] = 2 + ((Rs() * 3) | 0);
      this.snowSway[i] = 2 + ((Rs() * 4) | 0);
    }

    // Precompute steam & fire sparks
    const Rst = rng(23);
    this.steamR = Array.from({ length: 40 }, () => [Rst(), Rst() * 6.283, Rst() * 6.283]);
    const Rsp = rng(31);
    this.sparkR = Array.from({ length: 14 }, () => [Rsp(), Rsp() - 0.5, Rsp() * 6]);
  }

  get isBaked() {
    return this._baked;
  }

  /** Initialize incremental bake state once */
  _initBakeJob() {
    if (this._bakeJob) return this._bakeJob;
    const N = W * H;
    const prims = buildPrims();
    const solid = prims.filter((p) => p.grp !== 'lamp');
    const notree = solid.filter((p) => p.grp !== 'tree' && p.tag !== 'bauble' && p.tag !== 'skirt');
    const inside = solid.filter((p) => p.grp !== 'out');
    const aoThings = solid.filter((p) => p.grp !== 'ghost');
    const visiblePrims = prims.filter((p) => p.grp !== 'ghost');

    this._bakeJob = {
      phase: 0,
      cursor: 0,
      sub: 0,
      N,
      solid, notree, inside, aoThings, visiblePrims,
      D: new Float32Array(N * 3),
      T: new Float32Array(N),
      P: new Float32Array(N * 3),
      Nrm: new Float32Array(N * 3),
      ID: new Int32Array(N),
      ALB: new Float32Array(N * 3),
      EM: new Float32Array(N * 3),
      OUT: new Uint8Array(N),
      INS: new Uint8Array(N),
      GLASS: new Uint8Array(N),
      FLOOR: new Uint8Array(N),
      ENV_MASK: new Uint8Array(N),
      FIRE_IDX: [], LOG_IDX: [], FROST_IDX: [], GLASS_IDX: [],
      plTasks: null,
      plOut: null,
      Rao: rng(3),
      ao: new Float32Array(N),
      moonL: new Float32Array(N),
      bulbGlows: new Array(NB),
      candGlows: new Array(CANDLE.length),
    };
    return this._bakeJob;
  }

  /**
   * Perform up to `budgetMs` milliseconds of Scene 3 baking work without blocking the UI.
   * Returns `true` once baking + dome glimpse pre-warming is completely finished.
   */
  bakeStep(budgetMs = 10) {
    if (this._baked) return true;
    const job = this._initBakeJob();
    const deadline = performance.now() + budgetMs;
    const {
      N, solid, notree, inside, aoThings, visiblePrims,
      D, T, P, Nrm, ID, ALB, EM, OUT, INS, GLASS, FLOOR, ENV_MASK,
      FIRE_IDX, LOG_IDX, FROST_IDX, GLASS_IDX,
    } = job;
    const [ex, ey, ez] = EYE;

    while (!this._baked) {
      // Phase 0: Cast primary rays (row chunks)
      if (job.phase === 0) {
        const endY = Math.min(H, job.cursor + 12);
        for (let py = job.cursor; py < endY; py++) {
          const uy = -(py + 0.5 - H / 2) / FOC;
          for (let px = 0; px < W; px++) {
            const idx = py * W + px, i3 = idx * 3;
            const ux = (px + 0.5 - W / 2) / FOC;
            let dx = CF[0] + ux * CR[0] + uy * CU[0];
            let dy = CF[1] + ux * CR[1] + uy * CU[1];
            let dz = CF[2] + ux * CR[2] + uy * CU[2];
            const l = Math.hypot(dx, dy, dz);
            dx /= l; dy /= l; dz /= l;
            if (Math.abs(dx) < 1e-7) dx = 1e-7;
            if (Math.abs(dy) < 1e-7) dy = 1e-7;
            if (Math.abs(dz) < 1e-7) dz = 1e-7;
            D[i3] = dx; D[i3 + 1] = dy; D[i3 + 2] = dz;

            let bestT = INF, bestK = -1;
            for (let k = 0; k < visiblePrims.length; k++) {
              const t = hitOne(visiblePrims[k], ex, ey, ez, dx, dy, dz);
              if (t < bestT) { bestT = t; bestK = k; }
            }
            T[idx] = bestT;
            ID[idx] = bestK;
            const clampedT = bestT < 500 ? bestT : 500;
            const hx = ex + dx * clampedT, hy = ey + dy * clampedT, hz_ = ez + dz * clampedT;
            P[i3] = hx; P[i3 + 1] = hy; P[i3 + 2] = hz_;
            if (bestK >= 0) normalOne(visiblePrims[bestK], hx, hy, hz_, Nrm, i3);
          }
        }
        job.cursor = endY;
        if (job.cursor >= H) { job.phase = 1; job.cursor = 0; }
      }
      // Phase 1: Procedural paint + masks (pixel chunks)
      else if (job.phase === 1) {
        const pw = (WX1 - WX0) / PANES[0], ph = (WY1 - WY0) / PANES[1];
        const endI = Math.min(N, job.cursor + 9000);
        for (let idx = job.cursor; idx < endI; idx++) {
      const i3 = idx * 3;
      const k = ID[idx];
      const pr = k >= 0 ? visiblePrims[k] : null;
      const tag = pr ? pr.tag : '';
      const grp = pr ? pr.grp : 'void';
      const isOut = grp === 'out' || tag === 'lampglass';
      OUT[idx] = isOut ? 1 : 0;
      INS[idx] = (!isOut && T[idx] < INF) ? 1 : 0;
      if (tag === 'fire') FIRE_IDX.push(idx);
      else if (tag === 'log') LOG_IDX.push(idx);
      else if (tag === 'floor') FLOOR[idx] = 1;
      else if (tag === 'envelope' || tag === 'waxseal') ENV_MASK[idx] = 1;

      // Window glass & frost corners
      const dz = D[i3 + 2];
      if ((isOut || T[idx] >= INF) && dz > 0) {
        const s = (RZ + 0.06 - ez) / dz;
        const gu = ex + D[i3] * s, gv = ey + D[i3 + 1] * s;
        if (gu > WX0 && gu < WX1 && gv > WY0 && gv < WY1) {
          GLASS[idx] = 1;
          GLASS_IDX.push(idx);
          const lu = frac((gu - WX0) / pw);
          const lv = frac((gv - WY0) / ph) * ph - BAR / 2;
          const drift = 0.035 + 0.16 * Math.pow(2 * Math.abs(lu - 0.5), 3) + 0.012 * Math.sin(gu * 50);
          if (lv < drift) FROST_IDX.push(idx);
        }
      }

      if (!pr) continue;
      let ar = pr.col[0], ag = pr.col[1], ab = pr.col[2];
      let er = 0, eg = 0, eb = 0;
      const x = P[i3], y = P[i3 + 1], z = P[i3 + 2];
      const nx = Nrm[i3], ny = Nrm[i3 + 1], nz = Nrm[i3 + 2];
      const cell = hash01(Math.floor(x * 14) + Math.floor(y * 14) * 7 + Math.floor(z * 14) * 3);
      const fine = hash01(Math.floor(x * 40) + Math.floor(y * 40) * 7 + Math.floor(z * 40) * 3);
      const along = Math.abs(nx) > 0.5 ? z : x;

      if (tag === 'floor') {
        const b = Math.floor(z / 0.14);
        const f = 0.74 + 0.44 * hash01(b) - (Math.abs(z / 0.14 - b - 0.5) > 0.43 ? 0.28 : 0) -
          (Math.abs(frac(x / 1.9 + hash01(b + 9)) - 0.5) > 0.49 ? 0.2 : 0);
        ar *= f; ag *= f; ab *= f;
      } else if (tag === 'wall') {
        if (y < 0.90) {
          const f = 0.80 + 0.25 * hash01(Math.floor(along / 0.40)) - (frac(along / 0.40) < 0.06 ? 0.35 : 0);
          ar = WOOD[0] * f; ag = WOOD[1] * f; ab = WOOD[2] * f;
          if ((y > 0.84 && y < 0.90) || y < 0.10) { ar = WOOD[0] * 0.6; ag = WOOD[1] * 0.6; ab = WOOD[2] * 0.6; }
        } else {
          const f = frac(along / 0.22) < 0.5 ? 1.0 : 0.90;
          ar *= f; ag *= f; ab *= f;
        }
      } else if (tag === 'ceil') {
        const f = 0.85 + 0.2 * hash01(Math.floor(x / 0.3));
        ar *= f; ag *= f; ab *= f;
      } else if (tag === 'stone' || tag === 'hearth') {
        const v = Math.abs(ny) > 0.5 ? x : y;
        const row = Math.floor(v / 0.17);
        const u = along / 0.30 + hash01(row) * 0.9;
        if (frac(u) < 0.07 || frac(v / 0.17) < 0.10) {
          ar = 0.16; ag = 0.14; ab = 0.13;
        } else {
          const st = pickColor(STONES, hash01(Math.floor(u) * 3.1 + row * 7.7));
          const f = 0.82 + 0.3 * cell;
          ar = st[0] * f; ag = st[1] * f; ab = st[2] * f;
        }
        if (x < BX - 0.01 && z > FZ0 - 0.01 && z < FZ1 + 0.01 && y < FTOP + 0.01) { ar *= 0.3; ag *= 0.3; ab *= 0.3; }
      } else if (tag === 'mantel') {
        const f = 0.8 + 0.4 * hash01(Math.floor(y / 0.025) + Math.floor(z / 0.6));
        ar *= f; ag *= f; ab *= f;
      } else if (tag === 'sockstripe') {
        if (frac(y / 0.09) < 0.5) { ar = RED[0]; ag = RED[1]; ab = RED[2]; }
      } else if (tag === 'garland' || tag === 'wreath' || tag === 'fir' || tag === 'pine') {
        const f = 0.55 + 0.95 * fine;
        ar *= f; ag *= f; ab *= f;
        if ((tag === 'garland' || tag === 'wreath') && cell > 0.90) { ar = 0.85; ag = 0.10; ab = 0.08; }
        if (tag === 'fir') {
          const dtr = Math.hypot(x - TREE[0], z - TREE[1]);
          for (const [yb, rb] of TIERS) {
            if (y > yb && y < yb + 0.10 && dtr > rb * 0.80) { ar *= 1.5; ag *= 1.5; ab *= 1.5; break; }
          }
        }
        if (tag === 'pine' && hash01(Math.floor(x * 5) + Math.floor(y * 9) * 7 + Math.floor(z * 5) * 3) > 0.42) {
          ar = 0.80; ag = 0.86; ab = 0.98;
        }
      } else if (tag === 'skirt') {
        if (Math.hypot(x - TREE[0], z - TREE[1]) > 0.76) { ar = WHITE[0]; ag = WHITE[1]; ab = WHITE[2]; }
      } else if (tag === 'bauble') {
        const hl = Math.pow(Math.max(0, (nx * -0.2 + ny * 0.75 + nz * -0.6) / 0.98), 12);
        const f = 0.75 + 0.35 * ny;
        ar = ar * f + hl * 0.9; ag = ag * f + hl * 0.9; ab = ab * f + hl * 0.9;
      } else if (tag === 'giftdots') {
        const q = Math.abs(ny) > 0.5 ? z : y;
        if (Math.hypot(frac(along / 0.09) - 0.5, frac(q / 0.09) - 0.5) < 0.24) { ar = 0.96; ag = 0.90; ab = 0.80; }
      } else if (tag === 'giftstripe') {
        const q = Math.abs(ny) > 0.5 ? z : y;
        if (frac((along + q) / 0.10) < 0.4) { ar *= 0.55; ag *= 0.55; ab *= 0.55; }
      } else if (tag === 'rug') {
        const a = (x - RUG[0]) / RUG[2], bb = (z - RUG[1]) / RUG[3];
        const edge = Math.max(Math.abs(a), Math.abs(bb));
        const manh = Math.abs(a) + Math.abs(bb);
        if (Math.hypot(frac(a * 3.5) - 0.5, frac(bb * 3.5) - 0.5) < 0.16) { ar = 0.80; ag = 0.55; ab = 0.20; }
        if (manh < 0.50) { ar = 0.90; ag = 0.82; ab = 0.62; }
        if (manh < 0.40) { ar = 0.10; ag = 0.28; ab = 0.20; }
        if (manh < 0.16) { ar = 0.80; ag = 0.55; ab = 0.20; }
        if (edge > 0.76) { ar = 0.90; ag = 0.82; ab = 0.62; }
        if (edge > 0.81 && edge < 0.88 && frac((a + bb) * 6) < 0.5) { ar = 0.10; ag = 0.28; ab = 0.20; }
        if (edge > 0.94) { ar = 0.40; ag = 0.07; ab = 0.07; }
        const f = 0.88 + 0.2 * cell;
        ar *= f; ag *= f; ab *= f;
      } else if (tag === 'velvet') {
        const f = 0.86 + 0.22 * cell;
        ar *= f; ag *= f; ab *= f;
      } else if (tag === 'knit' || tag === 'knitf') {
        const across = tag === 'knit' ? z : x;
        const down = tag === 'knit' ? (Math.abs(ny) > 0.7 ? x : y) : y;
        const c = frac(across / 0.075);
        const rope = frac(down / 0.06 + Math.abs(c - 0.33) * 1.7) < 0.55 ? 1.08 : 0.74;
        const f = c < 0.66 ? rope : 0.52 + (frac(down / 0.03) < 0.5 ? 0.12 : 0);
        ar *= f; ag *= f; ab *= f;
      } else if (tag === 'fringe') {
        const f = frac((Math.abs(nx) > Math.abs(nz) ? z : x) / 0.034) < 0.55 ? 1.0 : 0.16;
        ar *= f; ag *= f; ab *= f;
      } else if (tag === 'tabletop') {
        const f = 0.85 + 0.25 * hash01(Math.floor(z / 0.05));
        ar *= f; ag *= f; ab *= f;
      } else if (tag === 'doily') {
        if (Math.hypot(x - TABLE[0], z - TABLE[1]) > 0.17 && frac(Math.atan2(z - TABLE[1], x - TABLE[0]) * 14 / Math.PI) < 0.4) {
          ar *= 0.55; ag *= 0.55; ab *= 0.55;
        }
      } else if (tag === 'mug') {
        if (Math.abs(y - MUG[1] - 0.075) < 0.02) { ar = WHITE[0]; ag = WHITE[1]; ab = WHITE[2]; }
      } else if (tag === 'cookie') {
        if (cell > 0.72) { ar = 0.22; ag = 0.11; ab = 0.05; }
      } else if (tag === 'envelope') {
        // Cream paper with crisp triangular flap crease on the horizontal top face
        const dx = x - ENV_POS[0], dz_ = z - ENV_POS[2];
        const lu = dx * ENV_U[0] + dz_ * ENV_U[2]; // -ENV_HW .. ENV_HW
        const lv = dx * ENV_V[0] + dz_ * ENV_V[2]; // -ENV_HD .. ENV_HD
        const f = 0.96 + 0.06 * fine;
        ar *= f; ag *= f; ab *= f;
        if (ny > 0.5) {
          // Flap V-crease from far corners (-ENV_HW, ENV_HD) and (ENV_HW, ENV_HD) to center (0, 0)
          const flapLine = Math.abs(lv - (Math.abs(lu) / ENV_HW) * ENV_HD);
          const edge = Math.abs(lu) > ENV_HW - 0.005 || Math.abs(lv) > ENV_HD - 0.005;
          if (flapLine < 0.006 || edge) { ar *= 0.72; ag *= 0.68; ab *= 0.64; }
          else if (lv > (Math.abs(lu) / ENV_HW) * ENV_HD) { ar *= 1.03; ag *= 1.02; ab *= 1.0; }
        }
      } else if (tag === 'waxseal') {
        const d = Math.hypot(x - ENV_POS[0], z - ENV_POS[2]);
        if (d > 0.011 && d < 0.0145) { ar *= 0.75; ag *= 0.75; ab *= 0.75; }
      } else if (tag === 'books') {
        const bk = Math.floor(x / 0.05);
        const shelf = Math.floor((y - 0.08) / 0.52);
        const row = (y - 0.08 - shelf * 0.52) / 0.44;
        if (row > 0.62 + 0.36 * hash01(bk + shelf * 17) || frac(x / 0.05) < 0.12) {
          ar = 0.07; ag = 0.045; ab = 0.03;
        } else {
          const sp = pickColor(SPINES, hash01(bk * 1.7 + shelf * 31));
          const f = 0.85 + (frac(row * 3.0) > 0.15 ? 0.15 : 0);
          ar = sp[0] * f; ag = sp[1] * f; ab = sp[2] * f;
        }
      } else if (tag === 'curtain') {
        const f = 0.72 + 0.4 * Math.abs(Math.sin(x * 34));
        ar *= f; ag *= f; ab *= f;
      } else if (tag === 'photo1' || tag === 'photo2') {
        const zc = tag === 'photo1' ? 2.47 : 3.33;
        if (Math.hypot(z - zc, y - MANT - 0.11) < 0.05) { ar = 0.90; ag = 0.72; ab = 0.58; }
        if (Math.abs(z - zc) > 0.085 || y < MANT + 0.03 || frac((y - MANT) / 0.24 + 0.02) > 0.93) { ar = 0.25; ag = 0.15; ab = 0.08; }
      } else if (tag === 'poinsettia') {
        const f = 0.7 + 0.5 * cell;
        ar *= f; ag *= f; ab *= f;
      } else if (tag === 'snow') {
        if (z > RZ + 14.6 && z < RZ + 19.0) {
          ar = 0.48; ag = 0.52; ab = 0.64;
          if (Math.abs(Math.abs(z - RZ - 16.8) - 0.9) < 0.22) { ar = 0.30; ag = 0.32; ab = 0.40; }
        }
        const f = 0.9 + 0.2 * hash01(Math.floor(x * 2.1) + Math.floor(z * 1.3) * 5);
        ar *= f; ag *= f; ab *= f;
      } else if (tag === 'lowwall') {
        const f = 0.7 + 0.6 * cell;
        ar *= f; ag *= f; ab *= f;
      } else if (tag === 'lampglass') {
        er = 2.6; eg = 1.9; eb = 0.9;
      } else if (tag === 'backdrop') {
        const kk = clamp(1 - (y - 1.5) / 5.5);
        let cr = 0.030 * (1 - kk) + 0.105 * kk, cg = 0.042 * (1 - kk) + 0.11 * kk, cb = 0.10 * (1 - kk) + 0.20 * kk;
        const ridge = 4.1 + 0.5 * Math.sin(x * 0.23 + 1.0) + 0.25 * Math.sin(x * 0.71);
        const tr = ridge + 1.1 * (1 - 2 * Math.abs(frac(x / 0.9 + 0.3 * hash01(Math.floor(x / 0.9))) - 0.5)) * (0.4 + hash01(Math.floor(x / 0.9) + 7));
        if (y < tr) { cr = 0.028; cg = 0.045; cb = 0.065; }
        if (y < tr && y > tr - 0.28) { cr = 0.20; cg = 0.25; cb = 0.38; }
        if (y < ridge - 0.45) { cr = 0.15; cg = 0.19; cb = 0.31; }
        let eer = 0, eeg = 0, eeb = 0;
        for (let hi = 0; hi < HOUSES.length; hi++) {
          const [xc, w, hw, hr, col] = HOUSES[hi];
          const dx = x - xc;
          const half = w / 2 + 0.35 - (y - hw) * (w / 2 - 0.4) / hr;
          if (Math.abs(dx - w * 0.22) < 0.24 && y > hw && y < hw + hr + 0.55) {
            cr = col[0] * 0.5; cg = col[1] * 0.5; cb = col[2] * 0.5; eer = eeg = eeb = 0;
            if (y > hw + hr + 0.40) { cr = 0.40; cg = 0.47; cb = 0.66; }
          }
          if (y >= hw && y < hw + hr && Math.abs(dx) < half) {
            const rf = 0.85 + 0.25 * (y - hw) / hr;
            cr = 0.36 * rf; cg = 0.43 * rf; cb = 0.63 * rf; eer = eeg = eeb = 0;
          }
          if (Math.abs(dx) < w / 2 && y < hw) {
            const wf = y > hw - 0.14 ? 0.2 : 0.42;
            cr = col[0] * wf; cg = col[1] * wf; cb = col[2] * wf; eer = eeg = eeb = 0;
            const wxs = [-w * 0.29, 0.0, w * 0.29];
            for (let j = 0; j < 3; j++) {
              const wx = wxs[j];
              const lit = hash01(hi * 3.7 + j * 1.3) > 0.30;
              const door = j === 1 && hi % 2 === 0;
              if (Math.abs(dx - wx) < (door ? 0.36 : 0.44) && y > (door ? -0.15 : 0.95) && y < 1.95) {
                if (door) { cr = 0.10; cg = 0.05; cb = 0.04; }
                else {
                  cr = 0.03; cg = 0.035; cb = 0.05;
                  const bars = Math.abs(dx - wx) < 0.05 || Math.abs(y - 1.45) < 0.05;
                  if (lit && !bars) { eer = 1.15; eeg = 0.66 * 1.15; eeb = 0.26 * 1.15; }
                }
              }
              if (!door && Math.abs(dx - wx) < 0.52 && y > 0.82 && y < 0.95) { cr = 0.40; cg = 0.47; cb = 0.66; }
            }
          }
        }
        if (y < 0.05) { cr = 0.16; cg = 0.20; cb = 0.32; }
        ar = ag = ab = 0;
        er = cr * 0.85 + eer; eg = cg * 0.85 + eeg; eb = cb * 0.85 + eeb;
      }

      ALB[i3] = ar; ALB[i3 + 1] = ag; ALB[i3 + 2] = ab;
      EM[i3] = er; EM[i3 + 1] = eg; EM[i3 + 2] = eb;
        }
        job.cursor = endI;
        if (job.cursor >= N) {
          job.phase = 2;
          job.sub = 0;
          job.cursor = 0;
          job.plTasks = [
            ['fire1', FIRE1, solid, 0.0, 0.5],
            ['fire2', FIRE2, solid, 0.0, 0.5],
            ['fireb', [1.25, 0.45, FZ], null, 0.6, 1.2],
            ['tr1', [TREE[0], 0.9, TREE[1]], notree, 0.3, 0.8],
            ['tr2', [TREE[0], 1.6, TREE[1]], notree, 0.3, 0.8],
            ['starL', STAR, notree, 0.2, 0.4],
            ['mantL', [1.0, MANT + 0.12, FZ], solid, 0.3, 0.6],
            ['sideL', SIDE, solid, 0.25, 1.0],
            ['lampL', LAMP, null, 0.4, 2.0],
          ];
          job.plOut = new Float32Array(N);
        }
      }
      // Phase 2: Static point-light maps (chunked)
      else if (job.phase === 2) {
        const [name, S, things, wrap, soft] = job.plTasks[job.sub];
        const out = job.plOut;
        const [sx, sy, sz] = S;
        const endI = Math.min(N, job.cursor + (things ? 5500 : 20000));
        for (let i = job.cursor; i < endI; i++) {
          if (!INS[i] && things !== null) continue;
          const i3 = i * 3;
          const px = P[i3], py = P[i3 + 1], pz = P[i3 + 2];
          const lx = sx - px, ly = sy - py, lz = sz - pz;
          const d2 = lx * lx + ly * ly + lz * lz;
          const d = Math.sqrt(d2) || 1e-6;
          const nl = (Nrm[i3] * lx + Nrm[i3 + 1] * ly + Nrm[i3 + 2] * lz) / d;
          const e = clamp((nl + wrap) / (1 + wrap)) / (soft + d2);
          if (e > 1e-4) {
            if (things && shadowedOne(px + Nrm[i3] * 4e-3, py + Nrm[i3 + 1] * 4e-3, pz + Nrm[i3 + 2] * 4e-3, lx / d, ly / d, lz / d, d - 0.05, things)) {
              continue;
            }
            out[i] = e;
          }
        }
        job.cursor = endI;
        if (job.cursor >= N) {
          job[name] = out;
          job.sub++;
          job.cursor = 0;
          if (job.sub >= job.plTasks.length) {
            this.fire1 = job.fire1;
            this.fire2 = job.fire2;
            this.fireb = job.fireb;
            this.treeL = new Float32Array(N);
            for (let i = 0; i < N; i++) this.treeL[i] = (job.tr1[i] + job.tr2[i]) * 0.5;
            this.starL = job.starL;
            this.mantL = job.mantL;
            this.sideL = job.sideL;
            this.lampL = job.lampL;
            job.phase = 3;
            job.cursor = 0;
          } else {
            job.plOut = new Float32Array(N);
          }
        }
      }
      // Phase 3: Moonlight shadow map
      else if (job.phase === 3) {
        const endI = Math.min(N, job.cursor + 7000);
        const moonL = job.moonL;
        for (let i = job.cursor; i < endI; i++) {
          if (!INS[i]) continue;
          const i3 = i * 3;
          const e = Math.max(0, Nrm[i3] * MOON[0] + Nrm[i3 + 1] * MOON[1] + Nrm[i3 + 2] * MOON[2]);
          if (e > 0 && !shadowedOne(P[i3] + Nrm[i3] * 4e-3, P[i3 + 1] + Nrm[i3 + 1] * 4e-3, P[i3 + 2] + Nrm[i3 + 2] * 4e-3, MOON[0], MOON[1], MOON[2], 7.0, inside)) {
            moonL[i] = e;
          }
        }
        job.cursor = endI;
        if (job.cursor >= N) {
          this.moonL = moonL;
          job.phase = 4;
          job.cursor = 0;
        }
      }
      // Phase 4: AO (8 samples, chunked)
      else if (job.phase === 4) {
        const endI = Math.min(N, job.cursor + 2400);
        const ao = job.ao, Rao = job.Rao, aoN = 8;
        for (let i = job.cursor; i < endI; i++) {
          const i3 = i * 3;
          const nx = Nrm[i3], ny = Nrm[i3 + 1], nz = Nrm[i3 + 2];
          const ox = P[i3] + nx * 4e-3, oy = P[i3 + 1] + ny * 4e-3, oz = P[i3 + 2] + nz * 4e-3;
          let free = 0;
          for (let s = 0; s < aoN; s++) {
            let rx = randNormal(Rao), ry = randNormal(Rao), rz = randNormal(Rao);
            const rl = Math.hypot(rx, ry, rz) || 1;
            rx /= rl; ry /= rl; rz /= rl;
            const sgn = (rx * nx + ry * ny + rz * nz) >= 0 ? 1 : -1;
            let dx = rx * sgn * 0.75 + nx * 0.5, dy = ry * sgn * 0.75 + ny * 0.5, dz = rz * sgn * 0.75 + nz * 0.5;
            const dl = Math.hypot(dx, dy, dz) || 1;
            if (!shadowedOne(ox, oy, oz, dx / dl, dy / dl, dz / dl, 0.55, aoThings)) free++;
          }
          ao[i] = free / aoN;
        }
        job.cursor = endI;
        if (job.cursor >= N) {
          this.ao = ao;
          job.phase = 5;
          job.cursor = 0;
        }
      }
      // Phase 5: Sparse local bulb & candle glows
      else if (job.phase === 5) {
        const total = NB + CANDLE.length;
        const endK = Math.min(total, job.cursor + 8);
        for (let k = job.cursor; k < endK; k++) {
          const isBulb = k < NB;
          const S = isBulb ? BULB[k] : CANDLE[k - NB];
          const reach = isBulb ? 1.3 : 1.8;
          const idxs = [], vals = [];
          const [sx, sy, sz] = S, r2 = reach * reach;
          for (let i = 0; i < N; i++) {
            if (!INS[i]) continue;
            const i3 = i * 3;
            const lx = sx - P[i3], ly = sy - P[i3 + 1], lz = sz - P[i3 + 2];
            const d2 = lx * lx + ly * ly + lz * lz;
            if (d2 >= r2) continue;
            const nl = (Nrm[i3] * lx + Nrm[i3 + 1] * ly + Nrm[i3 + 2] * lz) / Math.sqrt(d2 + 1e-9);
            const e = clamp(nl * 0.75 + 0.25) / (0.012 + d2) * (1 - d2 / r2);
            if (e > 0.02) { idxs.push(i); vals.push(e); }
          }
          const entry = { idx: Int32Array.from(idxs), val: Float32Array.from(vals) };
          if (isBulb) job.bulbGlows[k] = entry;
          else job.candGlows[k - NB] = entry;
        }
        job.cursor = endK;
        if (job.cursor >= total) {
          this.bulbGlows = job.bulbGlows;
          this.candGlows = job.candGlows;
          job.phase = 6;
        }
      }
      // Phase 6: Finalize sheen, projections, buffers & warm dome glimpse cache
      else {
        this.sheen = new Float32Array(N);
        for (let i = 0; i < N; i++) {
          if (!FLOOR[i] || this.fire1[i] <= 1e-5) continue;
          const i3 = i * 3;
          const lx = FIRE1[0] - P[i3], ly = FIRE1[1] - P[i3 + 1], lz = FIRE1[2] - P[i3 + 2];
          const d2 = lx * lx + ly * ly + lz * lz;
          const d = Math.sqrt(d2) || 1;
          let hx = lx / d - D[i3], hy = ly / d - D[i3 + 1], hz_ = lz / d - D[i3 + 2];
          const hl = Math.hypot(hx, hy, hz_) || 1;
          hy /= hl;
          const b = Math.floor(P[i3 + 2] / 0.14);
          const gloss = (0.45 + 0.9 * hash01(b + 3)) * (Math.abs(P[i3 + 2] / 0.14 - b - 0.5) < 0.42 ? 1 : 0);
          const wave = 0.75 + 0.5 * vnoise(P[i3] * 7.0, P[i3 + 2] * 40.0);
          this.sheen[i] = Math.pow(Math.max(0, hy), 14) * gloss * wave / (0.6 + 0.10 * d2);
        }

        let minX = W, maxX = 0, minY = H, maxY = 0;
        for (const u of [-0.52, 0.52]) {
          for (const y of [-0.02, 0.50]) {
            for (const n of [-0.42, 0.50]) {
              const [px, py] = project1(lay(u, y, n));
              if (px < minX) minX = px; if (px > maxX) maxX = px;
              if (py < minY) minY = py; if (py > maxY) maxY = py;
            }
          }
        }
        const catWin = [];
        const y0 = Math.max(Math.floor(minY), 0), y1 = Math.min(Math.floor(maxY) + 2, H);
        const x0 = Math.max(Math.floor(minX), 0), x1 = Math.min(Math.floor(maxX) + 2, W);
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) catWin.push(y * W + x);
        this.CATWIN = Int32Array.from(catWin);

        this.bulbProj = BULB.map((b) => {
          const [px, py, d] = project1(b);
          const j = clamp(Math.round(py), 0, H - 1) * W + clamp(Math.round(px), 0, W - 1);
          const seen = d < T[j] + 0.07;
          const [fx, fy] = project1([b[0], -b[1], b[2]]);
          const fj = clamp(Math.round(fy), 0, H - 1) * W + clamp(Math.round(fx), 0, W - 1);
          const [gx, gy] = project1([b[0], b[1], 2 * RZ - b[2]]);
          const gj = clamp(Math.round(gy), 0, H - 1) * W + clamp(Math.round(gx), 0, W - 1);
          return { px, py, seen, fj, gx, gy, gInGlass: GLASS[gj] === 1 };
        });
        this.candProj = CANDLE.map((c) => project1(c));
        this.lampProj = project1(LAMP);
        this.starProj = project1(STAR);

        this.D = D; this.T = T; this.P = P; this.Nrm = Nrm;
        this.ALB = ALB; this.EM = EM; this.OUT = OUT; this.INS = INS;
        this.GLASS = GLASS; this.FLOOR = FLOOR; this.ENV_MASK = ENV_MASK;
        this.FIRE_IDX = Int32Array.from(FIRE_IDX);
        this.LOG_IDX = Int32Array.from(LOG_IDX);
        this.FROST_IDX = Int32Array.from(FROST_IDX);
        this.GLASS_IDX = Int32Array.from(GLASS_IDX);

        this._baked = true;
        this._bakeJob = null;
        // Pre-warm one cached cozy glimpse frame for instant zero-lag zoom transition
        this._glimpseRGBA = new Uint8ClampedArray(this.renderFrame(13.5, 13.5));
        return true;
      }

      if (budgetMs > 0 && performance.now() >= deadline) return false;
    }
    return true;
  }

  /** Complete any remaining bake steps synchronously if needed */
  ensureBaked() {
    if (this._baked) return;
    this.bakeStep(Infinity);
  }

  /** Cached warm cozy glimpse inside the glass dome (zero per-frame cost during zoom) */
  getGlimpseRGBA() {
    this.ensureBaked();
    return this._glimpseRGBA;
  }

  /** Accurate pixel-exact + padded touch hitbox for the flat 3D envelope */
  hit(x, y, pad = 0) {
    const ix = clamp(Math.round(x), 0, W - 1), iy = clamp(Math.round(y), 0, H - 1);
    if (this._baked && this.ENV_MASK[iy * W + ix]) return true;
    return Math.hypot(x - ENVELOPE_SCREEN.x, y - ENVELOPE_SCREEN.y) < 16 + pad;
  }

  /** Render one 270×300 frame at continuous visual time `t` (and optional looping `musicT`) into `this.rgba` */
  renderFrame(t, musicT = t) {
    this.ensureBaked();
    const st = story(t);
    const tt = st.t, s = st.s, fire = st.fire, side = st.side, out = st.out, glint = st.glint;
    const mt = ((musicT % LOOP) + LOOP) % LOOP;
    const N = W * H;
    const img = this.img;

    // 1. Bulb & candle levels (reveal once, then stay warmly lit & twinkling continuously)
    const lv = this._lv;
    let noteK = -1;
    for (let i = 0; i < NOTE_T.length; i++) if (NOTE_T[i] <= mt) noteK = i; else break;
    let litCount = 0, garSum = 0, treSum = 0;
    for (let i = 0; i < NB; i++) {
      const since = tt - T_ON[i];
      const on = clamp(since / 0.05) * (1 + 1.1 * Math.exp(-Math.max(since, 0) / 0.30));
      let tw = 0.66 + 0.13 * Math.sin(tt * (1.3 + 2.0 * hash01(i)) + i * 2.1);
      if (noteK >= 0 && tt > T_STAR) {
        tw += (i % 4 === NOTE_G[noteK] ? 0.95 : -0.18) * Math.exp(-(mt - NOTE_T[noteK]) / 0.30);
      }
      const v = on * tw;
      lv[i] = v;
      if (v > 0.05) litCount++;
      if (i < NG) garSum += v; else treSum += v;
    }
    const gar = garSum / NG, tre = treSum / (NB - NG);
    let candSum = 0;
    for (let c = 0; c < 3; c++) {
      const k = CAND_AT[c];
      const v = smooth(T_ON[k] + 0.1, T_ON[k] + 0.5, tt) *
        (0.88 + 0.12 * Math.sin(tt * 9 + c * 2.2));
      this._cand[c] = v;
      candSum += v;
    }

    const f1 = fire * (0.82 + 0.20 * Math.sin(tt * 11.3) + 0.10 * Math.sin(tt * 23.7 + 1));
    const f2 = fire * (0.82 + 0.20 * Math.sin(tt * 8.9 + 2) + 0.10 * Math.sin(tt * 19.1));
    const roomLight = clamp(0.9 * fire + 0.35 * tre + 0.1 * gar, 0, 1.2);

    // 2. Base room & outdoor lighting
    const { P, Nrm, ALB, EM, OUT, INS, ao, fire1, fire2, fireb, treeL, starL, mantL, sideL, moonL, lampL, sheen, ENV_MASK } = this;
    const head = roadPt(s);
    const hasGlint = glint > 0.001;
    const mantW = 0.06 * (gar + candSum * 0.3);
    const envPulse = 0.045 + 0.04 * (0.5 + 0.5 * Math.sin(tt * 2.6)) + (this.hover ? 0.12 : 0);

    for (let i = 0; i < N; i++) {
      const i3 = i * 3;
      if (OUT[i]) {
        const ny = Math.max(0, Nrm[i3 + 1]);
        const f = (0.55 + 0.45 * ny) * (0.5 + 0.5 * ao[i]);
        const lp = lampL[i] * 16.0;
        let r = (ALB[i3] * (NIGHT[0] * f + lp * 1.0) + EM[i3]) * out;
        let g = (ALB[i3 + 1] * (NIGHT[1] * f + lp * 0.70) + EM[i3 + 1]) * out;
        let b = (ALB[i3 + 2] * (NIGHT[2] * f + lp * 0.34) + EM[i3 + 2]) * out;
        if (P[i3 + 2] < RZ + 0.5) {
          r += ALB[i3] * WARMW[0] * 0.10 * roomLight;
          g += ALB[i3 + 1] * WARMW[1] * 0.10 * roomLight;
          b += ALB[i3 + 2] * WARMW[2] * 0.10 * roomLight;
        }
        img[i3] = r; img[i3 + 1] = g; img[i3 + 2] = b;
      } else if (INS[i]) {
        const aoi = ao[i];
        const mTerm = moonL[i] * 0.42 + aoi * 0.020;
        const backDot = Math.max(0, Nrm[i3] * BACK[0] + Nrm[i3 + 1] * BACK[1] + Nrm[i3 + 2] * BACK[2]);
        const fTerm = (fire1[i] * f1 + fire2[i] * f2) * 1.7 + (fireb[i] * 0.50 + 0.09 + backDot * 0.32) * aoi * fire;
        const sTerm = sideL[i] * 6.0 * side;
        const tTerm = treeL[i] * (0.5 + 0.5 * aoi) * 1.15 * tre + mantL[i] * mantW;
        const stTerm = starL[i] * 0.40 * st.star;

        let er = NIGHT[0] * mTerm * out + FIREC[0] * fTerm + SIDEC[0] * sTerm + WARMW[0] * tTerm + 1.0 * stTerm;
        let eg = NIGHT[1] * mTerm * out + FIREC[1] * fTerm + SIDEC[1] * sTerm + WARMW[1] * tTerm + 0.80 * stTerm;
        let eb = NIGHT[2] * mTerm * out + FIREC[2] * fTerm + SIDEC[2] * sTerm + WARMW[2] * tTerm + 0.42 * stTerm;

        if (hasGlint) {
          const lx = head[0] - P[i3], ly = head[1] - P[i3 + 1], lz = head[2] - P[i3 + 2];
          const d2 = lx * lx + ly * ly + lz * lz;
          if (d2 < 2.89) {
            const nl = (Nrm[i3] * lx + Nrm[i3 + 1] * ly + Nrm[i3 + 2] * lz) / Math.sqrt(d2 + 1e-9);
            const gval = clamp(nl * 0.75 + 0.25) / (0.012 + d2) * (1 - d2 / 2.89) * 0.055 * glint;
            er += gval * 1.0; eg += gval * 0.82; eb += gval * 0.55;
          }
        }

        const sh = sheen[i] * 4.0 * f1;
        let r = ALB[i3] * er + FIREC[0] * sh;
        let g = ALB[i3 + 1] * eg + FIREC[1] * sh;
        let b = ALB[i3 + 2] * eb + FIREC[2] * sh;

        // Subtle warm clickable shimmer on the flat 3D envelope
        if (ENV_MASK[i]) {
          r += ALB[i3] * envPulse * 1.0;
          g += ALB[i3 + 1] * envPulse * 0.84;
          b += ALB[i3 + 2] * envPulse * 0.52;
        }
        img[i3] = r; img[i3 + 1] = g; img[i3 + 2] = b;
      } else {
        img[i3] = 0; img[i3 + 1] = 0; img[i3 + 2] = 0;
      }
    }

    // 3. Sparse local bulb & candle glows
    for (let b = 0; b < NB; b++) {
      const lvb = lv[b] * 0.012;
      if (lvb <= 1e-5) continue;
      const bc = BCOL[b], br = bc[0] * lvb, bg = bc[1] * lvb, bb = bc[2] * lvb;
      const { idx, val } = this.bulbGlows[b];
      for (let j = 0; j < idx.length; j++) {
        const p = idx[j], p3 = p * 3, v = val[j];
        img[p3] += ALB[p3] * br * v;
        img[p3 + 1] += ALB[p3 + 1] * bg * v;
        img[p3 + 2] += ALB[p3 + 2] * bb * v;
      }
    }
    for (let c = 0; c < 3; c++) {
      const cv = this._cand[c] * 0.016;
      if (cv <= 1e-5) continue;
      const { idx, val } = this.candGlows[c];
      for (let j = 0; j < idx.length; j++) {
        const p = idx[j], p3 = p * 3, v = val[j];
        img[p3] += ALB[p3] * 1.0 * cv * v;
        img[p3 + 1] += ALB[p3 + 1] * 0.62 * cv * v;
        img[p3 + 2] += ALB[p3 + 2] * 0.25 * cv * v;
      }
    }

    // 4. Flames & embers
    this._flames(tt, fire);

    // 5. Dynamic breathing & ear-twitching cat
    this._drawCat(st.cat, [
      [FIRE1, [FIREC[0] * 1.7 * f1, FIREC[1] * 1.7 * f1, FIREC[2] * 1.7 * f1], 0.25, 0.5],
      [FIRE2, [FIREC[0] * 1.7 * f2, FIREC[1] * 1.7 * f2, FIREC[2] * 1.7 * f2], 0.25, 0.5],
      [SIDE, [SIDEC[0] * 6.5 * side, SIDEC[1] * 6.5 * side, SIDEC[2] * 6.5 * side], 0.30, 1.0],
      [[1.25, 0.45, FZ], [FIREC[0] * 0.50 * fire, FIREC[1] * 0.50 * fire, FIREC[2] * 0.50 * fire], 0.6, 1.2],
      [[TREE[0], 1.3, TREE[1]], [WARMW[0] * 1.15 * tre, WARMW[1] * 1.15 * tre, WARMW[2] * 1.15 * tre], 0.6, 0.8],
      [[1.0, MANT + 0.12, FZ], [WARMW[0] * mantW, WARMW[1] * mantW, WARMW[2] * mantW], 0.6, 0.6],
      [EYE, [FIREC[0] * 0.30 * fire, FIREC[1] * 0.30 * fire, FIREC[2] * 0.30 * fire], 0.9, 1.0],
      [head, [0.04 * glint, 0.04 * 0.82 * glint, 0.04 * 0.55 * glint], 0.6, 0.3],
    ], [
      FIREC[0] * 0.16 * fire + NIGHT[0] * 0.012 * out + WARMW[0] * 0.03 * tre,
      FIREC[1] * 0.16 * fire + NIGHT[1] * 0.012 * out + WARMW[1] * 0.03 * tre,
      FIREC[2] * 0.16 * fire + NIGHT[2] * 0.012 * out + WARMW[2] * 0.03 * tre,
    ]);

    // 6. Window glass reflection, street lamp halo, falling snow, frost corners
    const [lpx, lpy] = this.lampProj;
    for (let k = 0; k < this.GLASS_IDX.length; k++) {
      const p = this.GLASS_IDX[k], p3 = p * 3;
      const py = (p / W) | 0, px = p - py * W;
      const r2 = (px - lpx) * (px - lpx) + (py - lpy) * (py - lpy);
      const h = (Math.exp(-r2 / 14.0) * 0.55 + Math.exp(-r2 / 110.0) * 0.10) * out;
      img[p3] = img[p3] * 0.94 + WARMW[0] * 0.010 * roomLight + h * 1.0;
      img[p3 + 1] = img[p3 + 1] * 0.94 + WARMW[1] * 0.010 * roomLight + h * 0.70;
      img[p3 + 2] = img[p3 + 2] * 0.94 + WARMW[2] * 0.010 * roomLight + h * 0.34;
    }

    const flakes = this._snow(tt, roomLight, out);
    const frR = 0.62 * (NIGHT[0] * out + WARMW[0] * 0.22 * roomLight);
    const frG = 0.70 * (NIGHT[1] * out + WARMW[1] * 0.22 * roomLight);
    const frB = 0.90 * (NIGHT[2] * out + WARMW[2] * 0.22 * roomLight);
    for (let k = 0; k < this.FROST_IDX.length; k++) {
      const p3 = this.FROST_IDX[k] * 3;
      img[p3] = frR; img[p3 + 1] = frG; img[p3 + 2] = frB;
    }

    // 7. Fairy bulbs + varnish floor reflections + window glass reflections
    const fStreaks = [[-1, 0.5], [0, 1.0], [1, 0.8], [2, 0.5], [3, 0.25]];
    for (let b = 0; b < NB; b++) {
      const bp = this.bulbProj[b], bc = BCOL[b], lvb = lv[b];
      if (bp.seen) {
        splat1(img, W, H, bp.px, bp.py, bc[0] * lvb * 3.4 + 0.002, bc[1] * lvb * 3.4 + 0.002, bc[2] * lvb * 3.4 + 0.002, 1.0, 0.20);
        if (lvb > 0.01) {
          for (const [dy, w] of fStreaks) {
            const k = bp.fj + dy * W;
            if (k >= 0 && k < N && this.FLOOR[k]) {
              const k3 = k * 3;
              img[k3] += bc[0] * lvb * 0.05 * w;
              img[k3 + 1] += bc[1] * lvb * 0.05 * w;
              img[k3 + 2] += bc[2] * lvb * 0.05 * w;
            }
          }
        }
      }
      if (bp.gInGlass && lvb > 0.01) {
        splat1(img, W, H, bp.gx, bp.gy, bc[0] * lvb * 0.30, bc[1] * lvb * 0.30, bc[2] * lvb * 0.30, 1.0, 0.25);
      }
    }

    // 8. Candle flames, star, spark, cocoa steam
    for (let c = 0; c < 3; c++) {
      const cv = this._cand[c];
      if (cv <= 0.005) continue;
      const [px, py] = this.candProj[c];
      splat1(img, W, H, px, py, cv * 3.0, cv * 0.72 * 3.0, cv * 0.30 * 3.0, 1.0, 0.12);
      splat1(img, W, H, px, py - 1, cv * 1.6, cv * 0.72 * 1.6, cv * 0.30 * 1.6, 1.0, 0.0);
    }
    this._star(st.star, tt);
    if (glint > 0.001) this._spark(tt, s, glint);
    this._steam(tt, [
      NIGHT[0] * 0.25 * out + FIREC[0] * 0.9 * fire + WARMW[0] * 0.25 * tre,
      NIGHT[1] * 0.25 * out + FIREC[1] * 0.9 * fire + WARMW[1] * 0.25 * tre,
      NIGHT[2] * 0.25 * out + FIREC[2] * 0.9 * fire + WARMW[2] * 0.25 * tre,
    ]);

    // 9. Exact exposure & film tone-mapping
    const expo = 1.9 - 0.3 * Math.min(roomLight, 1.0);
    tonemapToRGBA(img, this.rgba, expo);
    this.info.fire = fire;
    this.info.bulbs = litCount;
    this.info.snow = flakes;
    return this.rgba;
  }

  _flames(t, fire) {
    const { img, P, Nrm, FIRE_IDX, LOG_IDX } = this;
    const stops = [[0.03, 0.01, 0.0], [0.75, 0.09, 0.0], [1.0, 0.40, 0.04], [1.0, 0.74, 0.22], [1.0, 0.95, 0.70]];
    const fSqrt = Math.sqrt(Math.min(fire, 1.0));
    const f8 = Math.min(fire * 8, 1.0);
    for (let k = 0; k < FIRE_IDX.length; k++) {
      const i = FIRE_IDX[k], i3 = i * 3;
      const u = (P[i3 + 2] - FZ) / 0.60, v = P[i3 + 1] / FTOP;
      const n = 0.6 * vnoise(u * 3.0 + 5, v * 3.2 - t * 2.8) + 0.4 * vnoise(u * 7.0 + 9, v * 6.5 - t * 4.6);
      const tong = 0.5 + 0.5 * Math.sin(u * 8.5 + 4 * vnoise(u * 2.0, t * 1.4) + t * 5.0);
      const top = 0.12 + fire * (0.46 + 0.30 * tong) * (1 - 0.7 * u * u);
      const heat = clamp(2.0 * (top - v) + 1.1 * (n - 0.5)) * fSqrt;
      const kk = heat * 4;
      const j = Math.min(3, Math.floor(kk));
      const f = kk - j;
      const s0 = stops[j], s1 = stops[j + 1];
      const amp = (0.4 + 2.6 * heat) * f8;
      img[i3] = (s0[0] + (s1[0] - s0[0]) * f) * amp + 0.10 * fire;
      img[i3 + 1] = (s0[1] + (s1[1] - s0[1]) * f) * amp + 0.03 * fire;
      img[i3 + 2] = (s0[2] + (s1[2] - s0[2]) * f) * amp + 0.01 * fire;
    }
    const fm = Math.min(fire, 1.2);
    for (let k = 0; k < LOG_IDX.length; k++) {
      const i = LOG_IDX[k], i3 = i * 3;
      if (Nrm[i3 + 1] >= 0.6) continue;
      const em = clamp(vnoise(P[i3 + 2] * 14, P[i3 + 1] * 14 + t * 0.6) - 0.42) * fm;
      if (em > 0) { img[i3] += em * 2.6; img[i3 + 1] += em * 0.55; img[i3 + 2] += em * 0.06; }
    }
    const f1 = Math.min(fire, 1.0);
    if (f1 > 0.01) {
      for (const [r0, r1, r2] of this.sparkR) {
        const age = (t * 0.9 + r0) % 1.0;
        const p = [0.30, 0.30 + 0.65 * age, FZ + 0.30 * r1 + 0.05 * Math.sin(age * 9 + r2)];
        const [px, py] = project1(p);
        const w = (1 - age) * f1;
        splat1(img, W, H, px, py, 2.0 * w, 0.9 * w, 0.2 * w, 1.0, 0.0);
      }
    }
  }

  _drawCat(q, lamps, glowCol) {
    const { prims, head } = buildCat(q);
    const { CATWIN, D, T, P, img } = this;
    const [ex, ey, ez] = EYE;
    const nTmp = new Float32Array(3);
    for (let wi = 0; wi < CATWIN.length; wi++) {
      const pIdx = CATWIN[wi], i3 = pIdx * 3;
      const dx = D[i3], dy = D[i3 + 1], dz = D[i3 + 2];
      let bestT = INF, bestK = -1;
      for (let k = 0; k < prims.length; k++) {
        const t = hitOne(prims[k], ex, ey, ez, dx, dy, dz);
        if (t < bestT) { bestT = t; bestK = k; }
      }
      if (bestT >= T[pIdx]) {
        // Soft ground shadow on the rug
        if (P[i3 + 1] < 0.03) {
          let dark = 0;
          const gx = P[i3], gz = P[i3 + 2];
          for (let k = 0; k < prims.length; k++) {
            const pr = prims[k];
            if (pr.kind === 2 && pr.c[1] - pr.r[1] < 0.10) {
              const d = Math.exp(-((gx - pr.c[0]) ** 2 + (gz - pr.c[2]) ** 2) / ((1.2 * pr.r[0]) ** 2));
              if (d > dark) dark = d;
            }
          }
          const mult = 1 - 0.55 * clamp(dark * 1.4);
          img[i3] *= mult; img[i3 + 1] *= mult; img[i3 + 2] *= mult;
        }
        continue;
      }
      const pr = prims[bestK];
      const hx = ex + dx * bestT, hy = ey + dy * bestT, hz_ = ez + dz * bestT;
      normalOne(pr, hx, hy, hz_, nTmp, 0);
      const nx = nTmp[0], ny = nTmp[1], nz = nTmp[2];
      const tag = pr.tag;

      // Fur pattern
      let ar = FUR[0], ag = FUR[1], ab = FUR[2];
      const u = ((hx - CAT[0]) * CATU[0] + (hz_ - CAT[2]) * CATU[2]) / CK;
      const vx = (hx - head[0]) / CK, vy = (hy - head[1]) / CK, vz = (hz_ - head[2]) / CK;
      const a = vx * CR[0] + vy * CR[1] + vz * CR[2];
      const b = vy;
      const front = vx * (ex - head[0]) + vy * (ey - head[1]) + vz * (ez - head[2]) > 0;
      if (tag === 'catback') {
        if (Math.sin(u * 2 * Math.PI / 0.115 + 7 * hy) > 0.35) { ar = 0.17; ag = 0.14; ab = 0.12; }
        else { ar = 0.50; ag = 0.44; ab = 0.38; }
      } else if (tag === 'cattail') {
        if (Math.sin((hx - hz_ + hy) * 48) > 0.1) { ar = 0.17; ag = 0.14; ab = 0.12; }
        else { ar = 0.50; ag = 0.44; ab = 0.38; }
      } else if (tag === 'catear') {
        ar = 0.36; ag = 0.31; ab = 0.27;
        if (front && Math.abs(Math.abs(a) - 0.092) < 0.024 && b < 0.175) { ar = 0.90; ag = 0.56; ab = 0.52; }
      } else if (tag === 'cathead') {
        ar = 0.50; ag = 0.44; ab = 0.38;
        if (frac(Math.abs(a) / 0.050 + 0.22) < 0.38 && b > 0.058) { ar = 0.17; ag = 0.14; ab = 0.12; }
        if (Math.abs(a) > 0.105 && frac(b / 0.045) < 0.4 && b < 0.03) { ar = 0.17; ag = 0.14; ab = 0.12; }
        if (Math.abs(a) < 0.020 + 0.5 * Math.max(-b, 0) && b < 0.075) { ar = FUR[0]; ag = FUR[1]; ab = FUR[2]; }
      } else if (tag === 'catmuzzle') {
        if (Math.abs(a) < 0.019 && b > -0.034) { ar = 0.95; ag = 0.45; ab = 0.45; }
      }
      ar *= 0.95; ag *= 0.95; ab *= 0.95;

      // Lighting
      let er = (0.5 + 0.5 * ny) * glowCol[0], eg = (0.5 + 0.5 * ny) * glowCol[1], eb = (0.5 + 0.5 * ny) * glowCol[2];
      for (const [S, col, wrap, soft] of lamps) {
        const lx = S[0] - hx, ly = S[1] - hy, lz = S[2] - hz_;
        const d2 = lx * lx + ly * ly + lz * lz, d = Math.sqrt(d2) || 1e-6;
        const nl = (nx * lx + ny * ly + nz * lz) / d;
        const e = clamp((nl + wrap) / (1 + wrap)) / (soft + d2);
        if (e > 1e-4) {
          if (wrap < 0.5 && shadowedOne(hx + nx * 4e-3, hy + ny * 4e-3, hz_ + nz * 4e-3, lx / d, ly / d, lz / d, d - 0.05, prims)) continue;
          er += e * col[0]; eg += e * col[1]; eb += e * col[2];
        }
      }
      let cr = ar * er, cg = ag * eg, cb = ab * eb;
      // Closed sleeping eyes
      if (tag === 'cathead' && front) {
        for (const sx of [-0.060, 0.060]) {
          const ea = a - sx, eb_ = b - 0.022;
          if (Math.abs(ea) < 0.036 && Math.abs(eb_ + 0.004 - 6 * ea * ea) < 0.0075) { cr *= 0.20; cg *= 0.20; cb *= 0.20; }
        }
      }
      img[i3] = cr; img[i3 + 1] = cg; img[i3 + 2] = cb;
    }
  }

  _snow(t, warm, out) {
    const { img, GLASS, T, snowN, snowBase, snowPh, snowTurns, snowSway } = this;
    let count = 0;
    for (let i = 0; i < snowN; i++) {
      const i3 = i * 3;
      const px0 = snowBase[i3] + 0.25 * Math.sin(2 * Math.PI * snowSway[i] * t / LOOP + snowPh[i]);
      let py0 = (snowBase[i3 + 1] - 8.0 * snowTurns[i] * t / LOOP) % 8.0;
      if (py0 < 0) py0 += 8.0;
      py0 -= 0.3;
      const pz0 = snowBase[i3 + 2];
      const [px, py, d] = project1([px0, py0, pz0]);
      if (px < 0 || px >= W - 1 || py < 0 || py >= H - 1) continue;
      const idx = (py | 0) * W + (px | 0);
      if (!GLASS[idx] || d >= T[idx]) continue;
      count++;
      const dl2 = (px0 - LAMP[0]) ** 2 + (py0 - LAMP[1]) ** 2 + (pz0 - LAMP[2]) ** 2;
      const l = 1.6 / (0.6 + dl2);
      const rm = warm * 0.5 / (1 + ((pz0 - RZ) / 2.0) ** 2);
      const cr = (0.20 * 0.55 + l * 1.0) * out + rm * 1.0;
      const cg = (0.25 * 0.55 + l * 0.72) * out + rm * 0.62;
      const cb = (0.40 * 0.55 + l * 0.36) * out + rm * 0.30;
      splat1(img, W, H, px, py, cr, cg, cb, 1.0, d < 12 ? 0.35 : 0.0);
    }
    return count;
  }

  _star(glow, t) {
    const [px, py] = this.starProj;
    const img = this.img;
    const ro = 8.6, ri = 3.5, sin36 = Math.sin(Math.PI / 5);
    const y0 = Math.max(0, Math.floor(py) - 12), y1 = Math.min(H - 1, Math.floor(py) + 12);
    const x0 = Math.max(0, Math.floor(px) - 12), x1 = Math.min(W - 1, Math.floor(px) + 12);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - px, dy = y + 0.5 - py;
        const r2 = dx * dx + dy * dy, r = Math.sqrt(r2);
        let a = (Math.atan2(dx, -dy) + Math.PI / 5) % (2 * Math.PI / 5);
        if (a < 0) a += 2 * Math.PI / 5;
        a = Math.abs(a - Math.PI / 5);
        const edge = ro * ri * sin36 / (ro * Math.sin(a) + ri * Math.sin(Math.PI / 5 - a));
        const k = clamp(edge - r + 0.5);
        const core = clamp(1.25 - r / ro, 0.25, 1);
        const halo = Math.exp(-r2 / 45.0) * 0.35 * glow;
        const i3 = (y * W + x) * 3;
        const mean = (img[i3] + img[i3 + 1] + img[i3 + 2]) / 3;
        const mult = 0.10 * mean + 0.003 + 1.05 * glow * core;
        img[i3] = img[i3] * (1 - k) + k * 1.0 * mult + halo * 1.0;
        img[i3 + 1] = img[i3 + 1] * (1 - k) + k * 0.70 * mult + halo * 0.70;
        img[i3 + 2] = img[i3 + 2] * (1 - k) + k * 0.16 * mult + halo * 0.16;
      }
    }
    const age = t - T_STAR;
    if (age >= 0 && age < 0.8) {
      const fade = 2.2 * Math.pow(1 - age / 0.8, 1.5);
      for (let i = 0; i < 18; i++) {
        const ang = i * 2 * Math.PI / 18 + 0.2;
        const r = 9 + 34 * (1 - (1 - age / 0.8) ** 2) * (0.7 + 0.3 * hash01(i));
        splat1(img, W, H, px + r * Math.cos(ang), py + r * Math.sin(ang) + 9 * age * age, fade, 0.70 * fade, 0.16 * fade, 1.0, 0.2);
      }
    }
  }

  _spark(t, s, glint) {
    const { img, T } = this;
    const head = roadPt(s);
    const [x0, y0] = project1(head);
    for (let k = 1; k < 44; k++) {
      const back = k / 43;
      const q = s - 10 * back;
      if (q <= 0) continue;
      let warm = Math.exp(-(t - interpRanToClock(q)) / 0.32) * Math.pow(1 - back, 0.8);
      const [tx, ty, td] = project1(roadPt(q));
      const j = clamp(Math.round(ty), 0, H - 1) * W + clamp(Math.round(tx), 0, W - 1);
      if (td >= T[j] + 0.12) warm *= 0.25;
      const w = warm * 2.4 * glint;
      splat1(img, W, H, tx, ty, w, 0.60 * w, 0.18 * w, 1.0, 0.22);
    }
    const floorB = Math.floor(t / 0.05);
    for (let k = 0; k < 16; k++) {
      const born = (floorB - k) * 0.05;
      if (born <= T_GLINT) continue;
      const age = t - born;
      if (age >= 0.8) continue;
      const p = roadPt(runVerse(born));
      const h1 = hash01(born * 91.7), h2 = hash01(born * 37.3 + 5), h3 = hash01(born * 53.9 + 9);
      const [ex, ey] = project1([
        p[0] + (h1 - 0.5) * 0.5 * age,
        p[1] + (0.35 * h2 - 0.05) * age - 1.1 * age * age,
        p[2] + (h3 - 0.5) * 0.5 * age,
      ]);
      const w = Math.pow(1 - age / 0.8, 2) * (0.5 + h2) * glint;
      splat1(img, W, H, ex, ey, 1.5 * w, 0.95 * w, 0.40 * w, 1.0, 0.0);
    }
    const beat = 0.85 + 0.15 * Math.sin(t * 43);
    const py0 = Math.max(0, Math.floor(y0) - 9), py1 = Math.min(H - 1, Math.floor(y0) + 9);
    const px0 = Math.max(0, Math.floor(x0) - 9), px1 = Math.min(W - 1, Math.floor(x0) + 9);
    for (let y = py0; y <= py1; y++) {
      for (let x = px0; x <= px1; x++) {
        const dx = x + 0.5 - x0, dy = y + 0.5 - y0;
        const r2 = dx * dx + dy * dy;
        const m = Math.min(Math.abs(dx), Math.abs(dy));
        const rays = Math.exp(-(m * m) / 0.35) * Math.exp(-r2 / 26.0);
        const v = (Math.exp(-r2 / 1.6) * 7.0 + rays * 2.2 + Math.exp(-r2 / 9.0) * 0.75 + Math.exp(-r2 / 42.0) * 0.14) * beat * glint;
        const i3 = (y * W + x) * 3;
        img[i3] += v; img[i3 + 1] += v * 0.86; img[i3 + 2] += v * 0.60;
      }
    }
  }

  _steam(t, light) {
    const img = this.img;
    for (const [r0, r1, r2] of this.steamR) {
      const age = (14 * t / LOOP + r0) % 1.0;
      const p = [
        MUG[0] + 0.07 * age * Math.sin(age * 5 + r1 + t * 0.4),
        MUG[1] + 0.14 + 0.42 * Math.pow(age, 0.8),
        MUG[2] + 0.07 * age * Math.cos(age * 4 + r2),
      ];
      const [px, py] = project1(p);
      const w = 0.20 * Math.pow(1 - age, 1.2) * Math.sin(Math.min(age * 8, 1.57));
      splat1(img, W, H, px, py, light[0] * w, light[1] * w, light[2] * w, 1.0, 0.55);
    }
  }
}
