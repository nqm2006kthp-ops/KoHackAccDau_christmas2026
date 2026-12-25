// Exact dot-matrix finish from 032-night-train / 030-christmas-eve:
// DOT = (clip(CELL*0.50 - hypot(yy - CELL/2, xx - CELL/2), 0, 1)**0.8 + 0.07) * 1.5
// bloom = resize(clip(s * 0.9 - 140, 0, 255), W/2, H/2) -> smooth upscale
// grain = normal(0, 4.0)
import { W, H, CELL } from './config.js';
import { makeCanvas, rng, randNormal } from './util.js';

export class DotRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    canvas.width = W * CELL;
    canvas.height = H * CELL;
    this.ctx = canvas.getContext('2d', { alpha: false });

    // Logical 270×300 buffer that scenes paint into (via putImageData or 2D ctx)
    this.buffer = makeCanvas(W, H);
    this.g = this.buffer.getContext('2d', { willReadFrequently: true });
    this.g.imageSmoothingEnabled = false;
    this.imgData = this.g.createImageData(W, H);

    // Exact DOT_HALF mask (DOT * 0.5 in [0, 1]), doubled with 'lighter' to reproduce DOT up to 1.93x
    const tile = makeCanvas(CELL, CELL);
    const tg = tile.getContext('2d');
    const im = tg.createImageData(CELL, CELL);
    for (let y = 0; y < CELL; y++) {
      for (let x = 0; x < CELL; x++) {
        const d = Math.hypot(y + 0.5 - CELL / 2, x + 0.5 - CELL / 2);
        const dot = (Math.pow(Math.max(0, Math.min(1, CELL * 0.50 - d)), 0.8) + 0.07) * 1.5;
        const c = Math.max(0, Math.min(255, Math.round(dot * 0.5 * 255)));
        const i = (y * CELL + x) * 4;
        im.data[i] = im.data[i + 1] = im.data[i + 2] = c;
        im.data[i + 3] = 255;
      }
    }
    tg.putImageData(im, 0, 0);
    this.mask = this.ctx.createPattern(tile, 'repeat');

    // Half-res bloom buffer (exact s * 0.9 - 140 threshold)
    this.bw = Math.floor(W / 2);
    this.bh = Math.floor(H / 2);
    this.bloomCanvas = makeCanvas(this.bw, this.bh);
    this.bloomCtx = this.bloomCanvas.getContext('2d');
    this.bloomData = this.bloomCtx.createImageData(this.bw, this.bh);

    // 6 tiles of subtle film grain (normal(0, 4.0))
    const R = rng(7);
    this.grain = [];
    for (let k = 0; k < 6; k++) {
      const c = makeCanvas(256, 256);
      const gg = c.getContext('2d');
      const gim = gg.createImageData(256, 256);
      for (let i = 0; i < gim.data.length; i += 4) {
        const n = Math.max(0, Math.min(24, Math.round(Math.abs(randNormal(R) * 4.0))));
        gim.data[i] = gim.data[i + 1] = gim.data[i + 2] = n;
        gim.data[i + 3] = 255;
      }
      gg.putImageData(gim, 0, 0);
      this.grain.push(this.ctx.createPattern(c, 'repeat'));
    }
    this.frameNo = 0;
  }

  /** Present the current `this.buffer` (270×300) to the 1080×1200 dot-matrix canvas */
  present(rawRGBA = null) {
    const { ctx, canvas } = this;
    const cw = canvas.width, ch = canvas.height;

    if (rawRGBA) {
      this.imgData.data.set(rawRGBA);
      this.g.putImageData(this.imgData, 0, 0);
    }

    // 1. Crisp 4x upscale
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.buffer, 0, 0, cw, ch);

    // 2. Multiply by DOT * 0.5, then add to self -> exact min(255, s * DOT)
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = this.mask;
    ctx.fillRect(0, 0, cw, ch);

    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(canvas, 0, 0);

    // 3. Exact bloom: clip(s * 0.9 - 140, 0, 255) downsampled 2x2 then smoothly upscaled
    const src = rawRGBA || this.g.getImageData(0, 0, W, H).data;
    const bd = this.bloomData.data;
    const bw = this.bw, bh = this.bh;
    for (let y = 0; y < bh; y++) {
      const y2 = y * 2;
      const r0 = y2 * W * 4, r1 = (y2 + 1) * W * 4;
      for (let x = 0; x < bw; x++) {
        const x2 = x * 8;
        const p0 = r0 + x2, p1 = p0 + 4, p2 = r1 + x2, p3 = p2 + 4;
        const r = ((src[p0] + src[p1] + src[p2] + src[p3]) * 0.25) * 0.9 - 140;
        const g = ((src[p0 + 1] + src[p1 + 1] + src[p2 + 1] + src[p3 + 1]) * 0.25) * 0.9 - 140;
        const b = ((src[p0 + 2] + src[p1 + 2] + src[p2 + 2] + src[p3 + 2]) * 0.25) * 0.9 - 140;
        const di = (y * bw + x) * 4;
        bd[di] = r > 0 ? r : 0;
        bd[di + 1] = g > 0 ? g : 0;
        bd[di + 2] = b > 0 ? b : 0;
        bd[di + 3] = 255;
      }
    }
    this.bloomCtx.putImageData(this.bloomData, 0, 0);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 1.0;
    ctx.drawImage(this.bloomCanvas, 0, 0, cw, ch);

    // 4. Subtle film grain
    const f = this.frameNo++;
    const ox = (f * 37) & 255, oy = (f * 73) & 255;
    ctx.globalAlpha = 0.55;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.fillStyle = this.grain[f % 6];
    ctx.fillRect(-ox, -oy, cw, ch);
    ctx.restore();

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
