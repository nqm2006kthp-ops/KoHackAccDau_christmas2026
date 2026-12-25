// Scene 1 — Exact 3D raycast port of 032-night-train/film/nighttrain.py,
// with ONLY the wrapped present on the table replaced by a miniature 3D snow globe
// adapted from 036-snow-globe showing a glowing miniature preview of Scene 3.
import { W, H } from '../config.js';
import { TRAIN_MUSIC } from '../audio.js';
import {
  INF, UP, clamp, mix, smooth, frac, hash01, vnoise, rng, randNormal,
  v3dot, v3cross, v3norm,
  makeBox, makeCyl, makeEll, makeCone, makeHull, makeOBox,
  hitOne, normalOne, shadowedOne, splat1, dab1, streak1, tonemapToRGBA,
} from '../util.js';

const EYE = [0.0, 1.20, -1.00];
const YAW = 10.0, PITCH = -7.0, FOV = 66.0;
const WX0 = -0.30, WX1 = 0.72, WY0 = 0.80, WY1 = 1.55, WRAD = 0.11;
const GZ = 0.05;
const CAN = [0.33, 0.80, -0.15];
const RAILH = 1.25;
const SHUT = 1 / 60, SHUT_SNOW = 1 / 26;
const LOOP = TRAIN_MUSIC.LOOP;

// Snow globe placement (replaces the wrapped present at x=0.50..0.66, z=-0.23..-0.10, y=0.80)
const GLOBE_X = 0.58, GLOBE_Y0 = 0.80, GLOBE_Z = -0.165;
const GS = 0.84;
const GLOBE_CENTER = [GLOBE_X, GLOBE_Y0 + 0.125 * GS, GLOBE_Z];
const GLOBE_R = 0.085 * GS;
const WALNUT = [0.33, 0.15, 0.07], BRASS = [0.86, 0.62, 0.24];
const HILITE = v3norm([-0.74, 0.60, 0.22]);

const AMBER = [1.0, 0.70, 0.40];
const NIGHT = [0.10, 0.16, 0.34];
const MOONC = [0.30, 0.38, 0.62];
const WARM = [1.0, 0.72, 0.38];
const SEAT = [0.08, 0.19, 0.42], COVER = [0.90, 0.89, 0.84], CREAM = [0.80, 0.73, 0.58], ALU = [0.60, 0.60, 0.63];
const SNOW = [0.80, 0.86, 0.97], FIR = [0.035, 0.11, 0.07], RED = [1.0, 0.06, 0.03];
const STRING = [
  [1.0, 0.78, 0.42], [1.0, 0.16, 0.10], [1.0, 0.62, 0.12], [0.16, 1.0, 0.30],
  [1.0, 0.80, 0.46], [0.22, 0.42, 1.0], [1.0, 0.62, 0.12], [1.0, 0.25, 0.62],
];
const GOLDS = [
  [1.0, 0.74, 0.36], [1.0, 0.66, 0.28], [1.0, 0.80, 0.46], [1.0, 0.58, 0.22], [1.0, 0.76, 0.40],
];
const HCOL = [
  [1.0, 0.66, 0.26], [1.0, 0.72, 0.34], [1.0, 0.60, 0.22],
  [0.95, 0.80, 0.55], [1.0, 0.66, 0.26], [0.55, 0.70, 1.0],
];
const MOON = [Math.sin(-0.20) * Math.cos(0.235), Math.sin(0.235), Math.cos(-0.20) * Math.cos(0.235)];
const MOONR = 0.021;

// Camera basis
const { CF, CR, CU, FOC } = (() => {
  const y = YAW * Math.PI / 180, p = PITCH * Math.PI / 180;
  const f = [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)];
  const r = v3norm(v3cross([0, 1, 0], f));
  const u = v3cross(f, r);
  return { CF: f, CR: r, CU: u, FOC: (W / 2) / Math.tan((FOV * Math.PI / 180) / 2) };
})();

function project1(p) {
  const vx = p[0] - EYE[0], vy = p[1] - EYE[1], vz = p[2] - EYE[2];
  const zc = vx * CF[0] + vy * CF[1] + vz * CF[2];
  const z = zc > 1e-3 ? zc : 1e-3;
  return [
    W / 2 + FOC * (vx * CR[0] + vy * CR[1] + vz * CR[2]) / z,
    H / 2 - FOC * (vx * CU[0] + vy * CU[1] + vz * CU[2]) / z,
    Math.hypot(vx, vy, vz),
    zc > 0.05,
  ];
}

export const GLOBE_SCREEN = (() => {
  const [x, y, d] = project1(GLOBE_CENTER);
  const r = FOC * GLOBE_R / d;
  return { x, y, r };
})();

function sdrr(x, y, grow = 0) {
  const qx = Math.abs(x - (WX0 + WX1) / 2) - (WX1 - WX0) / 2 + WRAD;
  const qy = Math.abs(y - (WY0 + WY1) / 2) - (WY1 - WY0) / 2 + WRAD;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - WRAD - grow;
}

// ── The Track Line (straight -> bend onto embankment -> town) ──
const SB0 = 212.0, SB1 = 345.0, RB = 250.0;
const { _S, _TH, _PX, _PZ, _T, _ST } = (() => {
  const sStep = 0.25, sMin = -80, sMax = 800;
  const ns = Math.floor((sMax - sMin) / sStep);
  const S = new Float64Array(ns), TH = new Float64Array(ns), PX = new Float64Array(ns), PZ = new Float64Array(ns);
  let th = 0, px = 0, pz = 0;
  for (let i = 0; i < ns; i++) {
    const s = sMin + i * sStep;
    S[i] = s;
    if (s > SB0 && s < SB1) th += sStep / RB;
    TH[i] = th;
    px += Math.cos(th) * sStep;
    pz += Math.sin(th) * sStep;
    PX[i] = px; PZ[i] = pz;
  }
  const i0 = Math.round((0 - sMin) / sStep);
  const px0 = PX[i0], pz0 = PZ[i0];
  for (let i = 0; i < ns; i++) { PX[i] -= px0; PZ[i] -= pz0; }

  const tStep = 0.01, tMin = -2.0, tMax = 40.0;
  const nt = Math.floor((tMax - tMin) / tStep);
  const T = new Float64Array(nt), ST = new Float64Array(nt);
  let acc = 0;
  for (let i = 0; i < nt; i++) {
    const t = tMin + i * tStep;
    T[i] = t;
    acc += TRAIN_MUSIC.speed(t) * tStep;
    ST[i] = acc;
  }
  const ti0 = Math.round((0 - tMin) / tStep);
  const st0 = ST[ti0];
  for (let i = 0; i < nt; i++) ST[i] -= st0;
  return { _S: S, _TH: TH, _PX: PX, _PZ: PZ, _T: T, _ST: ST };
})();

function dist(t) {
  const u = (t + 2.0) * 100;
  const i = clamp(Math.floor(u), 0, _ST.length - 2);
  return _ST[i] + (_ST[i + 1] - _ST[i]) * (u - i);
}

function emb(s) {
  return 0.3 + 7.2 * smooth(214, 300, s);
}

function trackFrame(s) {
  const u = (s + 80.0) * 4;
  const i = clamp(Math.floor(u), 0, _S.length - 2);
  const f = u - i;
  const th = _TH[i] + (_TH[i + 1] - _TH[i]) * f;
  const px = _PX[i] + (_PX[i + 1] - _PX[i]) * f;
  const pz = _PZ[i] + (_PZ[i + 1] - _PZ[i]) * f;
  const c = Math.cos(th), sn = Math.sin(th);
  return { p: [px, 0, pz], f: [c, 0, sn], n: [-sn, 0, c] };
}

function at(s, l, y = 0) {
  const { p, n } = trackFrame(s);
  return [p[0] + n[0] * l, y, p[2] + n[2] * l];
}

// Fairy lights around the cabin window frame
const { BULB, BCOL, WIRE, NB, T_ON, T_OFF } = (() => {
  const g = 0.062;
  const x0 = WX0 - g, x1 = WX1 + g, y0 = WY0 + 0.03, y1 = WY1 + g, r = WRAD + g;
  const pts = [];
  for (let y = y0; y < y1 - r; y += 0.012) pts.push([x0, y]);
  for (let i = 0; i < 24; i++) { const a = (i / 23) * Math.PI / 2; pts.push([x0 + r - r * Math.cos(a), y1 - r + r * Math.sin(a)]); }
  for (let x = x0 + r; x < x1 - r; x += 0.012) pts.push([x, y1]);
  for (let i = 0; i < 24; i++) { const a = (i / 23) * Math.PI / 2; pts.push([x1 - r + r * Math.sin(a), y1 - r + r * Math.cos(a)]); }
  for (let y = y1 - r; y > y0; y -= 0.012) pts.push([x1, y]);
  const run = [0];
  for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = run[run.length - 1];
  const n = TRAIN_MUSIC.NLIGHTS;
  const bulbs = [], bcol = [];
  let ri = 0;
  for (let i = 0; i < n; i++) {
    const target = (i + 0.5) * total / n;
    while (ri < run.length - 2 && run[ri + 1] < target) ri++;
    const f = (target - run[ri]) / (run[ri + 1] - run[ri] || 1);
    bulbs.push([pts[ri][0] + (pts[ri + 1][0] - pts[ri][0]) * f, pts[ri][1] + (pts[ri + 1][1] - pts[ri][1]) * f, -0.022]);
    bcol.push(GOLDS[i % GOLDS.length]);
  }
  const wire = [];
  for (let i = 0; i < pts.length; i += 3) {
    wire.push([pts[i][0], pts[i][1] + 0.006 * Math.sin(run[i] / 0.098 * 2 * Math.PI), -0.012]);
  }
  const ton = Float64Array.from(TRAIN_MUSIC.FAIRY);
  const toff = new Float64Array(n);
  for (let i = 0; i < n; i++) toff[i] = TRAIN_MUSIC.T_DARK + 0.55 + (n - 1 - i) * 0.02;
  return { BULB: bulbs, BCOL: bcol, WIRE: wire, NB: n, T_ON: ton, T_OFF: toff };
})();

const LAMPS = [];
for (const x of [-0.9, 0.7, 2.3]) for (const z of [-0.75, -2.15]) LAMPS.push([x, 2.05, z]);

const PL = 8.5, FL = 5.2;
const POLE_T = [];
for (let b = 0; b < 16; b++) if (b !== 10) POLE_T.push(TRAIN_MUSIC.when(3 * b));
const POST_T = [];
for (let b = 0; b < 48; b++) POST_T.push(TRAIN_MUSIC.when(b));
for (let b = 48; b < 72; b += 3) POST_T.push(TRAIN_MUSIC.when(b));
const POLE_S = POLE_T.map((t) => dist(t) + 0.21 * (PL + 1));
const POST_S = POST_T.map((t) => dist(t) + 0.21 * (FL + 1));
const XZ = 8.6;
const SC = dist(TRAIN_MUSIC.T_BELL) + 0.21 * (XZ + 1) - 3.3;
const TOWN = at(312.0, 50.0);
const BIG = [[1.6, 4.6, 6.4], [4.3, 3.9, 8.9], [7.0, 3.1, 11.2], [9.5, 2.3, 13.3], [11.8, 1.45, 15.2]];
const TZ = 1.25;
const S_OUT = dist(0.20) + 1.5, S_IN = dist(TRAIN_MUSIC.T_DARK) + 1.6;
const TLAMP = [73, 74, 75, 76, 77].map((b) => TRAIN_MUSIC.when(b));
const NOTES = TRAIN_MUSIC.MELODY.map((n) => n[0]);

function since(ton, t) {
  const d = t - ton;
  return d >= 0 ? 1 + 1.8 * Math.exp(-d / 0.22) : 0;
}

function pulse(t) {
  let last = -1;
  for (let i = 0; i < NOTES.length; i++) if (NOTES[i] <= t) last = NOTES[i]; else break;
  return last >= 0 ? Math.exp(-(t - last) / 0.30) : 0;
}

function blink(g, t) {
  if (g === 1 || g === 2 || g === 3) {
    const b = TRAIN_MUSIC.beatAt(t);
    return (g === 3 || (Math.floor(b) % 2) === g - 1) ? Math.exp(-2.4 * (b - Math.floor(b))) : 0;
  }
  return 1.0;
}

function shutter(t) {
  return SHUT * (1 - 0.6 * Math.exp(-(((t - TRAIN_MUSIC.T_BELL) / 0.45) ** 2)));
}

function bigR(y) {
  let m = 0;
  for (const [yb, rb, ya] of BIG) if (y >= yb && y <= ya) { const r = rb * (ya - y) / (ya - yb); if (r > m) m = r; }
  return m;
}

