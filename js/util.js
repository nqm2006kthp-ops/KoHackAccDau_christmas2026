// Shared math, noise, 3D ray-primitive intersection, and image splatting helpers
// Ported faithfully from 032-night-train, 030-christmas-eve, and 036-snow-globe.

export const INF = 1e9;
export const UP = [0, 1, 0];

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix = (a, b, k) => a * (1 - k) + b * k;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mod = (x, p) => ((x % p) + p) % p;

export function frac(v) {
  const f = v - Math.floor(v);
  return f < 0 ? f + 1 : f;
}

export function hash01(x) {
  const s = Math.sin(x * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const h00 = hash01(xi + yi * 57.0);
  const h10 = hash01(xi + 1 + yi * 57.0);
  const h01 = hash01(xi + (yi + 1) * 57.0);
  const h11 = hash01(xi + 1 + (yi + 1) * 57.0);
  return (h00 * (1 - fx) + h10 * fx) * (1 - fy) + (h01 * (1 - fx) + h11 * fx) * fy;
}

/** Deterministic PRNG (mulberry32) */
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Box-Muller normal(0, 1) using a PRNG function */
export function randNormal(R) {
  let u = 0, v = 0;
  while (u === 0) u = R();
  while (v === 0) v = R();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function v3sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
export function v3add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
export function v3scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
export function v3dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function v3cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export function v3len(a) { return Math.hypot(a[0], a[1], a[2]); }
export function v3norm(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

// ── 3D Primitives (box, cyl, ell, cone, hull/obox) ──
export function makeBox(lo, hi, col, tag = '', grp = 'in', meta = null) {
  const bc = [(lo[0] + hi[0]) * 0.5, (lo[1] + hi[1]) * 0.5, (lo[2] + hi[2]) * 0.5];
  const br = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * 0.5;
  return {
    kind: 0, // box
    a: Float64Array.from(lo), b: Float64Array.from(hi),
    col, tag, grp, meta, bc, br,
    lo: [lo[0], lo[1], lo[2]], hi: [hi[0], hi[1], hi[2]],
  };
}

export function makeCyl(ax, c, r, hl, col, tag = '', grp = 'in', meta = null) {
  const lo = [c[0] - r, c[1] - r, c[2] - r];
  const hi = [c[0] + r, c[1] + r, c[2] + r];
  lo[ax] = c[ax] - hl; hi[ax] = c[ax] + hl;
  return {
    kind: 1, // cyl
    ax, c: Float64Array.from(c), r, hl, r2: r * r,
    i: ax === 0 ? 1 : 0, j: ax === 2 ? 1 : 2,
    col, tag, grp, meta,
    bc: [c[0], c[1], c[2]], br: Math.hypot(r, hl), lo, hi,
  };
}

export function makeEll(c, r, col, tag = '', grp = 'in', meta = null) {
  const rv = Array.isArray(r) ? r : [r, r, r];
  return {
    kind: 2, // ell
    c: Float64Array.from(c), r: Float64Array.from(rv),
    invR: Float64Array.from([1 / rv[0], 1 / rv[1], 1 / rv[2]]),
    invR2: Float64Array.from([1 / (rv[0] * rv[0]), 1 / (rv[1] * rv[1]), 1 / (rv[2] * rv[2])]),
    col, tag, grp, meta,
    bc: [c[0], c[1], c[2]], br: Math.max(rv[0], rv[1], rv[2]),
    lo: [c[0] - rv[0], c[1] - rv[1], c[2] - rv[2]],
    hi: [c[0] + rv[0], c[1] + rv[1], c[2] + rv[2]],
  };
}

export function makeCone(apex, r, h, col, tag = '', grp = 'in', meta = null) {
  return {
    kind: 3, // cone
    apex: Float64Array.from(apex), r, h, r2: r * r, k2: (r / h) * (r / h), rh: r / h,
    col, tag, grp, meta,
    bc: [apex[0], apex[1] - h * 0.5, apex[2]], br: Math.hypot(r, h * 0.5),
    lo: [apex[0] - r, apex[1] - h, apex[2] - r],
    hi: [apex[0] + r, apex[1], apex[2] + r],
  };
}

export function makeHull(N, d, col, tag, grp, meta, bc, br) {
  const nLen = N.length;
  const nf = new Float64Array(nLen * 3);
  const df = new Float64Array(nLen);
  for (let i = 0; i < nLen; i++) {
    nf[i * 3] = N[i][0]; nf[i * 3 + 1] = N[i][1]; nf[i * 3 + 2] = N[i][2];
    df[i] = d[i];
  }
  const m = Object.assign({}, meta || {}, { bc: [bc[0], bc[1], bc[2]], br });
  return {
    kind: 4, // hull
    N: nf, d: df, nPlanes: nLen,
    col, tag, grp, meta: m,
    bc: [bc[0], bc[1], bc[2]], br,
    lo: [bc[0] - br, bc[1] - br, bc[2] - br],
    hi: [bc[0] + br, bc[1] + br, bc[2] + br],
  };
}

export function makeOBox(c, axes, half, col, tag = '', grp = 'out', meta = null) {
  const N = [
    axes[0], axes[1], axes[2],
    [-axes[0][0], -axes[0][1], -axes[0][2]],
    [-axes[1][0], -axes[1][1], -axes[1][2]],
    [-axes[2][0], -axes[2][1], -axes[2][2]],
  ];
  const ac0 = v3dot(axes[0], c), ac1 = v3dot(axes[1], c), ac2 = v3dot(axes[2], c);
  const d = [
    ac0 + half[0], ac1 + half[1], ac2 + half[2],
    -ac0 + half[0], -ac1 + half[1], -ac2 + half[2],
  ];
  return makeHull(N, d, col, tag, grp, meta, c, Math.hypot(half[0], half[1], half[2]));
}

/** Fast scalar ray-primitive intersection. Returns distance t > eps or INF. */
export function hitOne(pr, ox, oy, oz, dx, dy, dz, eps = 1e-4) {
  const kind = pr.kind;
  if (kind === 0) {
    const a = pr.a, b = pr.b;
    const ix = 1.0 / dx, iy = 1.0 / dy, iz = 1.0 / dz;
    const t0x = (a[0] - ox) * ix, t1x = (b[0] - ox) * ix;
    const t0y = (a[1] - oy) * iy, t1y = (b[1] - oy) * iy;
    const t0z = (a[2] - oz) * iz, t1z = (b[2] - oz) * iz;
    const tnx = t0x < t1x ? t0x : t1x, tfx = t0x > t1x ? t0x : t1x;
    const tny = t0y < t1y ? t0y : t1y, tfy = t0y > t1y ? t0y : t1y;
    const tnz = t0z < t1z ? t0z : t1z, tfz = t0z > t1z ? t0z : t1z;
    const tn = tnx > tny ? (tnx > tnz ? tnx : tnz) : (tny > tnz ? tny : tnz);
    const tf = tfx < tfy ? (tfx < tfz ? tfx : tfz) : (tfy < tfz ? tfy : tfz);
    return (tf >= tn && tn > eps) ? tn : INF;
  }
  if (kind === 1) {
    const c = pr.c, ax = pr.ax, r2 = pr.r2, hl = pr.hl;
    let oi, oj, oa, di, dj, da;
    if (ax === 0) { oa = ox - c[0]; da = dx; oi = oy - c[1]; di = dy; oj = oz - c[2]; dj = dz; }
    else if (ax === 1) { oa = oy - c[1]; da = dy; oi = ox - c[0]; di = dx; oj = oz - c[2]; dj = dz; }
    else { oa = oz - c[2]; da = dz; oi = ox - c[0]; di = dx; oj = oy - c[1]; dj = dy; }
    const A = di * di + dj * dj + 1e-12;
    const B = oi * di + oj * dj;
    const C = oi * oi + oj * oj - r2;
    const disc = B * B - A * C;
    let best = INF;
    if (disc > 0) {
      const t = (-B - Math.sqrt(disc)) / A;
      if (t > eps && Math.abs(oa + t * da) <= hl) best = t;
    }
    const ida = 1.0 / da;
    const tc1 = (-hl - oa) * ida;
    if (tc1 > eps && tc1 < best) {
      const pi = oi + tc1 * di, pj = oj + tc1 * dj;
      if (pi * pi + pj * pj <= r2) best = tc1;
    }
    const tc2 = (hl - oa) * ida;
    if (tc2 > eps && tc2 < best) {
      const pi = oi + tc2 * di, pj = oj + tc2 * dj;
      if (pi * pi + pj * pj <= r2) best = tc2;
    }
    return best;
  }
  if (kind === 2) {
    const c = pr.c, ir = pr.invR;
    const vx = (ox - c[0]) * ir[0], vy = (oy - c[1]) * ir[1], vz = (oz - c[2]) * ir[2];
    const ux = dx * ir[0], uy = dy * ir[1], uz = dz * ir[2];
    const A = ux * ux + uy * uy + uz * uz;
    const B = vx * ux + vy * uy + vz * uz;
    const C = vx * vx + vy * vy + vz * vz - 1.0;
    const disc = B * B - A * C;
    if (disc <= 0) return INF;
    const t = (-B - Math.sqrt(disc)) / A;
    return t > eps ? t : INF;
  }
  if (kind === 3) {
    const a = pr.apex, h = pr.h, r2 = pr.r2, k2 = pr.k2;
    const vx = ox - a[0], vy = oy - a[1], vz = oz - a[2];
    let A = dx * dx + dz * dz - k2 * dy * dy;
    if (Math.abs(A) < 1e-9) A = 1e-9;
    const B = vx * dx + vz * dz - k2 * vy * dy;
    const C = vx * vx + vz * vz - k2 * vy * vy;
    const disc = B * B - A * C;
    let best = INF;
    if (disc > 0) {
      const sq = Math.sqrt(disc);
      const t1 = (-B - sq) / A;
      if (t1 > eps) { const yy = vy + t1 * dy; if (yy < 0 && yy > -h) best = t1; }
      const t2 = (-B + sq) / A;
      if (t2 > eps && t2 < best) { const yy = vy + t2 * dy; if (yy < 0 && yy > -h) best = t2; }
    }
    const tc = (-h - vy) / dy;
    if (tc > eps && tc < best) {
      const px = vx + tc * dx, pz = vz + tc * dz;
      if (px * px + pz * pz <= r2) best = tc;
    }
    return best;
  }
  const N = pr.N, d = pr.d, n = pr.nPlanes;
  let tn = -INF, tf = INF;
  for (let i = 0; i < n; i++) {
    const i3 = i * 3;
    const nx = N[i3], ny = N[i3 + 1], nz = N[i3 + 2];
    let den = dx * nx + dy * ny + dz * nz;
    if (Math.abs(den) < 1e-9) den = 1e-9;
    const t = (d[i] - (ox * nx + oy * ny + oz * nz)) / den;
    if (den < 0) { if (t > tn) tn = t; }
    else { if (t < tf) tf = t; }
    if (tn > tf) return INF;
  }
  return (tf >= tn && tn > eps) ? tn : INF;
}

/** Fast surface normal at point (px, py, pz) written into out[idx..idx+2] */
export function normalOne(pr, px, py, pz, out, idx) {
  const kind = pr.kind;
  let nx = 0, ny = 0, nz = 0;
  if (kind === 0) {
    const a = pr.a, b = pr.b;
    const qx = (px - (a[0] + b[0]) * 0.5) / ((b[0] - a[0]) * 0.5);
    const qy = (py - (a[1] + b[1]) * 0.5) / ((b[1] - a[1]) * 0.5);
    const qz = (pz - (a[2] + b[2]) * 0.5) / ((b[2] - a[2]) * 0.5);
    const ax = Math.abs(qx), ay = Math.abs(qy), az = Math.abs(qz);
    if (ax >= ay && ax >= az) nx = qx >= 0 ? 1 : -1;
    else if (ay >= az) ny = qy >= 0 ? 1 : -1;
    else nz = qz >= 0 ? 1 : -1;
  } else if (kind === 1) {
    const c = pr.c, ax = pr.ax, hl = pr.hl;
    nx = px - c[0]; ny = py - c[1]; nz = pz - c[2];
    if (ax === 0) {
      if (Math.abs(nx) > hl - 1e-4) { nx = nx >= 0 ? 1 : -1; ny = 0; nz = 0; } else nx = 0;
    } else if (ax === 1) {
      if (Math.abs(ny) > hl - 1e-4) { ny = ny >= 0 ? 1 : -1; nx = 0; nz = 0; } else ny = 0;
    } else {
      if (Math.abs(nz) > hl - 1e-4) { nz = nz >= 0 ? 1 : -1; nx = 0; ny = 0; } else nz = 0;
    }
  } else if (kind === 2) {
    const c = pr.c, ir2 = pr.invR2;
    nx = (px - c[0]) * ir2[0]; ny = (py - c[1]) * ir2[1]; nz = (pz - c[2]) * ir2[2];
  } else if (kind === 3) {
    const a = pr.apex, h = pr.h;
    const vx = px - a[0], vy = py - a[1], vz = pz - a[2];
    if (vy < -h + 1e-4) { nx = 0; ny = -1; nz = 0; }
    else {
      const rad = Math.hypot(vx, vz) + 1e-9;
      nx = vx / rad; ny = pr.rh; nz = vz / rad;
    }
  } else {
    const N = pr.N, d = pr.d, n = pr.nPlanes;
    let bestV = -INF, bestI = 0;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const v = px * N[i3] + py * N[i3 + 1] + pz * N[i3 + 2] - d[i];
      if (v > bestV) { bestV = v; bestI = i3; }
    }
    nx = N[bestI]; ny = N[bestI + 1]; nz = N[bestI + 2];
  }
  const l = Math.hypot(nx, ny, nz) || 1;
  out[idx] = nx / l; out[idx + 1] = ny / l; out[idx + 2] = nz / l;
}

/** Check if ray O + t*D hits any primitive in `things` closer than `far` */
export function shadowedOne(ox, oy, oz, dx, dy, dz, far, things) {
  if (Math.abs(dx) < 1e-7) dx = 1e-7;
  if (Math.abs(dy) < 1e-7) dy = 1e-7;
  if (Math.abs(dz) < 1e-7) dz = 1e-7;
  for (let i = 0, n = things.length; i < n; i++) {
    if (hitOne(things[i], ox, oy, oz, dx, dy, dz) < far) return true;
  }
  return false;
}

/** Fast 3-pass box blur on a Float32Array RGB buffer (W * H * 3) */
export function blurRGB(src, W, H, radius, dst) {
  const k = Math.max(Math.round(radius * 1.1), 1);
  const inv = 1 / (2 * k + 1);
  const len = W * H * 3;
  const a = dst || new Float32Array(len);
  const tmp = new Float32Array(len);
  a.set(src);

  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < H; y++) {
      const row = y * W * 3;
      let sr = a[row] * (k + 1), sg = a[row + 1] * (k + 1), sb = a[row + 2] * (k + 1);
      for (let x = 1; x <= k; x++) {
        const j = row + Math.min(x, W - 1) * 3;
        sr += a[j]; sg += a[j + 1]; sb += a[j + 2];
      }
      for (let x = 0; x < W; x++) {
        const o = row + x * 3;
        tmp[o] = sr * inv; tmp[o + 1] = sg * inv; tmp[o + 2] = sb * inv;
        const xAdd = x + k + 1 < W ? x + k + 1 : W - 1;
        const xSub = x - k > 0 ? x - k : 0;
        const jA = row + xAdd * 3, jS = row + xSub * 3;
        sr += a[jA] - a[jS]; sg += a[jA + 1] - a[jS + 1]; sb += a[jA + 2] - a[jS + 2];
      }
    }
    a.set(tmp);
  }
  const stride = W * 3;
  for (let pass = 0; pass < 3; pass++) {
    for (let x = 0; x < W; x++) {
      const col = x * 3;
      let sr = a[col] * (k + 1), sg = a[col + 1] * (k + 1), sb = a[col + 2] * (k + 1);
      for (let y = 1; y <= k; y++) {
        const j = Math.min(y, H - 1) * stride + col;
        sr += a[j]; sg += a[j + 1]; sb += a[j + 2];
      }
      for (let y = 0; y < H; y++) {
        const o = y * stride + col;
        tmp[o] = sr * inv; tmp[o + 1] = sg * inv; tmp[o + 2] = sb * inv;
        const yAdd = y + k + 1 < H ? y + k + 1 : H - 1;
        const ySub = y - k > 0 ? y - k : 0;
        const jA = yAdd * stride + col, jS = ySub * stride + col;
        sr += a[jA] - a[jS]; sg += a[jA + 1] - a[jS + 1]; sb += a[jA + 2] - a[jS + 2];
      }
    }
    a.set(tmp);
  }
  return a;
}