// ── Build Cabin Primitives (replacing ONLY the present with the 3D Snow Globe) ──
function buildCabin() {
  const P = [];
  const box = (lo, hi, col, tag = '', grp = 'in') => P.push(makeBox(lo, hi, col, tag, grp));
  const cyl = (ax, c, r, hl, col, tag = '', grp = 'in') => P.push(makeCyl(ax, c, r, hl, col, tag, grp));
  const ell = (c, r, col, tag = '', grp = 'in') => P.push(makeEll(c, r, col, tag, grp));

  box([-4, -0.1, -2.9], [5, 0, 0.08], [0.16, 0.13, 0.11], 'floor');
  box([-4, 2.2, -2.9], [5, 2.3, 0.08], [0.72, 0.68, 0.58], 'ceil');
  box([-4, 0, 0], [5, 2.2, 0.08], CREAM, 'wall');
  box([-4, 0, -2.98], [5, 2.2, -2.9], CREAM, 'farwall');
  box([-4, 0.765, -0.065], [5, 0.80, 0], ALU, 'sill');
  box([-4, 0, -0.10], [5, 0.30, 0], [0.22, 0.20, 0.19], 'heater');

  for (const [z0, z1] of [[-0.98, -0.06], [-2.84, -1.92]]) {
    for (const [xb, d] of [[-0.36, 1], [1.34, -1]]) {
      box([xb, 0.42, z0], [xb + 0.14, 1.10, z1], SEAT, 'seat');
      cyl(2, [xb + 0.07, 1.10, (z0 + z1) / 2], 0.07, (z1 - z0) / 2, SEAT, 'seat');
      const [x0, x1] = d > 0 ? [xb + 0.14, xb + 0.60] : [xb - 0.46, xb];
      box([x0, 0.22, z0], [x1, 0.42, z1], SEAT, 'seat');
      ell([(x0 + x1) / 2, 0.42, (z0 + z1) / 2], [0.23, 0.05, (z1 - z0) / 2], SEAT, 'seat');
      box([x0 + 0.03, 0, z0 + 0.04], [x1 - 0.03, 0.22, z1 - 0.04], [0.10, 0.09, 0.09], '');
    }
  }

  // Table under the window
  box([0.17, 0.772, -0.30], [0.75, 0.80, 0], [0.46, 0.29, 0.15], 'table');
  box([0.165, 0.765, -0.305], [0.755, 0.79, 0], [0.35, 0.34, 0.34], 'trim');
  box([0.44, 0.60, -0.20], [0.48, 0.77, 0], [0.25, 0.24, 0.24], '');

  // Hot coffee can
  const [cx, cy, cz] = CAN;
  cyl(1, [cx, cy + 0.052, cz], 0.027, 0.052, [0.80, 0.56, 0.18], 'can');
  cyl(1, [cx, cy + 0.105, cz], 0.023, 0.0015, [0.70, 0.70, 0.72], 'cantop', 'deco');

  // MINIATURE 3D SNOW GLOBE (adapted from 036-snow-globe, replacing the wrapped present)
  const gx = GLOBE_X, gy = GLOBE_Y0, gz = GLOBE_Z;
  ell([gx, gy + 0.006 * GS, gz], [0.0775 * GS, 0.0075 * GS, 0.0775 * GS], WALNUT, 'gwood');
  cyl(1, [gx, gy + 0.012 * GS, gz], 0.0685 * GS, 0.004 * GS, WALNUT, 'gwood');
  cyl(1, [gx, gy + 0.030 * GS, gz], 0.0700 * GS, 0.015 * GS, WALNUT, 'gdrum');
  ell([gx, gy + 0.047 * GS, gz], [0.0750 * GS, 0.0050 * GS, 0.0750 * GS], WALNUT, 'gwood');
  cyl(1, [gx, gy + 0.054 * GS, gz], 0.0655 * GS, 0.004 * GS, WALNUT, 'gwood');
  ell([gx, gy + 0.059 * GS, gz], [0.0640 * GS, 0.0032 * GS, 0.0640 * GS], BRASS, 'gbrass');
  cyl(1, [gx, gy + 0.061 * GS, gz], 0.0605 * GS, 0.0025 * GS, BRASS, 'gbrass');
  box([gx - 0.016 * GS, gy + 0.0235 * GS, gz - 0.0712 * GS], [gx + 0.016 * GS, gy + 0.0365 * GS, gz - 0.068 * GS], BRASS, 'gbrass', 'deco');
  // Small brass winding key on the right side of the walnut base
  cyl(0, [gx + 0.076 * GS, gy + 0.029 * GS, gz - 0.012 * GS], 0.0028 * GS, 0.009 * GS, BRASS, 'gbrass', 'deco');
  ell([gx + 0.092 * GS, gy + 0.029 * GS, gz - 0.012 * GS], [0.011 * GS, 0.012 * GS, 0.003 * GS], BRASS, 'gbrass', 'deco');
  // Glass dome sphere
  ell(GLOBE_CENTER, [GLOBE_R, GLOBE_R, GLOBE_R], [0.85, 0.90, 0.98], 'globeglass', 'globe');

  // Curtains tied back each side
  const CUR = [0.80, 0.62, 0.36];
  for (const [x0, d] of [[WX1 + 0.108, 1], [WX0 - 0.108, -1]]) {
    for (let k = 0; k < 4; k++) {
      cyl(1, [x0 + d * 0.047 * k, 1.36, -0.055 - 0.012 * (k % 2)], 0.034, 0.31, CUR, 'curtain');
      cyl(1, [x0 + d * (0.058 * k - 0.012), 0.925, -0.058 - 0.012 * (k % 2)], 0.038, 0.105, CUR, 'curtain');
    }
    box([d > 0 ? x0 - 0.045 : x0 - 0.185, 1.025, -0.105], [d > 0 ? x0 + 0.185 : x0 + 0.045, 1.06, -0.02], [0.75, 0.56, 0.22], 'tie', 'deco');
  }
  cyl(0, [0.2, 1.685, -0.055], 0.012, 1.5, [0.75, 0.58, 0.28], 'rail', 'deco');
  for (const x of [-0.9, 0.7, 2.3]) {
    for (const z of [-0.75, -2.15]) ell([x, 2.16, z], [0.17, 0.05, 0.17], [1, 1, 1], 'lampglass', 'lamp');
  }
  for (const x of [-0.36 + 0.07, 1.34 + 0.07]) cyl(1, [x, 1.6, -1.92], 0.018, 0.6, [0.75, 0.75, 0.78], 'rail', 'deco');
  return P;
}

// ── Build World Primitives (exact port of poles, embankment, fields, crossing, town) ──
function buildWorld() {
  const P = [], LIGHTS = [], SPRITES = [], HALOS = [], LINES = [];
  let ton = -99.0, nhouse = 0;
  const WALLS = [
    [0.30, 0.24, 0.18], [0.44, 0.40, 0.33], [0.22, 0.16, 0.12],
    [0.36, 0.20, 0.14], [0.40, 0.36, 0.30], [0.26, 0.22, 0.20],
  ];

  const box = (lo, hi, col, tag = '', grp = 'out', meta = null) => P.push(makeBox(lo, hi, col, tag, grp, meta));
  const cyl = (ax, c, r, hl, col, tag = '', grp = 'out', meta = null) => P.push(makeCyl(ax, c, r, hl, col, tag, grp, meta));
  const ell = (c, r, col, tag = '', grp = 'out', meta = null) => P.push(makeEll(c, r, col, tag, grp, meta));
  const cone = (apex, r, h, col, tag = '', grp = 'out', meta = null) => P.push(makeCone(apex, r, h, col, tag, grp, meta));
  const obox = (c, axes, half, col, tag = '', grp = 'out', meta = null) => P.push(makeOBox(c, axes, half, col, tag, grp, meta));

  const light = (p, col, k = 1, blk = 0) => LIGHTS.push({ p, col: [col[0] * k, col[1] * k, col[2] * k], blink: blk, ton });
  const sprite = (p, col, k = 1, blk = 3) => SPRITES.push({ p, col: [col[0] * k, col[1] * k, col[2] * k], blink: blk, ton });
  const halo = (p, col, size, blk = 0) => HALOS.push({ p, col, size, blink: blk, ton });

  // Ground plane is index 0 (we test it analytically, but keep it for metadata)
  box([-3000, -6, -3000], [4000, 0, 4000], SNOW, 'snow', 'out');

  const pine = (c, h, r, tag = 'pine') => {
    cyl(1, [c[0], c[1] + h * 0.10, c[2]], 0.07 * r + 0.05, h * 0.10, [0.10, 0.07, 0.05], '', 'out');
    for (let i = 0; i < 4; i++) {
      const yb = h * (0.14 + 0.19 * i), ya = h * (0.50 + 0.168 * i);
      cone([c[0], c[1] + ya, c[2]], r * (1 - 0.19 * i), ya - yb, FIR, tag, 'out');
    }
  };
  const lamp = (c, h = 4.6, k = 20.0, col = WARM) => {
    cyl(1, [c[0], c[1] + h / 2, c[2]], 0.06, h / 2, [0.05, 0.05, 0.06], '', 'out');
    ell([c[0], c[1] + h + 0.12, c[2]], [0.20, 0.17, 0.20], [1, 1, 1], 'lampglass', 'lamp');
    ell([c[0], c[1] + h + 0.30, c[2]], [0.24, 0.07, 0.24], SNOW, 'cap', 'out');
    light([c[0], c[1] + h - 0.1, c[2]], col, k);
    halo([c[0], c[1] + h + 0.12, c[2]], col, 1.0);
  };
  const house = (c, yaw, w, d, h, rh, lit = 0.7, eave = false, glowK = 2.5) => {
    const U = [Math.cos(yaw), 0, Math.sin(yaw)], V = [-Math.sin(yaw), 0, Math.cos(yaw)];
    const seed = ++nhouse;
    const col = WALLS[seed % WALLS.length];
    const m = { c, U, V, w, d, h, seed, lit, col, ton };
    obox([c[0], c[1] + h / 2, c[2]], [U, UP, V], [w / 2, h / 2, d / 2], col, 'house', 'out', m);
    const hu = w / 2 + 0.45, hv = d / 2 + 0.6;
    const e = [c[0], c[1] + h - 0.05, c[2]];
    const s1 = v3norm([V[0] * rh, hv, V[2] * rh]);
    const s2 = v3norm([-V[0] * rh, hv, -V[2] * rh]);
    const top = [e[0], e[1] + rh, e[2]];
    P.push(makeHull(
      [s1, s2, [0, -1, 0], U, [-U[0], 0, -U[2]]],
      [v3dot(s1, top), v3dot(s2, top), -e[1], v3dot(U, e) + hu, -v3dot(U, e) + hu],
      SNOW, 'roof', 'out', m, [e[0], e[1] + rh / 2, e[2]], Math.hypot(hu, hv) + rh,
    ));
    obox([c[0] + U[0] * w * 0.25 + V[0] * d * 0.12, c[1] + h + rh * 0.8, c[2] + U[2] * w * 0.25 + V[2] * d * 0.12],
      [U, UP, V], [0.3, rh * 0.45, 0.3], [0.20, 0.15, 0.13], 'chimney', 'out');
    if (lit > 0) {
      for (const sgn of [-1, 1]) {
        light([c[0] + V[0] * sgn * (d / 2 + 1.8), c[1] + 1.5, c[2] + V[2] * sgn * (d / 2 + 1.8)], WARM, glowK * lit);
      }
    }
    if (eave) {
      for (const sgn of [-1, 1]) {
        let i = 0;
        for (let u = -hu; u <= hu + 0.01; u += 0.75, i++) {
          sprite([
            e[0] + U[0] * u + V[0] * sgn * (hv + 0.05),
            e[1] - 0.12 - 0.10 * Math.abs(Math.sin(i * 1.57)),
            e[2] + U[2] * u + V[2] * sgn * (hv + 0.05),
          ], STRING[(i + seed) % 8], 1.0);
        }
      }
    }
  };

  // Poles & fence
  for (let i = 0; i < POLE_S.length; i++) {
    const s = POLE_S[i], e = emb(s);
    const base = e > 0.5 ? Math.max(0, e - (8.5 - 4.6) / 1.6) : 0;
    const top = e + 5.7;
    const { f, n } = trackFrame(s);
    cyl(1, at(s, 8.5, (base + top) / 2), 0.13, (top - base) / 2, [0.13, 0.10, 0.09], 'pole', 'out');
    for (const [dy, hw] of [[-0.35, 0.85], [-0.95, 0.65]]) {
      obox(at(s, 8.5, top + dy), [f, UP, n], [0.06, 0.06, hw], [0.12, 0.10, 0.09], 'arm', 'out');
      obox(at(s, 8.5, top + dy + 0.085), [f, UP, n], [0.075, 0.03, hw], SNOW, 'cap', 'out');
    }
    ell(at(s, 8.5, top + 0.03), [0.16, 0.08, 0.16], SNOW, 'cap', 'out');
    if (i > 0) {
      const sPrev = POLE_S[i - 1], ds = s - sPrev;
      const steps = 80;
      for (const [dl, dy] of [[-0.75, -0.30], [0.75, -0.30], [0.5, -0.90]]) {
        const pts = new Float32Array((steps + 1) * 3);
        for (let k = 0; k <= steps; k++) {
          const u = k / steps, sk = sPrev + ds * u;
          const p = at(sk, 8.5 + dl, emb(sk) + 5.7 + dy - 0.05 * ds * u * (1 - u));
          pts[k * 3] = p[0]; pts[k * 3 + 1] = p[1]; pts[k * 3 + 2] = p[2];
        }
        LINES.push(pts);
      }
    }
  }
  for (const s of POST_S) {
    const e = emb(s), p = at(s, FL, e);
    box([p[0] - 0.10, p[1] - 0.2, p[2] - 0.10], [p[0] + 0.10, p[1] + 1.40, p[2] + 0.10], [0.34, 0.25, 0.17], 'post', 'out');
    box([p[0] - 0.13, p[1] + 1.40, p[2] - 0.13], [p[0] + 0.13, p[1] + 1.52, p[2] + 0.13], SNOW, 'cap', 'out');
  }
  {
    const s0 = POST_S[0], s1 = POST_S[POST_S.length - 1], steps = 400;
    for (const h of [0.70, 1.15]) {
      const pts = new Float32Array((steps + 1) * 3);
      for (let k = 0; k <= steps; k++) {
        const sk = s0 + (s1 - s0) * (k / steps);
        const p = at(sk, FL, emb(sk) + h);
        pts[k * 3] = p[0]; pts[k * 3 + 1] = p[1]; pts[k * 3 + 2] = p[2];
      }
      LINES.push(pts);
    }
  }

  // Embankment
  for (let sa = 206.0; sa < 470.0; sa += 8.0) {
    const sb = sa + 8.0, sm = sa + 4.0;
    const { p, f, n } = trackFrame(sm);
    const e = emb(sm), de = (emb(sb) - emb(sa)) / 8.0;
    const edge = [p[0] + n[0] * 4.9, e, p[2] + n[2] * 4.9];
    const along = [f[0], de, f[2]], down = [n[0] * 1.6, -1, n[2] * 1.6];
    let ns = v3cross(down, along);
    const sgn = ns[1] >= 0 ? 1 : -1;
    ns = v3norm(ns).map((v) => v * sgn);
    const nt = v3norm([-f[0] * de, 1, -f[2] * de]);
    const fa = trackFrame(sa), fb = trackFrame(sb);
    P.push(makeHull(
      [nt, ns, [-fa.f[0], 0, -fa.f[2]], fb.f, [-n[0], 0, -n[2]], [0, -1, 0]],
      [v3dot(nt, edge), v3dot(ns, edge), -v3dot(fa.f, fa.p), v3dot(fb.f, fb.p), -v3dot(n, p) + 5.0, 1.0],
      SNOW, 'emb', 'out', null, [p[0] + n[0] * 6, e / 2, p[2] + n[2] * 6], 16.0 + e,
    ));
  }

  // Fields & Village
  const Rf = rng(11);
  for (const [cs, cl, n, spread] of [
    [8, 30, 5, 9], [34, 22, 4, 6], [40, 62, 9, 16], [-12, 48, 6, 12], [66, 36, 4, 7],
    [78, 95, 10, 22], [20, 120, 12, 26], [112, 100, 9, 18], [150, 92, 8, 16],
    [176, 26, 3, 5], [226, 40, 5, 8], [238, 78, 8, 14], [170, 140, 12, 25],
  ]) {
    for (let i = 0; i < n; i++) {
      const s = cs + randNormal(Rf) * spread;
      const l = Math.max(cl + randNormal(Rf) * spread * 0.6, 13);
      pine(at(s, l), 5.5 + Rf() * 5.0, 1.7 + Rf() * 0.9);
    }
  }
  house([57, 0, 58], 0.25, 11, 7, 3.6, 2.8, 0.0);
  const notes = TRAIN_MUSIC.MELODY.filter((m) => m[3] === 'fields' || m[3] === 'village' || m[3] === 'crossing').slice(4);
  const far = [150, 105, 80];
  const near = [
    [56, 0.2, 10, 7, 3.0, false], [34, 0.10, 9, 6.5, 3.0, true], [52, -0.25, 10, 7, 5.6, false],
    [27, 0.05, 9, 6.5, 3.0, true], [43, 0.30, 10, 6.5, 3.1, true], [30, -0.10, 8.5, 6, 3.0, true],
    [50, 0.2, 10, 7, 5.6, true], [62, -0.3, 9, 6.5, 3.0, false], [47, 0.0, 10, 7, 3.2, true],
    [78, 0.4, 9, 6, 3.0, false], [56, 0.1, 9, 6.5, 5.6, true], [40, -0.2, 10, 7, 3.1, true],
    [70, 0.2, 9, 6, 3.0, false], [50, 0.0, 9, 6.5, 3.0, true], [84, 0.3, 10, 7, 5.6, false],
    [44, -0.1, 9, 6, 3.0, true], [64, 0.2, 10, 7, 3.1, false],
  ];
  notes.forEach(([tn], i) => {
    ton = tn;
    if (i < far.length) {
      const p = [dist(tn) + 0.40 * far[i], 2.5, far[i]];
      sprite(p, WARM, 1.6, 0); halo(p, WARM, 1.6);
      return;
    }
    const [l, yaw, w, d, h, eave] = near[(i - far.length) % near.length];
    const sx = dist(tn) + 0.42 * (l + 1);
    if (Math.abs(sx - SC) > 11) house([sx, 0, l], yaw, w, d, h, 2.3, 0.95, eave, 3.5);
  });
  ton = -99.0;
  for (const [s_, l] of [[100, 92], [128, 100], [150, 96]]) house([s_, 0, l], 0.2, 10, 7, 3.1, 2.3, 0.45);
  for (let bar = 4; bar < 8; bar++) lamp([dist(TRAIN_MUSIC.when(3 * bar + 2)) + 0.21 * 22, 0, 21], 4.6, 9.0);
  const sm = dist(TRAIN_MUSIC.when(20)) + 4.0;
  for (const [y, r] of [[0.42, 0.46], [1.05, 0.33], [1.52, 0.22]]) ell([sm, y, 17.5], [r, r, r], [0.92, 0.95, 1.0], 'snowman', 'out');

  // Level crossing
  for (const [sx, grp] of [[3.3, 1], [-3.3, 2]]) {
    const x = SC + sx, z = XZ;
    cyl(1, [x, 2.3, z], 0.085, 2.3, [0.9, 0.75, 0.1], 'xpost', 'out');
    ell([x, 4.66, z], [0.12, 0.06, 0.12], SNOW, 'cap', 'out');
    for (const a of [0.60, -0.60]) {
      const ca = Math.cos(a), sa = Math.sin(a);
      obox([x, 4.00, z - 0.11], [[ca, sa, 0], [-sa, ca, 0], [0, 0, 1]], [1.00, 0.13, 0.03], [1.0, 0.82, 0.05], 'xbuck', 'out');
    }
    box([x - 0.50, 2.86, z - 0.05], [x + 0.50, 2.96, z + 0.05], [0.05, 0.05, 0.05], '', 'out');
    [-0.40, 0.40].forEach((dx, j) => {
      const g = 1 + (j + grp) % 2;
      ell([x + dx, 2.91, z], [0.17, 0.17, 0.17], [1, 1, 1], 'xlamp', 'lamp', { blink: g });
      light([x + dx, 2.2, z - 2.2], RED, 9.0, g);
      halo([x + dx, 2.91, z], [1.0, 0.10, 0.04], 0.42, g);
    });
    box([x - 0.2, 0, z + 0.5], [x + 0.2, 1.25, z + 0.9], [0.85, 0.72, 0.1], 'xpost', 'out');
  }
  box([SC - 3.1, 1.02, 9.26], [SC + 3.1, 1.13, 9.36], [1.0, 0.82, 0.05], 'boom', 'out');
  for (const [p, k] of [
    [[SC, 2.2, 3.0], 12.0], [[SC, 3.2, 7.0], 28.0], [[SC - 9, 3.5, 13.0], 40.0],
    [[SC + 9, 3.5, 13.0], 40.0], [[SC, 4.5, 24.0], 75.0], [[SC, 6.0, 44.0], 130.0],
  ]) light(p, RED, k, 3);
  const cx = SC - 1.0;
  box([cx - 0.85, 0.28, 11.8], [cx + 0.85, 0.98, 15.8], [0.55, 0.12, 0.10], 'car', 'out');
  box([cx - 0.78, 0.98, 12.9], [cx + 0.78, 1.52, 15.3], [0.05, 0.06, 0.09], 'carwin', 'out');
  box([cx - 0.80, 1.52, 12.85], [cx + 0.80, 1.64, 15.35], SNOW, 'cap', 'out');
  for (const dx of [-0.58, 0.58]) {
    ell([cx + dx, 0.70, 11.80], [0.15, 0.11, 0.05], [1, 1, 1], 'headlamp', 'lamp');
    halo([cx + dx, 0.70, 11.76], [1.0, 0.93, 0.74], 1.2);
    cyl(0, [cx + dx * 1.3, 0.30, 12.6], 0.30, 0.11, [0.03, 0.03, 0.03], '', 'out');
  }
  light([cx, 0.9, 9.8], [1.0, 0.93, 0.74], 7.0);
  light([cx, 0.6, 7.0], [1.0, 0.93, 0.74], 3.0);
  for (const z of [19.0, 46.0, 78.0, 118.0]) lamp([SC + 3.6, 0, z], 4.8, 10.0);
  house([SC + 13, 0, 31], 0.1, 9, 6.5, 3.0, 2.2, 0.8, true);
  house([SC - 15, 0, 52], -0.2, 10, 6.5, 3.1, 2.3, 0.6);
  house([SC + 12, 0, 70], 0.0, 9, 6, 5.6, 2.2, 0.7);
  house([SC - 12, 0, 95], 0.3, 9, 6, 3.0, 2.2, 0.5);

  // Town
  const C = TOWN, tf = trackFrame(318.0), f = tf.f, n = tf.n;
  const Rt = rng(21);
  cyl(1, [C[0], C[1] + 1.0, C[2]], 0.35, 1.0, [0.12, 0.08, 0.06], '', 'out');
  for (const [yb, rb, ya] of BIG) cone([C[0], C[1] + ya, C[2]], rb, ya - yb, [0.03, 0.13, 0.07], 'bigfir', 'out');
  for (let a = 0, y = 1.9, i = 0; y < 14.9;) {
    const r = Math.max(bigR(y), 0.3) + 0.12;
    sprite([C[0] + r * Math.cos(a), C[1] + y + 0.1 * Math.sin(i * 2.4), C[2] + r * Math.sin(a)], STRING[i % 8], 1.25);
    const da = 0.62 / Math.hypot(r, 1.5 / (2 * Math.PI));
    a += da; y += 1.5 * da / (2 * Math.PI); i++;
  }
  sprite([C[0], C[1] + 15.75, C[2]], [1.0, 0.85, 0.45], 5.0, 9);
  halo([C[0], C[1] + 15.75, C[2]], [1.0, 0.80, 0.40], 1.3);
  halo([C[0], C[1] + 7.0, C[2]], [1.0, 0.70, 0.34], 9.0);
  light([C[0] - n[0] * 5, C[1] + 5, C[2] - n[2] * 5], WARM, 42.0);
  light([C[0] + n[0] * 5, C[1] + 5, C[2] + n[2] * 5], WARM, 26.0);
  light([C[0] + f[0] * 5, C[1] + 5, C[2] + f[2] * 5], WARM, 26.0);
  light([C[0] - f[0] * 5, C[1] + 5, C[2] - f[2] * 5], WARM, 26.0);
  for (let k = 0; k < 7; k++) {
    const b = k * 2 * Math.PI / 7 + 0.3;
    const q = [C[0] + (f[0] * Math.cos(b) + n[0] * Math.sin(b)) * 15.5, 0, C[2] + (f[2] * Math.cos(b) + n[2] * Math.sin(b)) * 15.5];
    lamp(q, 5.2, 9.0);
    for (let j = 1; j < 15; j++) {
      const u = j / 15;
      sprite([
        mix(C[0], q[0], u), mix(C[1] + 12.2, q[1] + 5.2, u) - 4.2 * u * (1 - u), mix(C[2], q[2], u),
      ], STRING[(j + k) % 8], 1.0);
    }
  }
  const ring = [];
  for (let k = 0; k < 13; k++) { if (Math.abs(k - 6) < 2) continue; ring.push([-Math.PI / 2 + (k - 6) * 0.42, 27.0 + Rt() * 5 - 1]); }
  for (let k = 0; k < 11; k++) ring.push([Math.PI / 2 + (k - 5) * 0.50 + Rt() * 0.2 - 0.1, 28.0 + Rt() * 5]);
  for (let k = 0; k < 26; k++) ring.push([Rt() * 2 * Math.PI, 44 + Rt() * 56]);
  const p318 = at(318, 0);
  for (const [b, r] of ring) {
    const q = [C[0] + (f[0] * Math.cos(b) + n[0] * Math.sin(b)) * r, 0, C[2] + (f[2] * Math.cos(b) + n[2] * Math.sin(b)) * r];
    if ((q[0] - p318[0]) * n[0] + (q[2] - p318[2]) * n[2] < 21) continue;
    const yaw = Math.atan2(C[2] - q[2], C[0] - q[0]) + Math.PI / 2 + Rt() * 0.4 - 0.2;
    const two = Rt() < 0.4;
    house(q, yaw, 8 + Rt() * 3, 6 + Rt() * 1.5, two ? 5.6 : 3.1, 2.4, 0.75 + Rt() * 0.25, Rt() < (r < 40 ? 0.75 : 0.35), 3.0);
  }
  const gPos = [C[0] - n[0] * 21.0, 0, C[2] - n[2] * 21.0];
  for (const sgn of [-1, 1]) cyl(1, [gPos[0] + f[0] * 2.3 * sgn, 2.4, gPos[2] + f[2] * 2.3 * sgn], 0.22, 2.4, [0.72, 0.11, 0.07], 'gate', 'out');
  obox([gPos[0], 4.95, gPos[2]], [f, UP, n], [3.5, 0.20, 0.26], [0.72, 0.11, 0.07], 'gate', 'out');
  obox([gPos[0], 5.20, gPos[2]], [f, UP, n], [3.6, 0.06, 0.32], SNOW, 'cap', 'out');
  obox([gPos[0], 3.95, gPos[2]], [f, UP, n], [2.7, 0.14, 0.16], [0.72, 0.11, 0.07], 'gate', 'out');
  light([gPos[0] - n[0] * 2.5, 3.0, gPos[2] - n[2] * 2.5], WARM, 7.0);
  const pCols = [[0.10, 0.08, 0.10], [0.30, 0.06, 0.06], [0.06, 0.10, 0.22]];
  for (let k = 0; k < 9; k++) {
    const b = Rt() * 2 * Math.PI, r = 5.5 + Rt() * 6.5;
    const q = [C[0] + (f[0] * Math.cos(b) + n[0] * Math.sin(b)) * r, 0, C[2] + (f[2] * Math.cos(b) + n[2] * Math.sin(b)) * r];
    cyl(1, [q[0], 0.7, q[2]], 0.24, 0.7, pCols[k % 3], '', 'out');
    ell([q[0], 1.55, q[2]], [0.17, 0.19, 0.17], [0.55, 0.40, 0.32], '', 'out');
  }
  for (let k = 0; k < 30; k++) {
    const b = Rt() * 2 * Math.PI, r = 36 + Rt() * 84;
    const q = [C[0] + (f[0] * Math.cos(b) + n[0] * Math.sin(b)) * r, 0, C[2] + (f[2] * Math.cos(b) + n[2] * Math.sin(b)) * r];
    if ((q[0] - p318[0]) * n[0] + (q[2] - p318[2]) * n[2] > 20) pine(q, 6 + Rt() * 5, 1.8 + Rt() * 0.9);
  }
  for (let k = 0; k < 70; k++) {
    const b = 0.2 + Rt() * (Math.PI - 0.4), r = 140 + Rt() * 760;
    const q = [C[0] + (f[0] * Math.cos(b) + n[0] * Math.sin(b)) * r, r * 0.02 * Rt(), C[2] + (f[2] * Math.cos(b) + n[2] * Math.sin(b)) * r];
    const m = Rt();
    sprite(q, [mix(WARM[0], 1, m), mix(WARM[1], 0.9, m), mix(WARM[2], 0.8, m)], 0.55, 0);
  }
  return { prims: P, LIGHTS, SPRITES, HALOS, LINES };
}