/** Add a point of light with a small 4-neighbor cross halo into Float32Array img (W*H*3) */
export function splat1(img, W, H, px, py, r, g, b, core = 1.0, halo = 0.3) {
  const ix = Math.round(px), iy = Math.round(py);
  if (ix >= 0 && ix < W && iy >= 0 && iy < H) {
    const j = (iy * W + ix) * 3;
    img[j] += r * core; img[j + 1] += g * core; img[j + 2] += b * core;
  }
  if (halo > 0) {
    const rh = r * halo, gh = g * halo, bh = b * halo;
    if (ix + 1 >= 0 && ix + 1 < W && iy >= 0 && iy < H) { const j = (iy * W + ix + 1) * 3; img[j] += rh; img[j + 1] += gh; img[j + 2] += bh; }
    if (ix - 1 >= 0 && ix - 1 < W && iy >= 0 && iy < H) { const j = (iy * W + ix - 1) * 3; img[j] += rh; img[j + 1] += gh; img[j + 2] += bh; }
    if (ix >= 0 && ix < W && iy + 1 >= 0 && iy + 1 < H) { const j = ((iy + 1) * W + ix) * 3; img[j] += rh; img[j + 1] += gh; img[j + 2] += bh; }
    if (ix >= 0 && ix < W && iy - 1 >= 0 && iy - 1 < H) { const j = ((iy - 1) * W + ix) * 3; img[j] += rh; img[j + 1] += gh; img[j + 2] += bh; }
  }
}