// Fast half-res 2-pass blur for window mist & frost lighting
function blurHalf(src, hw, hh, radius, dst) {
  const k = Math.max(Math.round(radius * 0.55), 1);
  const inv = 1 / (2 * k + 1);
  const tmp = new Float32Array(hw * hh * 3);
  dst.set(src);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < hh; y++) {
      const row = y * hw * 3;
      let sr = dst[row] * (k + 1), sg = dst[row + 1] * (k + 1), sb = dst[row + 2] * (k + 1);
      for (let x = 1; x <= k; x++) { const j = row + Math.min(x, hw - 1) * 3; sr += dst[j]; sg += dst[j + 1]; sb += dst[j + 2]; }
      for (let x = 0; x < hw; x++) {
        const o = row + x * 3;
        tmp[o] = sr * inv; tmp[o + 1] = sg * inv; tmp[o + 2] = sb * inv;
        const jA = row + Math.min(x + k + 1, hw - 1) * 3, jS = row + Math.max(x - k, 0) * 3;
        sr += dst[jA] - dst[jS]; sg += dst[jA + 1] - dst[jS + 1]; sb += dst[jA + 2] - dst[jS + 2];
      }
    }
    dst.set(tmp);
  }
  const stride = hw * 3;
  for (let pass = 0; pass < 2; pass++) {
    for (let x = 0; x < hw; x++) {
      const col = x * 3;
      let sr = dst[col] * (k + 1), sg = dst[col + 1] * (k + 1), sb = dst[col + 2] * (k + 1);
      for (let y = 1; y <= k; y++) { const j = Math.min(y, hh - 1) * stride + col; sr += dst[j]; sg += dst[j + 1]; sb += dst[j + 2]; }
      for (let y = 0; y < hh; y++) {
        const o = y * stride + col;
        tmp[o] = sr * inv; tmp[o + 1] = sg * inv; tmp[o + 2] = sb * inv;
        const jA = Math.min(y + k + 1, hh - 1) * stride + col, jS = Math.max(y - k, 0) * stride + col;
        sr += dst[jA] - dst[jS]; sg += dst[jA + 1] - dst[jS + 1]; sb += dst[jA + 2] - dst[jS + 2];
      }
    }
    dst.set(tmp);
  }
}

const TILE = 15, TW = Math.ceil(W / TILE), TH = Math.ceil(H / TILE);

export class TrainScene {
  constructor() {
    this.name = 'Scene 1 · The Night Train';
    this.hover = false;
    this.info = { speed: 61, poles: 0, posts: 0, snow: 0 };
    this._baked = false;
    this.img = new Float32Array(W * H * 3);
    this.rgba = new Uint8ClampedArray(W * H * 4);
    this.TM = new Float32Array(W * H);
    this.hw = W >> 1; this.hh = H >> 1;
    this._halfSrc = new Float32Array(this.hw * this.hh * 3);
    this._halfSoft = new Float32Array(this.hw * this.hh * 3);
    this._halfWide = new Float32Array(this.hw * this.hh * 3);
    this._tiles = Array.from({ length: TW * TH }, () => []);
    this._lv = new Float32Array(NB);

    // Precompute snowfall particles (1800 flakes)
    const Rsn = rng(17);
    this.snN = 1800;
    this.snU0 = new Float32Array(this.snN);
    this.snU1 = new Float32Array(this.snN);
    this.snZ = new Float32Array(this.snN);
    this.snDrag = new Float32Array(this.snN);
    this.snFall = new Float32Array(this.snN);
    for (let i = 0; i < this.snN; i++) {
      this.snU0[i] = Rsn();
      this.snU1[i] = Rsn();
      const z = 0.30 + 30.0 * Math.pow(Rsn(), 1.7);
      this.snZ[i] = z;
      this.snDrag[i] = 0.26 + 0.74 * smooth(0.4, 3.5, z);
      this.snFall[i] = (1.6 + 2.6 * Rsn()) * (z < 2.0 ? 1.5 : 1.0);
    }

    // Precompute glass flakes & steam particles
    const Rgf = rng(29);
    this.glassFlakes = [];
    for (let i = 0; i < 64; i++) {
      const fu = WX0 + (WX1 - WX0) * Rgf();
      const fv = WY0 + (WY1 - WY0) * Math.pow(Rgf(), 0.8);
      const [x, y] = project1([fu, fv, GZ]);
      const melt = Rgf() < 0.14;
      const size = 0.35 + 0.65 * Rgf();
      const len = melt ? Math.floor(4 + 11 * Rgf()) : 0;
      this.glassFlakes.push({ x, y, size, melt, len });
    }
    const Rst = rng(23);
    this.steamPts = Array.from({ length: 240 }, () => [Rst(), Rst() < 0.5 ? 2.3 : 0, Rst() - 0.5, Rst() - 0.5]);
  }

  ensureBaked() {
    if (this._baked) return;
    this._baked = true;
    const N = W * H;
    const cabPrims = buildCabin();
    const solid = cabPrims.filter((p) => p.grp !== 'lamp' && p.grp !== 'globe');
    const world = buildWorld();
    this.world = world;

    const D = new Float32Array(N * 3);
    const T = new Float32Array(N);
    const P = new Float32Array(N * 3);
    const Nrm = new Float32Array(N * 3);
    const ALB = new Float32Array(N * 3);
    const EM = new Float32Array(N * 3);
    const GLASS = new Uint8Array(N);
    const GLOBE_MASK = new Uint8Array(N);
    const GU = new Float32Array(N), GV = new Float32Array(N), SD = new Float32Array(N);
    const GLASS_IDX = [], GLOBE_IDX = [], CAB_IDX = [];

    const [ex, ey, ez] = EYE;
    for (let py = 0; py < H; py++) {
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
        for (let k = 0; k < cabPrims.length; k++) {
          const t = hitOne(cabPrims[k], ex, ey, ez, dx, dy, dz);
          if (t < bestT) { bestT = t; bestK = k; }
        }
        T[idx] = bestT;
        const clampedT = bestT < 6000 ? bestT : 6000;
        let hx = ex + dx * clampedT, hy = ey + dy * clampedT, hz_ = ez + dz * clampedT;
        let tag = bestK >= 0 ? cabPrims[bestK].tag : '';
        let col = bestK >= 0 ? cabPrims[bestK].col : [0, 0, 0];
        if (bestK >= 0) normalOne(cabPrims[bestK], hx, hy, hz_, Nrm, i3);

        // Rounded window opening -> glass or reveal
        const s0 = (0 - ez) / dz, s1 = (GZ - ez) / dz;
        const sd0 = sdrr(ex + dx * s0, ey + dy * s0);
        const gu = ex + dx * s1, gv = ey + dy * s1;
        const sd1 = sdrr(gu, gv);
        GU[idx] = gu; GV[idx] = gv; SD[idx] = sd1;
        if (tag === 'wall' && Math.abs(hz_) < 1e-4 && sd0 < 0) {
          if (sd1 < 0) {
            tag = 'glass';
            GLASS[idx] = 1;
            GLASS_IDX.push(idx);
          } else {
            const k = sd0 / (sd0 - sd1 - 1e-9);
            hx = (ex + dx * s0) * (1 - k) + gu * k;
            hy = (ey + dy * s0) * (1 - k) + gv * k;
            hz_ = GZ * k;
            const e = 1e-3;
            const gx = sdrr(hx + e, hy) - sdrr(hx - e, hy);
            const gy = sdrr(hx, hy + e) - sdrr(hx, hy - e);
            const gl = Math.hypot(gx, gy) || 1;
            Nrm[i3] = -gx / gl; Nrm[i3 + 1] = -gy / gl; Nrm[i3 + 2] = 0;
            tag = 'reveal'; col = [0.20, 0.20, 0.22];
          }
        } else if (tag === 'wall' && Math.abs(hz_) < 1e-4 && sd0 >= 0 && sd0 < 0.030) {
          tag = 'sash'; col = ALU;
        }

        P[i3] = hx; P[i3 + 1] = hy; P[i3 + 2] = hz_;
        if (tag === 'globeglass') {
          GLOBE_MASK[idx] = 1;
          GLOBE_IDX.push(idx);
        } else if (!GLASS[idx]) {
          CAB_IDX.push(idx);
        }

        // Paint cabin surfaces
        let ar = col[0], ag = col[1], ab = col[2], er = 0, eg = 0, eb = 0;
        const cell = hash01(Math.floor(hx * 60) + Math.floor(hy * 60) * 7 + Math.floor(hz_ * 60) * 3);
        if (tag === 'wall') {
          if (hy < 0.765) {
            let f = 0.85 + 0.25 * hash01(Math.floor(hx / 0.035));
            if (frac(hx / 0.62 + 0.3) < 0.02) f *= 0.5;
            ar = 0.40 * f; ag = 0.25 * f; ab = 0.13 * f;
          }
          if (hy > 1.72) { ar *= 0.86; ag *= 0.86; ab *= 0.86; }
          if (Math.abs(frac((hx - 0.86) / 1.27)) < 0.006) { ar *= 0.7; ag *= 0.7; ab *= 0.7; }
        } else if (tag === 'heater') {
          if (frac(hy / 0.03) < 0.45) { ar *= 0.35; ag *= 0.35; ab *= 0.35; }
        } else if (tag === 'seat') {
          const chk = ((frac(hy / 0.022 + hz_ / 0.022) < 0.5) !== (frac(hx / 0.022 - hz_ / 0.022) < 0.5)) ? 0.3 : 0;
          const f = 0.72 + chk + 0.25 * cell;
          ar *= f; ag *= f; ab *= f;
          const edge = 1.035 + 0.014 * Math.abs(Math.sin(hz_ * Math.PI / 0.06));
          if (hy > edge && hz_ > -0.62) {
            const lace = hy < edge + 0.030 && Math.hypot(frac(hz_ / 0.015) - 0.5, frac((hy - edge) / 0.015) - 0.5) < 0.30;
            if (!lace) {
              const cf = 0.26 * (frac(hz_ / 0.11) < 0.5 ? 1.0 : 0.90);
              ar = COVER[0] * cf; ag = COVER[1] * cf; ab = COVER[2] * cf;
            }
          }
        } else if (tag === 'table') {
          const f = 0.82 + 0.3 * hash01(Math.floor(hz_ / 0.012));
          ar *= f; ag *= f; ab *= f;
        } else if (tag === 'gwood' || tag === 'gdrum') {
          const f = 0.86 + 0.22 * hash01(Math.floor((hx - GLOBE_X) * 140) + Math.floor(hy * 90) * 5);
          ar *= f; ag *= f; ab *= f;
        } else if (tag === 'gbrass') {
          const hl = Math.pow(Math.max(0, Nrm[i3] * -0.3 + Nrm[i3 + 1] * 0.75 + Nrm[i3 + 2] * -0.58), 8);
          ar = ar * 0.85 + hl * 0.5; ag = ag * 0.85 + hl * 0.42; ab = ab * 0.85 + hl * 0.20;
        } else if (tag === 'can') {
          const h = (hy - CAN[1]) / 0.104;
          if (h < 0.07 || h > 0.93) { ar = 0.72; ag = 0.72; ab = 0.75; }
          else if (h > 0.30 && h < 0.74) { ar = 0.16; ag = 0.07; ab = 0.04; }
          if (Math.hypot((hx - CAN[0]) / 0.016 + 0.2, (h - 0.52) / 0.15) < 1 && hz_ < CAN[2]) { ar = 0.80; ag = 0.14; ab = 0.08; }
          if (Math.abs(h - 0.52) < 0.03 && hz_ < CAN[2] && Math.abs(hx - CAN[0] + 0.003) < 0.012) { ar = 0.95; ag = 0.90; ab = 0.75; }
        } else if (tag === 'curtain') {
          const f = frac(hy / 0.016) < 0.5 ? 1.02 : 0.86;
          ar *= f; ag *= f; ab *= f;
        } else if (tag === 'farwall') {
          const wx = (frac((hx - WX0 + 0.125) / 1.27) - 0.5) * 1.27;
          if (Math.abs(wx) < 0.51 && hy > WY0 && hy < WY1) { ar = 0.02; ag = 0.03; ab = 0.07; }
          if (hy < 0.765) { ar = 0.40; ag = 0.25; ab = 0.13; }
        } else if (tag === 'ceil') {
          const f = frac(hz_ / 0.4) < 0.5 ? 1.0 : 0.9;
          ar *= f; ag *= f; ab *= f;
        } else if (tag === 'lampglass') {
          er = AMBER[0] * 2.6; eg = AMBER[1] * 2.6; eb = AMBER[2] * 2.6;
        }
        ALB[i3] = ar; ALB[i3 + 1] = ag; ALB[i3 + 2] = ab;
        EM[i3] = er; EM[i3 + 1] = eg; EM[i3 + 2] = eb;
      }
    }

    // Bake cabin lamps, window light, AO (8 samples), and sparse fairy-bulb glows
    const lampL = new Float32Array(N), wlL = new Float32Array(N), ao = new Float32Array(N);
    const Rao = rng(3);
    for (let k = 0; k < CAB_IDX.length; k++) {
      const i = CAB_IDX[k], i3 = i * 3;
      const px = P[i3], py = P[i3 + 1], pz = P[i3 + 2];
      const nx = Nrm[i3], ny = Nrm[i3 + 1], nz = Nrm[i3 + 2];
      let ls = 0;
      for (const S of LAMPS) {
        const lx = S[0] - px, ly = S[1] - py, lz = S[2] - pz;
        const d2 = lx * lx + ly * ly + lz * lz, d = Math.sqrt(d2) || 1;
        const nl = (nx * lx + ny * ly + nz * lz) / d;
        const e = clamp((nl + 0.25) / 1.25) / (0.6 + d2);
        if (e > 1e-4) {
          if (Math.abs(S[0] - 0.7) < 0.1 && shadowedOne(px + nx * 4e-3, py + ny * 4e-3, pz + nz * 4e-3, lx / d, ly / d, lz / d, d - 0.05, solid)) continue;
          ls += e;
        }
      }
      lampL[i] = ls;
      // Window bounce light
      {
        const lx = 0.21 - px, ly = 1.25 - py, lz = 0.55 - pz;
        const d2 = lx * lx + ly * ly + lz * lz, d = Math.sqrt(d2) || 1;
        const nl = (nx * lx + ny * ly + nz * lz) / d;
        wlL[i] = clamp((nl + 0.5) / 1.5) / (0.35 + d2);
      }
      // AO
      let free = 0;
      const ox = px + nx * 4e-3, oy = py + ny * 4e-3, oz = pz + nz * 4e-3;
      for (let s = 0; s < 8; s++) {
        let rx = randNormal(Rao), ry = randNormal(Rao), rz = randNormal(Rao);
        const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
        const sgn = (rx * nx + ry * ny + rz * nz) >= 0 ? 1 : -1;
        let dx = rx * sgn * 0.75 + nx * 0.5, dy = ry * sgn * 0.75 + ny * 0.5, dz = rz * sgn * 0.75 + nz * 0.5;
        const dl = Math.hypot(dx, dy, dz) || 1;
        if (!shadowedOne(ox, oy, oz, dx / dl, dy / dl, dz / dl, 0.45, solid)) free++;
      }
      ao[i] = free / 8;
    }

    // Sparse cabin fairy bulb glows
    this.bulbGlows = BULB.map((S) => {
      const idxs = [], vals = [];
      const [sx, sy, sz] = S, r2 = 0.81;
      for (let k = 0; k < CAB_IDX.length; k++) {
        const i = CAB_IDX[k], i3 = i * 3;
        const lx = sx - P[i3], ly = sy - P[i3 + 1], lz = sz - P[i3 + 2];
        const d2 = lx * lx + ly * ly + lz * lz;
        if (d2 >= r2) continue;
        const nl = (Nrm[i3] * lx + Nrm[i3 + 1] * ly + Nrm[i3 + 2] * lz) / Math.sqrt(d2 + 1e-9);
        const e = clamp(nl * 0.75 + 0.25) / (0.006 + d2) * (1 - d2 / r2);
        if (e > 0.05) { idxs.push(i); vals.push(e); }
      }
      return { idx: Int32Array.from(idxs), val: Float32Array.from(vals) };
    });

    // Cabin reflection in window glass (baked once)
    const REFL = new Float32Array(GLASS_IDX.length * 3);
    const nTmp = new Float32Array(3);
    for (let gi = 0; gi < GLASS_IDX.length; gi++) {
      const idx = GLASS_IDX[gi], i3 = idx * 3;
      const dx = D[i3], dy = D[i3 + 1], dz = D[i3 + 2];
      const s1 = (GZ - ez) / dz;
      const gx = ex + dx * s1, gy = ey + dy * s1, gz = GZ;
      const rdx = dx, rdy = dy, rdz = -dz;
      let bestT = INF, bestK = -1;
      for (let k = 0; k < cabPrims.length; k++) {
        const t = hitOne(cabPrims[k], gx, gy, gz, rdx, rdy, rdz);
        if (t < bestT) { bestT = t; bestK = k; }
      }
      if (bestK < 0) continue;
      const pr = cabPrims[bestK];
      const hx = gx + rdx * bestT, hy = gy + rdy * bestT, hz_ = gz + rdz * bestT;
      normalOne(pr, hx, hy, hz_, nTmp, 0);
      let ar = pr.col[0], ag = pr.col[1], ab = pr.col[2], er = 0, eg = 0, eb = 0;
      if (pr.tag === 'farwall') {
        const wx = (frac((hx - WX0 + 0.125) / 1.27) - 0.5) * 1.27;
        if (Math.abs(wx) < 0.51 && hy > WY0 && hy < WY1) { ar = 0.02; ag = 0.03; ab = 0.07; }
        if (hy < 0.765) { ar = 0.40; ag = 0.25; ab = 0.13; }
        ar *= 0.25; ag *= 0.25; ab *= 0.25;
      } else if (pr.tag === 'lampglass') {
        er = AMBER[0] * 2.6; eg = AMBER[1] * 2.6; eb = AMBER[2] * 2.6;
      }
      let e2 = 0;
      for (const S of LAMPS) {
        const lx = S[0] - hx, ly = S[1] - hy, lz = S[2] - hz_;
        const d2 = lx * lx + ly * ly + lz * lz, d = Math.sqrt(d2) || 1;
        e2 += clamp(((nTmp[0] * lx + nTmp[1] * ly + nTmp[2] * lz) / d + 0.3) / 1.3) / (0.6 + d2);
      }
      REFL[gi * 3] = ar * e2 * AMBER[0] * 1.6 + er;
      REFL[gi * 3 + 1] = ag * e2 * AMBER[1] * 1.6 + eg;
      REFL[gi * 3 + 2] = ab * e2 * AMBER[2] * 1.6 + eb;
    }

    // Precompute glass frost & mist masks
    const FROST_FR = new Float32Array(GLASS_IDX.length);
    const FROST_CR = new Float32Array(GLASS_IDX.length);
    const MIST = new Float32Array(GLASS_IDX.length);
    for (let gi = 0; gi < GLASS_IDX.length; gi++) {
      const idx = GLASS_IDX[gi];
      const u = GU[idx], v = GV[idx], sd = -SD[idx];
      MIST[gi] = smooth(WY0 + 0.15, WY0, v) * (0.55 + 0.45 * vnoise(u * 9, v * 9)) * 0.40;
      const low = smooth(WY0 + 0.45, WY0, v);
      const corner = clamp(1 - Math.min(Math.abs(u - WX0), Math.abs(u - WX1)) / 0.30) *
        clamp(1 - Math.min(Math.abs(v - WY0), Math.abs(v - WY1)) / 0.30);
      const reach = 0.022 + 0.012 * low + 0.11 * Math.pow(corner, 1.5) + 0.035 * vnoise(u * 16, v * 16) + 0.03 * vnoise(u * 55, v * 55);
      FROST_FR[gi] = smooth(reach, reach * 0.35, sd);
      FROST_CR[gi] = 0.55 + 0.9 * hash01(Math.floor(u * 260) + Math.floor(v * 260) * 91.0) * vnoise(u * 70, v * 70);
    }

    // Pre-project cabin wire & bulbs
    this.wireProj = WIRE.map((p) => {
      const [px, py, , ok] = project1(p);
      const j = clamp(Math.floor(py), 0, H - 1) * W + clamp(Math.floor(px), 0, W - 1);
      return ok && !GLASS[j] ? j : -1;
    });
    this.bulbProj = BULB.map((p) => {
      const [px, py, d, ok] = project1(p);
      const j = clamp(Math.floor(py), 0, H - 1) * W + clamp(Math.floor(px), 0, W - 1);
      const [qx, qy, , ok2] = project1([p[0], p[1], 2 * GZ - p[2]]);
      const qj = clamp(Math.floor(qy), 0, H - 1) * W + clamp(Math.floor(qx), 0, W - 1);
      return { px, py, j, ok: ok && d < T[j] + 0.04, qx, qy, qOk: ok2 && GLASS[qj] === 1 };
    });