/** Bilinear fractional-pixel dab into Float32Array img (W*H*3), optional Uint8Array mask */
export function dab1(img, W, H, x, y, r, g, b, mask = null) {
  x -= 0.5; y -= 0.5;
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
  if (xi >= 0 && xi < W && yi >= 0 && yi < H) {
    const p = yi * W + xi;
    if (!mask || mask[p]) { const j = p * 3; img[j] += r * w00; img[j + 1] += g * w00; img[j + 2] += b * w00; }
  }
  if (xi + 1 >= 0 && xi + 1 < W && yi >= 0 && yi < H) {
    const p = yi * W + xi + 1;
    if (!mask || mask[p]) { const j = p * 3; img[j] += r * w10; img[j + 1] += g * w10; img[j + 2] += b * w10; }
  }
  if (xi >= 0 && xi < W && yi + 1 >= 0 && yi + 1 < H) {
    const p = (yi + 1) * W + xi;
    if (!mask || mask[p]) { const j = p * 3; img[j] += r * w01; img[j + 1] += g * w01; img[j + 2] += b * w01; }
  }
  if (xi + 1 >= 0 && xi + 1 < W && yi + 1 >= 0 && yi + 1 < H) {
    const p = (yi + 1) * W + xi + 1;
    if (!mask || mask[p]) { const j = p * 3; img[j] += r * w11; img[j + 1] += g * w11; img[j + 2] += b * w11; }
  }
}

/** Draw a shutter-smeared line of light from (x0,y0) to (x1,y1) */
export function streak1(img, W, H, x0, y0, x1, y1, r, g, b, mask, m = 10) {
  const L = Math.hypot(x1 - x0, y1 - y0);
  const w = (L > 1 ? L : 1) / m / (1 + L / 14.0);
  const rw = r * w, gw = g * w, bw = b * w;
  const dx = x1 - x0, dy = y1 - y0;
  for (let k = 0; k < m; k++) {
    const f = (k + 0.5) / m;
    dab1(img, W, H, x0 + dx * f, y0 + dy * f, rw, gw, bw, mask);
  }
}

/** Tone-map Float32Array linear HDR buffer (W*H*3) into RGBA ImageData (W*H*4), exact formula from nighttrain.py & livingroom.py */
export function tonemapToRGBA(img, rgba, expo = 1.9) {
  const n = img.length / 3;
  const invG = 1 / 2.2;
  for (let i = 0; i < n; i++) {
    const j3 = i * 3, j4 = i * 4;
    let r = Math.pow(1 - Math.exp(-Math.max(0, img[j3]) * expo), invG);
    let g = Math.pow(1 - Math.exp(-Math.max(0, img[j3 + 1]) * expo), invG);
    let b = Math.pow(1 - Math.exp(-Math.max(0, img[j3 + 2]) * expo), invG);
    r += (r * r * (3 - 2 * r) - r) * 0.35;
    g += (g * g * (3 - 2 * g) - g) * 0.35;
    b += (b * b * (3 - 2 * b) - b) * 0.35;
    const mean = (r + g + b) * (1 / 3);
    r = clamp(r + (r - mean) * 0.22);
    g = clamp(g + (g - mean) * 0.22);
    b = clamp(b + (b - mean) * 0.22);
    rgba[j4] = (r * 255) | 0;
    rgba[j4 + 1] = (g * 255) | 0;
    rgba[j4 + 2] = (b * 255) | 0;
    rgba[j4 + 3] = 255;
  }
}