    this.D = D; this.T = T; this.P = P; this.Nrm = Nrm;
    this.ALB = ALB; this.EM = EM; this.GLASS = GLASS; this.GLOBE_MASK = GLOBE_MASK;
    this.GU = GU; this.GV = GV; this.SD = SD;
    this.lampL = lampL; this.wlL = wlL; this.ao = ao;
    this.GLASS_IDX = Int32Array.from(GLASS_IDX);
    this.GLOBE_IDX = Int32Array.from(GLOBE_IDX);
    this.CAB_IDX = Int32Array.from(CAB_IDX);
    this.REFL = REFL; this.FROST_FR = FROST_FR; this.FROST_CR = FROST_CR; this.MIST = MIST;
  }

  /** Accurate pixel-exact + padded touch hitbox for the 3D miniature snow globe */
  hit(x, y, pad = 0) {
    const ix = clamp(Math.round(x), 0, W - 1), iy = clamp(Math.round(y), 0, H - 1);
    if (this._baked && this.GLOBE_MASK[iy * W + ix]) return true;
    return Math.hypot(x - GLOBE_SCREEN.x, y - GLOBE_SCREEN.y) < GLOBE_SCREEN.r + 7 + pad;
  }

  /** Render one 270×300 frame at film time `t` (0..30s) into `this.rgba` */
  renderFrame(t) {
    this.ensureBaked();
    t = ((t % LOOP) + LOOP) % LOOP;
    const img = this.img;
    const { GLASS_IDX, CAB_IDX, GLOBE_IDX, GLASS, D, T, P, Nrm, ALB, EM, lampL, wlL, ao } = this;

    // 1. Fairy light levels around window
    const lv = this._lv;
    let lvSum = 0;
    for (let i = 0; i < NB; i++) {
      const s = t - T_ON[i];
      const on = clamp(s / 0.05) * (1 + 1.6 * Math.exp(-Math.max(s, 0) / 0.25)) * (1 - smooth(0, 0.2, t - T_OFF[i]));
      lv[i] = on * (0.80 + 0.14 * Math.sin(t * (1.3 + 2.0 * hash01(i)) + i * 2.1));
      lvSum += lv[i];
    }
    const fairy_ = lvSum / NB;
    const cabLight = 1.0 + 0.25 * fairy_;

    // 2. Outside world through the window glass
    let flakes = 0, activeLamps = [];
    const sNow = dist(t);
    const tf = trackFrame(t > 0 ? sNow : sNow);
    const embNow = emb(sNow);
    const Ow = [
      tf.p[0] + tf.f[0] * EYE[0] + tf.n[0] * EYE[2],
      EYE[1] + RAILH + embNow,
      tf.p[2] + tf.f[2] * EYE[0] + tf.n[2] * EYE[2],
    ];

    if (t < 0.12 || t > TRAIN_MUSIC.T_DARK + 0.95) {
      for (let gi = 0; gi < GLASS_IDX.length; gi++) {
        const j3 = GLASS_IDX[gi] * 3;
        img[j3] = 0; img[j3 + 1] = 0; img[j3 + 2] = 0;
      }
    } else {
      activeLamps = this._renderLand(t, sNow, tf, embNow, Ow, cabLight);
      this._halos(t, sNow, tf, embNow);
      this._wires(t, sNow, tf, embNow, cabLight);
      this._bulbsOut(t);
      flakes = this._snowfall(t, sNow, tf, embNow, Ow, activeLamps, cabLight);
    }

    // 3. Tunnel wall (joins end of loop to start)
    const dark = this._tunnel(t, sNow, cabLight);

    // 4. Crossing red flash on the glass
    const redAmt = blink(3, t) * Math.exp(-(((sNow - SC + 1.0) / 15.0) ** 2));
    if (redAmt > 0.002) {
      for (let gi = 0; gi < GLASS_IDX.length; gi++) {
        const idx = GLASS_IDX[gi], j3 = idx * 3;
        const w = redAmt * (0.012 + 0.07 * smooth(0.25, 0.0, -this.SD[idx]) + 0.04 * smooth(WY0 + 0.3, WY0, this.GV[idx]));
        img[j3] += RED[0] * w; img[j3 + 1] += RED[1] * w; img[j3 + 2] += RED[2] * w;
      }
    }

    // Average outside light entering the cabin
    let sr = 0, sg = 0, sb = 0;
    for (let gi = 0; gi < GLASS_IDX.length; gi++) {
      const j3 = GLASS_IDX[gi] * 3;
      sr += img[j3]; sg += img[j3 + 1]; sb += img[j3 + 2];
    }
    const gInv = 1 / (GLASS_IDX.length || 1);
    const seen = [sr * gInv, sg * gInv, sb * gInv];

    // 5. Window glass mist, frost, reflections, stuck/melting flakes
    this._glass(cabLight);

    // 6. Cabin interior lighting
    const nR = NIGHT[0] * 0.05 + seen[0] * 1.5, nG = NIGHT[1] * 0.05 + seen[1] * 1.5, nB = NIGHT[2] * 0.05 + seen[2] * 1.5;
    for (let k = 0; k < CAB_IDX.length; k++) {
      const i = CAB_IDX[k], i3 = i * 3;
      const aoi = ao[i], lp = lampL[i], wl = wlL[i];
      const amb = lp * 0.062 * (0.45 + 0.55 * aoi) + aoi * 0.004;
      const wlf = wl * (0.4 + 0.6 * aoi);
      const ff = lp * 0.20 * fairy_;
      const er = AMBER[0] * amb + nR * wlf + WARM[0] * ff;
      const eg = AMBER[1] * amb + nG * wlf + WARM[1] * ff;
      const eb = AMBER[2] * amb + nB * wlf + WARM[2] * ff;
      img[i3] = ALB[i3] * er + EM[i3] * 0.5;
      img[i3 + 1] = ALB[i3 + 1] * eg + EM[i3 + 1] * 0.5;
      img[i3 + 2] = ALB[i3 + 2] * eb + EM[i3 + 2] * 0.5;
    }
    // Sparse cabin fairy bulb local glow
    for (let b = 0; b < NB; b++) {
      const lvb = lv[b] * 0.0020;
      if (lvb <= 1e-6) continue;
      const bc = BCOL[b], br = bc[0] * lvb, bg = bc[1] * lvb, bb = bc[2] * lvb;
      const { idx, val } = this.bulbGlows[b];
      for (let j = 0; j < idx.length; j++) {
        const p = idx[j], p3 = p * 3, v = val[j];
        img[p3] += ALB[p3] * br * v;
        img[p3 + 1] += ALB[p3 + 1] * bg * v;
        img[p3 + 2] += ALB[p3 + 2] * bb * v;
      }
    }

    // 7. Miniature 3D Snow Globe dome (warm flickering Scene 3 preview + glass Fresnel + hover shimmer)
    this._renderSnowGlobe(t, cabLight, seen);

    // 8. Cabin fairy string wire, bulbs, and their reflections in the window glass
    for (let i = 0; i < this.wireProj.length; i++) {
      const j = this.wireProj[i];
      if (j >= 0) { const j3 = j * 3; img[j3] *= 0.45; img[j3 + 1] *= 0.45; img[j3 + 2] *= 0.45; }
    }
    const offsets = [[0, 0, 3.4], [1, 0, 1.5], [-1, 0, 1.5], [0, 1, 1.5], [0, -1, 1.5], [1, 1, 0.5], [-1, 1, 0.5], [1, -1, 0.5], [-1, -1, 0.5]];
    for (let b = 0; b < NB; b++) {
      const bp = this.bulbProj[b], bc = BCOL[b], lvb = lv[b];
      if (bp.ok) {
        const j3 = bp.j * 3;
        img[j3] = img[j3] * 0.3 + 0.012; img[j3 + 1] = img[j3 + 1] * 0.3 + 0.011; img[j3 + 2] = img[j3 + 2] * 0.3 + 0.010;
        if (lvb > 0.005) {
          for (const [dx, dy, w] of offsets) {
            splat1(img, W, H, bp.px + dx, bp.py + dy, bc[0] * lvb * w, bc[1] * lvb * w, bc[2] * lvb * w, 1.0, 0.0);
          }
        }
      }
      if (bp.qOk && lvb > 0.005) {
        splat1(img, W, H, bp.qx, bp.qy, bc[0] * lvb * 0.5, bc[1] * lvb * 0.5, bc[2] * lvb * 0.5, 1.0, 0.2);
      }
    }

    // 9. Hot coffee steam
    this._steam(t, [
      AMBER[0] * 0.55 * cabLight + NIGHT[0] * 0.3 + seen[0] * 2.0,
      AMBER[1] * 0.55 * cabLight + NIGHT[1] * 0.3 + seen[1] * 2.0,
      AMBER[2] * 0.55 * cabLight + NIGHT[2] * 0.3 + seen[2] * 2.0,
    ]);

    // 10. Exact tone-map
    tonemapToRGBA(img, this.rgba, 1.9);

    let polesPassed = 0, postsPassed = 0;
    for (let i = 0; i < POLE_T.length; i++) if (POLE_T[i] <= t + 0.02) polesPassed++;
    for (let i = 0; i < POST_T.length; i++) if (POST_T[i] <= t + 0.02) postsPassed++;
    this.info.speed = TRAIN_MUSIC.speed(t) * 3.6;
    this.info.poles = polesPassed;
    this.info.posts = postsPassed;
    this.info.snow = Math.round(flakes * (1 - dark));
    return this.rgba;
  }

  _renderSnowGlobe(t, cabLight, seen) {
    const { img, GLOBE_IDX, P, Nrm, D } = this;
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.5);
    const fl = 0.78 + 0.16 * Math.sin(t * 11.3) + 0.08 * Math.sin(t * 23.7 + 1);
    const hoverBoost = this.hover ? 0.32 : 0.0;
    const [gx, gy, gz] = GLOBE_CENTER;
    const invR = 1 / GLOBE_R;
    const treeCols = [[1.0, 0.24, 0.18], [1.0, 0.80, 0.28], [0.28, 0.65, 1.0], [0.26, 1.0, 0.42], [1.0, 0.42, 0.78]];

    for (let k = 0; k < GLOBE_IDX.length; k++) {
      const idx = GLOBE_IDX[k], i3 = idx * 3;
      const nx = Nrm[i3], ny = Nrm[i3 + 1], nz = Nrm[i3 + 2];
      // Local screen-facing coordinates (u across, v up) inside the glass dome
      const vx = (P[i3] - gx) * invR, vy = (P[i3 + 1] - gy) * invR, vz = (P[i3 + 2] - gz) * invR;
      const u = vx * CR[0] + vy * CR[1] + vz * CR[2];
      const v = vx * CU[0] + vy * CU[1] + vz * CU[2];

      // Subtle cozy living-room interior in miniature (softly blurred/glowing)
      let r = 0.06 + 0.04 * fl, g = 0.03 + 0.02 * fl, b = 0.02;

      // Snowy mound floor at the bottom of the dome
      const moundY = -0.58 + 0.08 * Math.cos(u * 2.4);
      if (v < moundY) {
        r = 0.42 + 0.35 * fl; g = 0.36 + 0.22 * fl; b = 0.34 + 0.08 * fl;
      }

      // Warm flickering fireplace glow on the left side (u ≈ -0.44, v ≈ -0.22)
      const fdx = (u + 0.44) / 0.34, fdy = (v + 0.22) / 0.36;
      const fd2 = fdx * fdx + fdy * fdy;
      const fireCore = Math.exp(-fd2 * 2.8) * fl;
      const fireHalo = Math.exp(-fd2 * 0.55) * fl;
      r += fireCore * 1.45 + fireHalo * 0.42;
      g += fireCore * 0.78 + fireHalo * 0.19;
      b += fireCore * 0.16 + fireHalo * 0.05;

      // Tiny green Christmas tree silhouette on the right-center (u ≈ 0.24, v from -0.55 to 0.42)
      const tu = u - 0.24, tv = v;
      if (tv > -0.56 && tv < 0.42) {
        const halfW = (0.42 - tv) * 0.42;
        if (Math.abs(tu) < halfW) {
          const soft = smooth(halfW, halfW * 0.45, Math.abs(tu));
          r = mix(r, 0.04 + 0.10 * fireHalo, soft * 0.82);
          g = mix(g, 0.22 + 0.06 * fireHalo, soft * 0.82);
          b = mix(b, 0.07, soft * 0.82);
        }
      }
      // Tiny golden star at the top of the miniature tree
      const sd2 = (u - 0.24) ** 2 + (v - 0.45) ** 2;
      const st = Math.exp(-sd2 / 0.010) * (0.8 + 0.2 * Math.sin(t * 3.0));
      r += st * 1.35; g += st * 1.05; b += st * 0.35;

      // Tiny twinkling fairy lights on the miniature tree
      for (let li = 0; li < 7; li++) {
        const ly = -0.40 + li * 0.125;
        const lx = 0.24 + Math.sin(li * 2.3 + 0.5) * (0.38 - ly) * 0.28;
        const ld2 = (u - lx) ** 2 + (v - ly) ** 2;
        if (ld2 < 0.018) {
          const tw = 0.55 + 0.45 * Math.sin(t * 2.6 + li * 1.9);
          const gl = Math.exp(-ld2 / 0.0045) * tw * 0.95;
          const tc = treeCols[li % treeCols.length];
          r += tc[0] * gl; g += tc[1] * gl; b += tc[2] * gl;
        }
      }

      // Tiny gently drifting snow specks inside the dome
      for (let si = 0; si < 8; si++) {
        const su = Math.sin(t * 0.45 + si * 1.7) * 0.65;
        const sv = 0.72 - ((t * 0.18 + si * 0.13) % 1.25);
        const d2 = (u - su) ** 2 + (v - sv) ** 2;
        if (d2 < 0.005) {
          const sp = Math.exp(-d2 / 0.0018) * 0.75;
          r += sp; g += sp * 0.96; b += sp * 0.92;
        }
      }

      // Glass optics from 036-snow-globe: Fresnel rim + doorway specular highlight + warm hover pulse
      const ndotv = Math.max(0, -(nx * D[i3] + ny * D[i3 + 1] + nz * D[i3 + 2]));
      const fres = 0.08 + 0.92 * Math.pow(1 - ndotv, 3.0);
      // Reflect view vector off sphere normal
      const rx = D[i3] + 2 * ndotv * nx, ry = D[i3 + 1] + 2 * ndotv * ny, rz = D[i3 + 2] + 2 * ndotv * nz;
      const hiDot = rx * HILITE[0] + ry * HILITE[1] + rz * HILITE[2] - 1.0;
      const hi = 0.48 * Math.exp(hiDot / 0.008) + 0.16 * Math.exp(hiDot / 0.06);

      const rimBoost = (0.28 + 0.25 * pulse + hoverBoost) * fres;
      r = r * (1 - 0.30 * fres) + hi * 0.92 + rimBoost * (0.95 + seen[0] * 0.5);
      g = g * (1 - 0.30 * fres) + hi * 0.95 + rimBoost * (0.76 + seen[1] * 0.5);
      b = b * (1 - 0.30 * fres) + hi * 1.05 + rimBoost * (0.52 + seen[2] * 0.5);

      img[i3] = r; img[i3 + 1] = g; img[i3 + 2] = b;
    }
  }

  _sky(dx, dy, dz) {
    const el = Math.asin(clamp(dy, -1, 1)), az = Math.atan2(dx, dz);
    const k = Math.pow(clamp(el / 0.5), 0.6);
    let r = mix(0.050, 0.010, k), g = mix(0.075, 0.018, k), b = mix(0.165, 0.055, k);
    const ang = Math.acos(clamp(dx * MOON[0] + dy * MOON[1] + dz * MOON[2], -1, 1));
    const cl = 0.6 * vnoise(az * 4.0 + 3, el * 20.0) + 0.4 * vnoise(az * 10 + 7, el * 44.0);
    const cloud = smooth(0.50, 0.80, cl) * smooth(0.03, 0.12, el);
    if (el > 0.05 && hash01(Math.floor(az * 170) + Math.floor(el * 170) * 131.0) > 0.988) {
      const st = (1 - cloud) * (0.25 + 0.6 * hash01(Math.floor(az * 170) * 3.3 + Math.floor(el * 170)));
      r += st * 0.8; g += st * 0.85; b += st * 1.0;
    }
    const mg = Math.exp(-ang / 0.22);
    r += cloud * (0.035 + 0.26 * mg); g += cloud * (0.05 + 0.28 * mg); b += cloud * (0.09 + 0.34 * mg);
    const h1 = Math.exp(-ang / 0.045) * 0.7, h2 = Math.exp(-ang / 0.20) * 0.5;
    r += h1 * 0.42 + h2 * 0.10; g += h1 * 0.46 + h2 * 0.13; b += h1 * 0.56 + h2 * 0.20;
    const disk = smooth(MOONR * 1.12, MOONR * 0.82, ang);
    if (disk > 0) {
      const mv = 0.80 + 0.2 * vnoise(az * 160, el * 160);
      r = mix(r, 1.9 * mv, disk); g = mix(g, 1.8 * mv, disk); b = mix(b, 1.5 * mv, disk);
    }
    const ridge = (a) => 0.066 + 0.072 * Math.pow(1 - Math.abs(Math.sin(a * 2.3 + 0.7)), 1.4) +
      0.034 * (1 - Math.abs(Math.sin(a * 5.3 + 2.0))) + 0.007 * Math.sin(a * 23.0 + 1.0);
    const r1 = ridge(az);
    if (el < r1) {
      const az2 = az + (r1 - el) * 0.9;
      const lit = smooth(-0.0015, 0.0015, ridge(az2 + 0.01) - ridge(az2 - 0.01));
      const lv = lit * (0.70 + 0.30 * vnoise(az * 60 + el * 200, el * 90));
      let rr = mix(0.040, 0.200, lv), rg = mix(0.055, 0.250, lv), rb = mix(0.115, 0.400, lv);
      const dk = smooth(r1 - 0.035, r1 - 0.085, el);
      r = mix(rr, 0.024, dk); g = mix(rg, 0.034, dk); b = mix(rb, 0.066, dk);
    }
    const tooth = 1 - 2 * Math.abs(frac(az * 150 + 0.3 * hash01(Math.floor(az * 150))) - 0.5);
    const r2 = 0.030 + 0.016 * (Math.sin(az * 5.0 + 4.0) + 0.5 * Math.sin(az * 13.0)) + 0.010 * tooth * (0.4 + hash01(Math.floor(az * 150) + 7));
    if (el < r2) {
      const sp = hash01(Math.floor(az * 400) + Math.floor(el * 600) * 9.0) > 0.88 ? 1 : 0;
      r = 0.012 + sp * 0.02; g = 0.019 + sp * 0.028; b = 0.034 + sp * 0.05;
    }
    return [r * 0.55, g * 0.55, b * 0.55];
  }

  _renderLand(t, sNow, tf, embNow, Ow, cabLight) {
    const { world, GLASS_IDX, D, img, TM, _tiles } = this;
    const { prims, LIGHTS } = world;
    const { p: tp, f: tF, n: tN } = tf;

    // World-space camera basis
    const wCF = [tF[0] * CF[0] + tN[0] * CF[2], CF[1], tF[2] * CF[0] + tN[2] * CF[2]];
    const wCR = [tF[0] * CR[0] + tN[0] * CR[2], CR[1], tF[2] * CR[0] + tN[2] * CR[2]];
    const wCU = [tF[0] * CU[0] + tN[0] * CU[2], CU[1], tF[2] * CU[0] + tN[2] * CU[2]];

    // Clear tile grid
    for (let i = 0; i < _tiles.length; i++) _tiles[i].length = 0;

    // Frustum-cull & bin visible primitives (skip ground box 0, tested analytically)
    for (let k = 1; k < prims.length; k++) {
      const pr = prims[k];
      const vx = pr.bc[0] - Ow[0], vy = pr.bc[1] - Ow[1], vz = pr.bc[2] - Ow[2];
      const d = vx * wCF[0] + vy * wCF[1] + vz * wCF[2];
      const r = pr.br * 1.25 + 0.5;
      if (d < -r || d > 1500) continue;
      const rx = vx * wCR[0] + vy * wCR[1] + vz * wCR[2];
      const ry = vx * wCU[0] + vy * wCU[1] + vz * wCU[2];
      const dPos = d > 0 ? d : 0;
      if (Math.abs(rx) > dPos * 0.86 + r || Math.abs(ry) > dPos * 0.80 + r) continue;

      // Project bounding sphere to screen tile range
      let x0 = 0, x1 = TW - 1, y0 = 0, y1 = TH - 1;
      if (d > r + 0.1) {
        const invZ = FOC / d;
        const cx = W / 2 + rx * invZ, cy = H / 2 - ry * invZ;
        const rad = r * FOC / (d - r) + 4;
        x0 = clamp(Math.floor((cx - rad) / TILE), 0, TW - 1);
        x1 = clamp(Math.floor((cx + rad) / TILE), 0, TW - 1);
        y0 = clamp(Math.floor((cy - rad) / TILE), 0, TH - 1);
        y1 = clamp(Math.floor((cy + rad) / TILE), 0, TH - 1);
      }
      for (let ty = y0; ty <= y1; ty++) {
        const row = ty * TW;
        for (let tx = x0; tx <= x1; tx++) _tiles[row + tx].push(pr);
      }
    }

    // Active lamps within 190m
    const lamps = [];
    for (let i = 0; i < LIGHTS.length; i++) {
      const l = LIGHTS[i];
      const d = Math.hypot(l.p[0] - Ow[0], l.p[1] - Ow[1], l.p[2] - Ow[2]);
      if (d >= 190) continue;
      const lv = blink(l.blink, t) * since(l.ton, t);
      if (lv > 0.02) lamps.push({ p: l.p, r: l.col[0] * lv, g: l.col[1] * lv, b: l.col[2] * lv });
    }

    const nTmp = new Float32Array(3);
    const ox = Ow[0], oy = Ow[1], oz = Ow[2];
    const groundPr = prims[0];

    for (let gi = 0; gi < GLASS_IDX.length; gi++) {
      const idx = GLASS_IDX[gi], i3 = idx * 3;
      const py = (idx / W) | 0, px = idx - py * W;
      const dcx = D[i3], dcy = D[i3 + 1], dcz = D[i3 + 2];
      let dx = tF[0] * dcx + tN[0] * dcz;
      let dy = dcy;
      let dz = tF[2] * dcx + tN[2] * dcz;
      if (Math.abs(dx) < 1e-7) dx = 1e-7;
      if (Math.abs(dy) < 1e-7) dy = 1e-7;
      if (Math.abs(dz) < 1e-7) dz = 1e-7;

      // Analytical snow ground plane y = 0
      let bestT = INF, bestPr = null;
      if (dy < -1e-6) {
        const tg = -oy / dy;
        if (tg > 1e-4 && tg < 4000) { bestT = tg; bestPr = groundPr; }
      }

      const list = _tiles[((py / TILE) | 0) * TW + ((px / TILE) | 0)];
      for (let k = 0, len = list.length; k < len; k++) {
        const pr = list[k];
        const tt = hitOne(pr, ox, oy, oz, dx, dy, dz);
        if (tt < bestT) { bestT = tt; bestPr = pr; }
      }
      TM[idx] = bestT;

      if (!bestPr) {
        const [sr, sg, sb] = this._sky(dx, dy, dz);
        img[i3] = sr; img[i3 + 1] = sg; img[i3 + 2] = sb;
        continue;
      }

      const hx = ox + dx * bestT, hy = oy + dy * bestT, hz_ = oz + dz * bestT;
      if (bestPr === groundPr) { nTmp[0] = 0; nTmp[1] = 1; nTmp[2] = 0; }
      else normalOne(bestPr, hx, hy, hz_, nTmp, 0);
      const nx = nTmp[0], ny = nTmp[1], nz = nTmp[2];

      // Paint outside surface
      const tag = bestPr.tag;
      let ar = bestPr.col[0], ag = bestPr.col[1], ab = bestPr.col[2], er = 0, eg = 0, eb = 0;
      const near = 1 / (1 + bestT / 50.0);
      if (tag === 'snow') {
        let k = 0.80 + 0.30 * vnoise(hx / 7.0, hz_ / 5.0) * near + 0.20 * vnoise(hx / 1.3, hz_ / 0.9) * near * near + 0.10 * (1 - near);
        if (hz_ > 12 && (frac(hx / 31.0) < 0.022 || frac(hz_ / 23.0 + 0.4) < 0.03)) k -= 0.16 * near;
        if (hz_ < 3.2 && hx < SB0 && frac(hz_ / 0.55) < 0.3) k -= 0.10;
        if (hz_ < 12 && hx < SB0) k -= 0.42 * smooth(0.60, 0.74, vnoise(hx / 1.1 + 9.0, hz_ / 0.7));
        if (Math.abs(hx - SC) < 2.7 && hz_ > -9 && hz_ < 240) {
          k = 0.55 - (Math.abs(Math.abs(hx - SC) - 1.0) < 0.28 ? 0.16 : 0) + 0.06 * hash01(Math.floor(hz_ * 3.0));
        }
        if (Math.hypot(hx - TOWN[0], hz_ - TOWN[2]) < 20) k = 0.70 + 0.10 * vnoise(hx * 1.5, hz_ * 1.5);
        ar *= k; ag *= k; ab *= k;
      } else if (tag === 'emb') {
        const k = 0.78 + 0.25 * vnoise(hx / 2.0, hz_ / 2.0 + hy);
        ar *= k; ag *= k; ab *= k;
      } else if (tag === 'pine' || tag === 'bigfir') {
        const sn = hash01(Math.floor(hx * 3.3) + Math.floor(hy * 4.5) * 7 + Math.floor(hz_ * 3.3) * 3);
        if (sn > (tag === 'pine' ? 0.40 : 0.72)) { ar = 0.74; ag = 0.81; ab = 0.95; }
        else { const f = 0.6 + 0.8 * sn; ar *= f; ag *= f; ab *= f; }
      } else if (tag === 'pole') {
        if (nx < -0.55) { ar = 0.55; ag = 0.60; ab = 0.72; }
      } else if (tag === 'xpost') {
        if (frac(hy / 0.5) < 0.5) { ar = 0.05; ag = 0.05; ab = 0.05; }
      } else if (tag === 'xbuck') {
        const m = bestPr.meta;
        const u = Math.abs((hx - m.bc[0]) * bestPr.N[0] + (hy - m.bc[1]) * bestPr.N[1] + (hz_ - m.bc[2]) * bestPr.N[2]);
        if (u > 0.46 && u < 0.66) { ar = 0.03; ag = 0.03; ab = 0.03; }
      } else if (tag === 'boom') {
        if (frac(hx / 0.62) < 0.5) { ar = 0.05; ag = 0.05; ab = 0.05; }
      } else if (tag === 'gate') {
        if (hy < 0.5) { ar = 0.06; ag = 0.05; ab = 0.05; }
      } else if (tag === 'lampglass') {
        er = WARM[0] * 3.0; eg = WARM[1] * 3.0; eb = WARM[2] * 3.0;
      } else if (tag === 'headlamp') {
        er = 5.0; eg = 4.65; eb = 3.70;
      } else if (tag === 'xlamp') {
        const on = blink(bestPr.meta.blink, t);
        const w = 0.10 + 5.0 * on;
        er = RED[0] * w; eg = RED[1] * w; eb = RED[2] * w;
      } else if (tag === 'roof' || tag === 'house') {
        const q = bestPr.meta;
        const vx = hx - q.c[0], vy = hy - q.c[1], vz = hz_ - q.c[2];
        const u = vx * q.U[0] + vz * q.U[2], d = vx * q.V[0] + vz * q.V[2];
        const nu = Math.abs(nx * q.U[0] + nz * q.U[2]) > 0.7;
        if (tag === 'roof') {
          if (nu) { ar = q.col[0] * 0.8; ag = q.col[1] * 0.8; ab = q.col[2] * 0.8; }
          else {
            let f = 0.86 + 0.14 * vnoise(u * 0.8, d * 2.0);
            if (Math.abs(d) > q.d / 2 + 0.42) f *= 0.72;
            ar = SNOW[0] * f; ag = SNOW[1] * f; ab = SNOW[2] * f;
          }
        } else {
          const a = nu ? d : u, span = nu ? q.d : q.w, face = nu ? (u > 0 ? 2 : 1) : (d > 0 ? 4 : 3);
          const nWin = Math.max(Math.floor(span / 2.5), 1);
          const ci = Math.floor((a / span + 0.5) * nWin);
          const la = (frac((a / span + 0.5) * nWin) - 0.5) * span / nWin;
          let wf = 0.85 + 0.2 * hash01(Math.floor(vy / 0.22));
          if (vy > q.h - 0.25) wf *= 0.55;
          ar = q.col[0] * wf; ag = q.col[1] * wf; ab = q.col[2] * wf;
          const tonW = since(q.ton, t);
          for (let fl = 0; fl < (q.h < 5 ? 1 : 2); fl++) {
            const y0 = fl === 0 ? 0.95 : 3.65, y1 = fl === 0 ? 2.15 : 4.75;
            if (Math.abs(la) < 0.58 && vy > y0 && vy < y1) {
              ar = 0.02; ag = 0.03; ab = 0.05;
              const hh = hash01(q.seed * 7.13 + ci * 1.7 + face * 3.1 + fl * 5.3);
              const bars = Math.abs(la) < 0.045 || Math.abs(vy - (y0 + y1) / 2) < 0.04;
              if (!bars && hh < q.lit && tonW > 0) {
                const hc = HCOL[Math.floor(hh * 97) % HCOL.length];
                const br = (0.85 + 0.7 * hash01(hh * 31)) * tonW;
                er = hc[0] * br; eg = hc[1] * br; eb = hc[2] * br;
              }
            }
          }
        }
      }

      // Lighting on the outside surface
      let lr, lg, lb;
      if (tag === 'xbuck' || tag === 'xpost' || tag === 'boom') {
        lr = lg = lb = 0.55;
      } else {
        const nyPos = ny > 0 ? ny : 0;
        const mDot = Math.pow(Math.max(0, nx * MOON[0] + ny * MOON[1] + nz * MOON[2]), 0.8) * 0.13;
        lr = NIGHT[0] * (0.09 + 0.15 * nyPos) + MOONC[0] * mDot;
        lg = NIGHT[1] * (0.09 + 0.15 * nyPos) + MOONC[1] * mDot;
        lb = NIGHT[2] * (0.09 + 0.15 * nyPos) + MOONC[2] * mDot;

        // Train's own window light sliding over the trackside snow
        const rx = hx - tp[0], rz = hz_ - tp[2];
        const pcx = rx * tF[0] + rz * tF[2], pcy = hy - RAILH - embNow, pcz = rx * tN[0] + rz * tN[2];
        if (pcz > 0.5 && pcz < 13.0 && pcy > -3.5) {
          const win = 0.12 + 0.88 * smooth(0.63, 0.25, Math.abs(frac((pcx - 0.21) / 1.27 + 0.5) - 0.5) * 1.27);
          const side = clamp(0.55 * ny - 0.9 * (nx * dx + nz * dz));
          const tw = win * side * smooth(0.5, 2.2, pcz) / (1 + (pcz / 4.2) ** 2) * smooth(13.0, 6.0, pcz) * smooth(-3.5, -1.0, pcy) * 1.7 * cabLight;
          lr += AMBER[0] * tw; lg += AMBER[1] * tw; lb += AMBER[2] * tw;
        }

        // Nearby outdoor lamps
        for (let li = 0, ln = lamps.length; li < ln; li++) {
          const lp = lamps[li];
          const lx = lp.p[0] - hx, ly = lp.p[1] - hy, lz = lp.p[2] - hz_;
          const d2 = lx * lx + ly * ly + lz * lz;
          if (d2 > 2200) continue;
          const e = clamp(((nx * lx + ny * ly + nz * lz) / Math.sqrt(d2 + 1e-9) + 0.35) / 1.35) / (1.5 + d2);
          lr += e * lp.r; lg += e * lp.g; lb += e * lp.b;
        }
      }

      const fog = Math.exp(-bestT / 420.0);
      img[i3] = (ar * lr + er) * fog + 0.016 * (1 - fog);
      img[i3 + 1] = (ag * lg + eg) * fog + 0.025 * (1 - fog);
      img[i3 + 2] = (ab * lb + eb) * fog + 0.055 * (1 - fog);
    }
    return lamps;
  }

  _worldToScreen(P, tf, embNow) {
    const vx = P[0] - tf.p[0], vz = P[2] - tf.p[2];
    const cx = vx * tf.f[0] + vz * tf.f[2];
    const cy = P[1] - RAILH - embNow;
    const cz = vx * tf.n[0] + vz * tf.n[2];
    return project1([cx, cy, cz]);
  }

  _halos(t, sNow, tf, embNow) {
    const { img, GLASS, GLASS_IDX, TM, world } = this;
    for (let j = 0; j < world.HALOS.length; j++) {
      const h = world.HALOS[j];
      const lv = blink(h.blink, t) * since(h.ton, t);
      if (lv <= 0.02) continue;
      const [x, y, d, ok] = this._worldToScreen(h.p, tf, embNow);
      if (!ok || x < -40 || x > W + 40 || y < -40 || y > H + 40 || d >= 400) continue;
      if (x >= 0 && x < W && y >= 0 && y < H && d > TM[(y | 0) * W + (x | 0)] + 1.2) continue;
      const s = clamp(h.size * 60.0 / d, 1.3, 26.0);
      const a = Math.sqrt(Math.min(1.0, 22.0 / d)) * lv;
      const rad = Math.ceil(s * 3.5);
      const x0 = Math.max(0, Math.floor(x - rad)), x1 = Math.min(W - 1, Math.ceil(x + rad));
      const y0 = Math.max(0, Math.floor(y - rad)), y1 = Math.min(H - 1, Math.ceil(y + rad));
      const inv2s2 = 1 / (2 * s * s), inv14s2 = 1 / (14 * s * s);
      const cr = h.col[0] * a, cg = h.col[1] * a, cb = h.col[2] * a;
      for (let py = y0; py <= y1; py++) {
        const dy = py + 0.5 - y, dy2 = dy * dy;
        for (let px = x0; px <= x1; px++) {
          const p = py * W + px;
          if (!GLASS[p]) continue;
          const dx = px + 0.5 - x, r2 = dx * dx + dy2;
          const w = Math.exp(-r2 * inv2s2) * 0.55 + Math.exp(-r2 * inv14s2) * 0.10;
          const p3 = p * 3;
          img[p3] += cr * w; img[p3 + 1] += cg * w; img[p3 + 2] += cb * w;
        }
      }
    }
  }

  _wires(t, sNow, tf, embNow, cabLight) {
    const { img, GLASS, TM, world } = this;
    for (let li = 0; li < world.LINES.length; li++) {
      const pts = world.LINES[li], n = pts.length / 3;
      let prevX = 0, prevY = 0, hasPrev = false;
      for (let i = 0; i < n; i++) {
        const [x, y, d, ok] = this._worldToScreen([pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]], tf, embNow);
        if (!ok || x < -2 || x > W + 2 || y < -2 || y > H + 2) { hasPrev = false; continue; }
        const j = clamp(y | 0, 0, H - 1) * W + clamp(x | 0, 0, W - 1);
        if (d < TM[j] + 0.3 && hasPrev) {
          const amb = 0.10 * cabLight / (1 + (d / 9.0) ** 2);
          const k = (0.5 + 5.0 / (4.0 + d)) * 0.5;
          const cr = (0.075 + AMBER[0] * amb) * k, cg = (0.095 + AMBER[1] * amb) * k, cb = (0.15 + AMBER[2] * amb) * k;
          const steps = Math.max(1, Math.min(12, Math.ceil(Math.hypot(x - prevX, y - prevY))));
          for (let s = 0; s < steps; s++) {
            const f = (s + 0.5) / steps;
            dab1(img, W, H, prevX + (x - prevX) * f, prevY + (y - prevY) * f, cr, cg, cb, GLASS);
          }
        }
        prevX = x; prevY = y; hasPrev = true;
      }
    }
  }

  _bulbsOut(t) {
    const { img, GLASS, TM, world } = this;
    const s0 = dist(t - SHUT / 2), s1 = dist(t + SHUT / 2);
    const tf0 = trackFrame(s0), tf1 = trackFrame(s1);
    const e0 = emb(s0), e1 = emb(s1);
    const pMult = 0.88 + 0.45 * pulse(t);

    for (let i = 0; i < world.SPRITES.length; i++) {
      const sp = world.SPRITES[i];
      const [x0, y0, d, ok0] = this._worldToScreen(sp.p, tf0, e0);
      if (!ok0 || x0 < -20 || x0 > W + 20 || y0 < -20 || y0 > H + 20) continue;
      const [x1, y1, , ok1] = this._worldToScreen(sp.p, tf1, e1);
      if (!ok1) continue;
      const xm = (x0 + x1) * 0.5, ym = (y0 + y1) * 0.5;
      if (d >= TM[clamp(ym | 0, 0, H - 1) * W + clamp(xm | 0, 0, W - 1)] + 0.6) continue;
      const tw = (sp.blink === 3 ? 0.72 + 0.28 * Math.sin(t * (2.0 + 3.0 * hash01(i)) + i * 2.1) : 1.0) * since(sp.ton, t) * pMult;
      if (tw <= 0.005) continue;
      const k = clamp(34.0 / d, 0.30, 1.5) * tw * 2.3;
      const cr = sp.col[0] * k, cg = sp.col[1] * k, cb = sp.col[2] * k;
      streak1(img, W, H, x0, y0, x1, y1, cr, cg, cb, GLASS, 5);
      if (d < 60 && sp.blink !== 9) {
        streak1(img, W, H, x0, y0 - 1, x1, y1 - 1, cr * 0.22, cg * 0.22, cb * 0.22, GLASS, 3);
        streak1(img, W, H, x0, y0 + 1, x1, y1 + 1, cr * 0.22, cg * 0.22, cb * 0.22, GLASS, 3);
      }
      if (sp.blink === 9) {
        // Town tree star flare
        const sz = 5.5 * Math.min(1.6, 60 / d);
        const rad = Math.ceil(sz * 3.2);
        const rx0 = Math.max(0, Math.floor(xm - rad)), rx1 = Math.min(W - 1, Math.ceil(xm + rad));
        const ry0 = Math.max(0, Math.floor(ym - rad)), ry1 = Math.min(H - 1, Math.ceil(ym + rad));
        for (let py = ry0; py <= ry1; py++) {
          for (let px = rx0; px <= rx1; px++) {
            const p = py * W + px;
            if (!GLASS[p]) continue;
            const dx = px + 0.5 - xm, dy = py + 0.5 - ym, r2 = dx * dx + dy * dy;
            const m = Math.min(Math.abs(dx), Math.abs(dy));
            const fk = Math.exp(-(m * m) / 0.4) * Math.exp(-r2 / (2.2 * sz * sz)) * 1.6 + Math.exp(-r2 / (sz * 0.9)) * 2.5;
            const p3 = p * 3;
            img[p3] += sp.col[0] * 0.5 * fk; img[p3 + 1] += sp.col[1] * 0.5 * fk; img[p3 + 2] += sp.col[2] * 0.5 * fk;
          }
        }
      }
    }
  }

  _snowfall(t, sNow, tf, embNow, Ow, lamps, cabLight) {
    const { img, GLASS, TM, snN, snU0, snU1, snZ, snDrag, snFall } = this;
    const v = TRAIN_MUSIC.speed(t);
    let count = 0;
    for (let i = 0; i < snN; i++) {
      const z = snZ[i], drag = snDrag[i], fall = snFall[i];
      let x = (snU0[i] * 22.0 - drag * sNow) % 22.0; if (x < 0) x += 22.0; x -= 6.0;
      let y = (snU1[i] * 8.0 - fall * t + 0.12 * Math.sin(t * 3 + snU0[i] * 40)) % 8.0; if (y < 0) y += 8.0; y -= 3.0;
      const [x0, y0, d, ok0] = project1([x, y, z]);
      if (!ok0 || x0 < -30 || x0 > W + 30 || y0 < -30 || y0 > H + 30) continue;
      if (d >= TM[clamp(y0 | 0, 0, H - 1) * W + clamp(x0 | 0, 0, W - 1)]) continue;
      const [x1, y1, , ok1] = project1([x - drag * v * SHUT_SNOW, y - fall * SHUT_SNOW, z]);
      if (!ok1) continue;
      count++;
      const wLight = (cabLight * 0.75 / (1 + (z / 1.6) ** 2)) * (0.45 + 0.55 * smooth(0.62, 0.42, Math.abs(frac((x - 0.21) / 1.27 + 0.5) - 0.5) * 1.27));
      let cr = 0.30 * 0.22 + AMBER[0] * wLight;
      let cg = 0.38 * 0.22 + AMBER[1] * wLight;
      let cb = 0.60 * 0.22 + AMBER[2] * wLight;
      const sz = clamp(2.6 / d, 0.10, 1.5) * 1.35;
      const steps = clamp(Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 0.7), 2, 10);
      streak1(img, W, H, x0, y0, x1, y1, cr * sz, cg * sz, cb * sz, GLASS, steps);
    }
    return count;
  }

  _tunnel(t, sNow, cabLight) {
    if (t > 0.6 && t < TRAIN_MUSIC.T_DARK - 0.2) return 0.0;
    const { img, GLASS_IDX, D } = this;
    const v = TRAIN_MUSIC.speed(t);
    let aSum = 0;
    const dts = [-0.5, -0.25, 0, 0.25, 0.5].map((u) => dist(t + u * SHUT));
    const lampXs = [];
    for (const tb of TLAMP) {
      lampXs.push(dist(tb) - sNow + 0.21 * (TZ + 1));
      lampXs.push(dist(tb - LOOP) - sNow + 0.21 * (TZ + 1));
    }
    const wd = 0.05 + v * SHUT * 0.5;
    for (let gi = 0; gi < GLASS_IDX.length; gi++) {
      const idx = GLASS_IDX[gi], i3 = idx * 3;
      const k = (TZ - EYE[2]) / D[i3 + 2];
      const x = EYE[0] + D[i3] * k, y = EYE[1] + D[i3 + 1] * k;
      let a = 0;
      for (let m = 0; m < 5; m++) if (dts[m] + x > S_IN || dts[m] + x < S_OUT) a += 0.2;
      if (a <= 0) continue;
      aSum += a;
      const lit = 0.25 + 0.75 * smooth(0.63, 0.25, Math.abs(frac((x - 0.21) / 1.27 + 0.5) - 0.5) * 1.27) * Math.exp(-(((y - 1.25) / 0.55) ** 2));
      let band = 0.70 + 0.45 * vnoise(y * 37.0, 3.7) + 0.25 * vnoise(y * 140.0, 9.1);
      band *= 1 - 0.55 * Math.exp(-(((y - 1.02) / 0.012) ** 2)) - 0.45 * Math.exp(-(((y - 1.09) / 0.010) ** 2));
      const lb = lit * band;
      const rim = smooth(0.9, 0.0, Math.min(Math.abs(sNow + x - S_IN), Math.abs(sNow + x - S_OUT)));
      let wr = (0.026 * cabLight * AMBER[0] + NIGHT[0] * 0.004) * lb + rim * 0.05;
      let wg = (0.024 * cabLight * AMBER[1] + NIGHT[1] * 0.004) * lb + rim * 0.06;
      let wb = (0.023 * cabLight * AMBER[2] + NIGHT[2] * 0.004) * lb + rim * 0.09;
      for (let li = 0; li < lampXs.length; li++) {
        const dx = x - lampXs[li];
        if (Math.abs(dx) > 2.5) continue;
        const w1 = Math.exp(-((dx / wd) ** 2) - (((y - 1.44) / 0.035) ** 2)) * 0.9 / (1 + wd * 6);
        const w2 = Math.exp(-((dx / (0.5 + wd)) ** 2) - (((y - 1.40) / 0.30) ** 2)) * 0.07;
        const ww = w1 + w2;
        wr += WARM[0] * ww; wg += WARM[1] * ww; wb += WARM[2] * ww;
      }
      img[i3] = img[i3] * (1 - a) + wr * a;
      img[i3 + 1] = img[i3 + 1] * (1 - a) + wg * a;
      img[i3 + 2] = img[i3 + 2] * (1 - a) + wb * a;
    }
    return aSum / (GLASS_IDX.length || 1);
  }

  _glass(cabLight) {
    const { img, GLASS, GLASS_IDX, REFL, FROST_FR, FROST_CR, MIST, hw, hh, _halfSrc, _halfSoft, _halfWide } = this;
    // Downsample img to half-res for fast soft & wide frost/mist blur
    for (let y = 0; y < hh; y++) {
      const r0 = (y * 2) * W * 3;
      for (let x = 0; x < hw; x++) {
        const si = r0 + (x * 2) * 3, di = (y * hw + x) * 3;
        _halfSrc[di] = img[si]; _halfSrc[di + 1] = img[si + 1]; _halfSrc[di + 2] = img[si + 2];
      }
    }
    blurHalf(_halfSrc, hw, hh, 5.0, _halfSoft);
    blurHalf(_halfSrc, hw, hh, 16.0, _halfWide);

    for (let gi = 0; gi < GLASS_IDX.length; gi++) {
      const idx = GLASS_IDX[gi], i3 = idx * 3;
      const py = (idx / W) | 0, px = idx - py * W;
      const hi = ((py >> 1) * hw + (px >> 1)) * 3;
      const sr = _halfSoft[hi], sg = _halfSoft[hi + 1], sb = _halfSoft[hi + 2];
      const wr = _halfWide[hi], wg = _halfWide[hi + 1], wb = _halfWide[hi + 2];

      let r = img[i3], g = img[i3 + 1], b = img[i3 + 2];
      const m = MIST[gi];
      if (m > 0.001) {
        r = r * (1 - m) + (sr * 0.92 + wr * 0.20 + NIGHT[0] * 0.012 + AMBER[0] * 0.012 * cabLight) * m;
        g = g * (1 - m) + (sg * 0.92 + wg * 0.20 + NIGHT[1] * 0.012 + AMBER[1] * 0.012 * cabLight) * m;
        b = b * (1 - m) + (sb * 0.92 + wb * 0.20 + NIGHT[2] * 0.012 + AMBER[2] * 0.012 * cabLight) * m;
      }
      const fr = FROST_FR[gi];
      if (fr > 0.001) {
        const cr = FROST_CR[gi];
        const flr = NIGHT[0] * 0.22 + wr * 0.9 + sr * 0.4;
        const flg = NIGHT[1] * 0.22 + wg * 0.9 + sg * 0.4;
        const flb = NIGHT[2] * 0.22 + wb * 0.9 + sb * 0.4;
        const fR = (0.62 * flr / (1 + 2.2 * flr) + AMBER[0] * 0.9 * 0.032 * cabLight) * cr;
        const fG = (0.72 * flg / (1 + 2.2 * flg) + AMBER[1] * 0.9 * 0.032 * cabLight) * cr;
        const fB = (0.92 * flb / (1 + 2.2 * flb) + AMBER[2] * 1.0 * 0.032 * cabLight) * cr;
        r = r * (1 - 0.90 * fr) + fR * fr;
        g = g * (1 - 0.90 * fr) + fG * fr;
        b = b * (1 - 0.90 * fr) + fB * fr;
      }
      img[i3] = r + REFL[gi * 3] * 0.013 * cabLight;
      img[i3 + 1] = g + REFL[gi * 3 + 1] * 0.013 * cabLight;
      img[i3 + 2] = b + REFL[gi * 3 + 2] * 0.013 * cabLight;
    }

    // Flakes stuck and running on the glass
    for (let k = 0; k < this.glassFlakes.length; k++) {
      const f = this.glassFlakes[k];
      const ix = clamp(f.x | 0, 0, W - 1), iy = clamp(f.y | 0, 0, H - 1);
      if (!GLASS[iy * W + ix]) continue;
      const hi = ((iy >> 1) * hw + (ix >> 1)) * 3;
      const lr = (_halfSoft[hi] * 2.6 + NIGHT[0] * 0.10 + AMBER[0] * 0.035 * cabLight) * 0.85;
      const lg = (_halfSoft[hi + 1] * 2.6 + NIGHT[1] * 0.10 + AMBER[1] * 0.035 * cabLight) * 0.92;
      const lb = (_halfSoft[hi + 2] * 2.6 + NIGHT[2] * 0.10 + AMBER[2] * 0.035 * cabLight) * 1.0;
      dab1(img, W, H, f.x, f.y, lr * f.size * 1.5, lg * f.size * 1.5, lb * f.size * 1.5, GLASS);
      if (f.size > 0.7) dab1(img, W, H, f.x + 0.8, f.y + 0.4, lr * f.size * 0.7, lg * f.size * 0.7, lb * f.size * 0.7, GLASS);
      if (f.melt) {
        for (let m = 0; m < f.len; m++) {
          const w = 0.10 + 0.20 * (m / (f.len - 1 || 1));
          const xx = f.x + 0.7 * Math.sin(m * 0.35 + k), yy = f.y + m;
          dab1(img, W, H, xx, yy, lr * w, lg * w, lb * w, GLASS);
          if (m === f.len - 1) dab1(img, W, H, xx, yy + 1, lr * 1.3, lg * 1.3, lb * 1.3, GLASS);
        }
      }
    }
  }

  _steam(t, light_) {
    const img = this.img;
    const lr = (AMBER[0] * 0.30 + light_[0] * 0.5) * 0.24;
    const lg = (AMBER[1] * 0.30 + light_[1] * 0.5) * 0.24;
    const lb = (AMBER[2] * 0.30 + light_[2] * 0.5) * 0.24;
    for (let i = 0; i < this.steamPts.length; i++) {
      const [r0, r1, r2, r3] = this.steamPts[i];
      const age = (0.5 * t + r0) % 1.0;
      const sway = Math.sin(age * 4.6 - 2 * Math.PI * 5 * t / LOOP + r1);
      const p = [
        CAN[0] + (0.020 + 0.05 * age) * r2 + 0.065 * age * sway + 0.03 * age * age,
        CAN[1] + 0.108 + 0.36 * Math.pow(age, 0.85),
        CAN[2] + 0.02 * r3,
      ];
      const [px, py, , ok] = project1(p);
      if (!ok) continue;
      const w = Math.pow(1 - age, 1.4) * Math.min(age * 9, 1);
      splat1(img, W, H, px, py, lr * w, lg * w, lb * w, 0.5, 0.35);
    }
  }
}
