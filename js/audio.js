// Exact musical clocks and Web Audio API synthesizers ported from
// 032-night-train/film/music.py and 030-christmas-eve/film/music.py.
import { SETTINGS } from './config.js';
import { clamp, smooth, rng } from './util.js';

const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function hz(name) {
  const step = STEPS[name[0]];
  let sharps = 0;
  for (let i = 1; i < name.length - 1; i++) if (name[i] === '#') sharps++;
  const oct = parseInt(name[name.length - 1], 10);
  const semis = step + sharps + 12 * (oct - 4) - 9;
  return 440.0 * Math.pow(2, semis / 12);
}

function interp1(x, xs, ys) {
  if (x <= xs[0]) return ys[0];
  const last = xs.length - 1;
  if (x >= xs[last]) return ys[last];
  let lo = 0, hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid; else hi = mid;
  }
  const f = (x - xs[lo]) / (xs[hi] - xs[lo] || 1);
  return ys[lo] + (ys[hi] - ys[lo]) * f;
}

// ═══════════════════════════════════════════════════════════════
//  SCENE 1 CLOCK — 032-night-train/film/music.py ("Silent Night")
// ═══════════════════════════════════════════════════════════════
export const TRAIN_MUSIC = (() => {
  const LOOP = 30.0, B0 = 0.33, T0 = 0.50, BARS = 26;
  const SLOW0 = 36, SLOW1 = 48, TUN0 = 72, TUN1 = 78;
  const V0 = 17.0, V1 = 3.0, NLIGHTS = 28;

  const TUNE =
    'G5:1.5 A5:.5 G5:1 | E5:3 | G5:1.5 A5:.5 G5:1 | E5:3 | ' +
    'D6:2 D6:1 | B5:3 | C6:2 C6:1 | G5:3 | ' +
    'A5:2 A5:1 | C6:1.5 B5:.5 A5:1 | G5:1.5 A5:.5 G5:1 | E5:3 | ' +
    'A5:2 A5:1 | C6:1.5 B5:.5 A5:1 | G5:1.5 A5:.5 G5:1 | E5:3 | ' +
    'D6:2 D6:1 | F6:1.5 D6:.5 B5:1 | C6:3 | E6:3 | ' +
    'C6:1 G5:1 E5:1 | G5:1.5 F5:.5 D5:1 | C5:3';
  const PARTS = ['fields', 'village', 'crossing', 'slowing', 'town', 'lights'];
  const CHORDS = [
    'C4 G4 E5', 'C4 E4 G4', 'C4 G4 E5', 'C4 E4 G4', 'G3 D4 B4', 'G3 F4 B4', 'C4 G4 E5', 'C4 E4 G4',
    'F3 C4 A4', 'F3 A4 C5', 'C4 G4 E5', 'C4 E4 G4', 'F3 C4 A4', 'F3 A4 C5', 'C4 G4 E5', 'C4 E4 G4',
    'G3 D4 B4', 'G3 F4 B4', 'C4 G4 E5', 'A3 E4 C5', 'C4 G4 E5', 'G3 F4 B4', 'C4 G4 E5', 'C4 G4 E5',
  ];
  const FILL = { C: ['E6', 'G6', 'C7', 'G6'], G: ['D6', 'F6', 'B6', 'G6'] };

  // Tempo map
  const N = BARS * 3 * 48;
  const bump = new Float64Array(N);
  let bumpSum = 0;
  for (let i = 0; i < N; i++) {
    const b = (i + 0.5) / 48;
    const v = smooth(SLOW0, SLOW1, b) - smooth(TUN0, TUN1, b);
    bump[i] = v;
    bumpSum += v;
  }
  const B1 = B0 + (LOOP - BARS * 3 * B0) / (bumpSum / 48);
  const WHEN_B = new Float64Array(N + 1);
  const WHEN_T = new Float64Array(N + 1);
  let acc = 0;
  for (let i = 0; i < N; i++) {
    acc += (B0 + (B1 - B0) * bump[i]) / 48;
    WHEN_B[i + 1] = (i + 1) / 48;
    WHEN_T[i + 1] = acc;
  }

  function when(beat) {
    return T0 + interp1(beat, WHEN_B, WHEN_T);
  }
  function beatAt(t) {
    let dt = (t - T0) % LOOP;
    if (dt < 0) dt += LOOP;
    return interp1(dt, WHEN_T, WHEN_B);
  }

  const MELODY = [];
  let beat = 0;
  const barStrs = TUNE.split('|');
  for (let bar = 0; bar < barStrs.length; bar++) {
    const toks = barStrs[bar].trim().split(/\s+/);
    for (const tok of toks) {
      const [name, nStr] = tok.split(':');
      const n = parseFloat(nStr);
      MELODY.push([when(beat), n, name, PARTS[Math.floor(bar / 4)], beat]);
      beat += n;
    }
  }

  const T_SLOW = when(36);
  const T_TOWN = when(48);
  const T_LIGHTS = when(60);
  const T_LAST = when(66);
  const T_BELL = when(30);
  const T_DARK = when(72) + 0.30;

  function speed(t) {
    let u = t % LOOP;
    if (u < 0) u += LOOP;
    return V1 + (V0 - V1) * (1 - smooth(T_SLOW, T_SLOW + 6.0, u) + smooth(T_DARK + 0.1, LOOP, u));
  }
  function tunnel(t) {
    let u = t % LOOP;
    if (u < 0) u += LOOP;
    return smooth(T_DARK, T_DARK + 0.5, u) + 1 - smooth(0.10, 0.45, u);
  }
  function bellLevel(t) {
    const d = (t - T_BELL) * V0 / 20.0;
    return 1 / (1 + d * d);
  }

  const BELLS = [];
  for (let b = 22; b < 40; b++) BELLS.push(when(b));

  // Last phrase sparkle
  const tuneMap = new Map();
  for (const m of MELODY) tuneMap.set(m[4], m[2]);
  const SPARKLE = [];
  let fk = 0;
  for (let q = 0; q < 18; q++) {
    const bt = 60 + q / 2;
    if (tuneMap.has(bt)) {
      SPARKLE.push([when(bt), tuneMap.get(bt), 0.0]);
    } else {
      const arr = bt >= 63 && bt < 66 ? FILL.G : FILL.C;
      SPARKLE.push([when(bt), arr[fk % 4], 0.30]);
      fk++;
    }
  }
  const run = ['C5', 'E5', 'G5', 'C6', 'E6', 'G6', 'C7', 'E7', 'G7', 'C8'];
  for (let i = 0; i < run.length; i++) {
    SPARKLE.push([when(69) + 0.062 * i, run[i], 0.34 - 0.012 * i]);
  }
  const FAIRY = SPARKLE.map((s) => s[0]);

  function swell(bt) {
    return 1 + 0.30 * (smooth(40, 49, bt) - smooth(57, 62, bt));
  }

  // Full comb score
  const SCORE = [];
  for (const [t, , name, part, bt] of MELODY) {
    SCORE.push({ t, name, vel: 0.92 * swell(bt) });
    if (part === 'town') {
      const octDown = name.slice(0, -1) + (parseInt(name.slice(-1), 10) - 1);
      SCORE.push({ t: t + 0.012, name: octDown, vel: 0.42 });
    }
  }
  for (let bar = 0; bar < CHORDS.length; bar++) {
    const b0 = 3 * bar;
    const [low, mid, top] = CHORDS[bar].split(' ');
    SCORE.push({ t: when(b0), name: low, vel: 0.50 * swell(b0) });
    if (bar === 23) continue;
    if (bar >= 16 && bar < 20) {
      const seq = [mid, top, mid, top, mid];
      for (let k = 0; k < seq.length; k++) SCORE.push({ t: when(b0 + 0.5 + 0.5 * k), name: seq[k], vel: 0.24 });
    } else if ([1, 3, 5, 7, 11, 15].includes(bar)) {
      const midUp = mid.slice(0, -1) + (parseInt(mid.slice(-1), 10) + 1);
      const seq = [mid, top, midUp, top];
      for (let k = 0; k < seq.length; k++) SCORE.push({ t: when(b0 + 0.5 + 0.5 * k), name: seq[k], vel: 0.22 });
    } else {
      SCORE.push({ t: when(b0 + 1), name: mid, vel: 0.25 });
      SCORE.push({ t: when(b0 + 2), name: top, vel: 0.25 });
    }
  }
  for (const [t, name, vel] of SPARKLE) {
    if (vel > 0) SCORE.push({ t, name, vel });
  }
  SCORE.sort((a, b) => a.t - b.t);

  // Wheel knock events for the 30s loop
  const WHEELS = [];
  const PAT = [
    [[0.0, 150, 0.50, 1.0], [0.34, 112, 0.32, 0.72]],
    [[0.0, 142, 0.40, 0.62], [0.34, 108, 0.26, 0.46]],
    [[0.0, 132, 0.30, 0.34]],
  ];
  for (let b = 0; b < BARS * 3; b++) {
    for (const [off, f, clack, vel] of PAT[b % 3]) {
      const t = when(b + off);
      if (t < LOOP) {
        const v = speed(t);
        WHEELS.push({ t, f, clack, vel: vel * (0.72 + 0.28 * v / V0), tun: tunnel(t) });
      }
    }
  }
  WHEELS.sort((a, b) => a.t - b.t);

  return {
    LOOP, B0, B1, T0, BARS, V0, V1, NLIGHTS, CHORDS,
    when, beatAt, speed, tunnel, bellLevel,
    MELODY, T_SLOW, T_TOWN, T_LIGHTS, T_LAST, T_BELL, T_DARK,
    BELLS, SPARKLE, FAIRY, SCORE, WHEELS,
  };
})();

// ═══════════════════════════════════════════════════════════════
//  SCENE 3 CLOCK — 030-christmas-eve/film/music.py ("We Wish You...")
// ═══════════════════════════════════════════════════════════════
export const ROOM_MUSIC = (() => {
  const LOOP = 30.0, BEAT = 0.44, T0 = 0.90, SLOW_FROM = 49, SLOW = 0.035;
  const VERSE =
    'D5:1 | G5:1 G5:.5 A5:.5 G5:.5 F#5:.5 | E5:1 C5:1 E5:1 | A5:1 A5:.5 B5:.5 A5:.5 G5:.5 | F#5:1 D5:1 F#5:1 | ' +
    'B5:1 B5:.5 C6:.5 B5:.5 A5:.5 | G5:1 E5:1 D5:.5 D5:.5 | E5:1 A5:1 F#5:1 | G5:2';
  const CHORUS =
    'D5:1 | G5:1 G5:1 G5:1 | F#5:2 F#5:1 | G5:1 F#5:1 E5:1 | D5:2 A5:1 | ' +
    'B5:1 A5:1 G5:1 | D6:1 D5:1 D5:.5 D5:.5 | E5:1 A5:1 F#5:1 | G5:2';
  const CODA =
    'F#5:1 | B5:1 B5:.5 C6:.5 B5:.5 A5:.5 | G5:1 E5:1 D5:.5 D5:.5 | E5:1 A5:1 F#5:1 | G5:3';
  const CHORDS = [
    'G3 D4 B4', 'C4 E4 G4', 'A3 C#4 G4', 'D4 F#4 A4', 'B3 D#4 A4', 'E4 G4 B4', 'C4 D4 A4', 'G3 D4 B4',
    'G3 D4 B4', 'D4 F#4 A4', 'E4 G4 B4', 'D4 F#4 C5', 'G3 D4 B4', 'D4 F#4 A4', 'C4 D4 A4', 'G3 D4 B4',
    'B3 D#4 A4', 'E4 G4 B4', 'C4 D4 A4', 'G3 D4 B4',
  ];

  function when(beat) {
    const over = Math.max(beat - SLOW_FROM, 0.0);
    return T0 + BEAT * (beat + SLOW * over * over);
  }

  const MELODY = [];
  let beat = 0;
  for (const [part, tune] of [['verse', VERSE], ['chorus', CHORUS], ['coda', CODA]]) {
    for (const tok of tune.replace(/\|/g, ' ').trim().split(/\s+/)) {
      const [name, nStr] = tok.split(':');
      const n = parseFloat(nStr);
      MELODY.push([when(beat), n, name, part]);
      beat += n;
    }
  }
  const verseNotes = MELODY.filter((m) => m[3] === 'verse');
  const codaNotes = MELODY.filter((m) => m[3] === 'coda');
  const T_STAR = verseNotes[verseNotes.length - 1][0];
  const T_CODA = codaNotes[0][0];
  const T_LAST = MELODY[MELODY.length - 1][0];

  function fireLevel(t) {
    const up = clamp((t - T_STAR - 0.25) / 0.9, 0, 1);
    const roar = 1 + 0.9 * Math.exp(-Math.max(t - T_STAR - 1.1, 0) / 0.9);
    return up * up * (3 - 2 * up) * roar;
  }

  // Full comb score
  const SCORE = MELODY.map(([t, , name, part]) => ({ t, name, vel: part !== 'coda' ? 1.0 : 0.9 }));
  for (let bar = 0; bar < CHORDS.length; bar++) {
    const b0 = 1 + 3 * bar + (bar >= 8 ? 1 : 0) + (bar >= 16 ? 1 : 0);
    const [low, mid, top] = CHORDS[bar].split(' ');
    const last = bar === CHORDS.length - 1;
    SCORE.push({ t: when(b0), name: low, vel: 0.55 });
    if (bar === 7 || bar === 15 || last) {
      const seq = last ? [mid, 'G4', top, 'D5', 'G5', 'B5'] : [mid, 'G4', top, 'D5'];
      for (let k = 0; k < seq.length; k++) {
        const tt = last ? when(b0) + 0.16 * (k + 1) : when(b0 + 0.5 + 0.5 * k);
        SCORE.push({ t: tt, name: seq[k], vel: 0.30 });
      }
    } else if (bar === 6 || bar === 14 || bar === 18) {
      SCORE.push({ t: when(b0 + 1), name: mid, vel: 0.42 });
      SCORE.push({ t: when(b0 + 2), name: top, vel: 0.26 });
    } else {
      SCORE.push({ t: when(b0 + 1), name: mid, vel: 0.26 });
      SCORE.push({ t: when(b0 + 2), name: top, vel: 0.26 });
    }
  }
  const starRun = ['B5', 'D6', 'G6', 'B6', 'D7', 'G7'];
  for (let k = 0; k < starRun.length; k++) {
    SCORE.push({ t: T_STAR + 0.05 + 0.055 * k, name: starRun[k], vel: 0.20 - 0.015 * k });
  }
  SCORE.sort((a, b) => a.t - b.t);

  return { LOOP, BEAT, T0, MELODY, T_STAR, T_CODA, T_LAST, when, fireLevel, SCORE };
})();

// ═══════════════════════════════════════════════════════════════
//  WEB AUDIO API ENGINE — Gapless WAV playback (train.wav / room.wav) + UI SFX
// ═══════════════════════════════════════════════════════════════
const TRAIN_AUDIO_URL = new URL('./train.wav', import.meta.url).href;
const ROOM_AUDIO_URL = new URL('./room.wav', import.meta.url).href;

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = SETTINGS.START_MUTED;
    this.scene = 'train';
    this.onMuteChange = () => {};
    this.onStateChange = () => {};

    this._trainClock = 0.55;
    this._roomClock = 0.20;
    this._roomVisualTime = 0.20;

    // Web Audio decoded buffer state (gapless looping)
    this._buffers = { train: null, room: null };
    this._sources = { train: null, room: null };
    this._anchors = { train: null, room: null };
    this._loading = false;
    this._useHtmlFallback = false;

    // HTMLAudioElement fallback (e.g. if opened via file:// where fetch is blocked)
    this._htmlAudio = { train: null, room: null };
    this._fadeTimer = null;
  }

  get started() {
    return !!this.ctx || this._useHtmlFallback;
  }

  get running() {
    if (this._useHtmlFallback) {
      const a = this._htmlAudio[this.scene];
      return !!a && !a.paused;
    }
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** Sync fallback visual clocks */
  syncClocks(trainT, roomMusicT, roomVisualT = roomMusicT) {
    this._trainClock = ((trainT % TRAIN_MUSIC.LOOP) + TRAIN_MUSIC.LOOP) % TRAIN_MUSIC.LOOP;
    this._roomClock = ((roomMusicT % ROOM_MUSIC.LOOP) + ROOM_MUSIC.LOOP) % ROOM_MUSIC.LOOP;
    this._roomVisualTime = roomVisualT;
  }

  /** Sample-accurate train music time (0..LOOP) when audio is running */
  getTrainTime() {
    if (this._useHtmlFallback) {
      const a = this._htmlAudio.train;
      if (a && !a.paused && Number.isFinite(a.currentTime)) {
        return ((a.currentTime % TRAIN_MUSIC.LOOP) + TRAIN_MUSIC.LOOP) % TRAIN_MUSIC.LOOP;
      }
      return this._trainClock;
    }
    if (this.running && this._anchors.train !== null) {
      const dur = this._buffers.train ? this._buffers.train.duration : TRAIN_MUSIC.LOOP;
      const t = (this.ctx.currentTime - this._anchors.train) % dur;
      return ((t % TRAIN_MUSIC.LOOP) + TRAIN_MUSIC.LOOP) % TRAIN_MUSIC.LOOP;
    }
    return this._trainClock;
  }

  /** Sample-accurate room music time (0..LOOP) when audio is running */
  getRoomMusicTime() {
    if (this._useHtmlFallback) {
      const a = this._htmlAudio.room;
      if (a && !a.paused && Number.isFinite(a.currentTime)) {
        return ((a.currentTime % ROOM_MUSIC.LOOP) + ROOM_MUSIC.LOOP) % ROOM_MUSIC.LOOP;
      }
      return this._roomClock;
    }
    if (this.running && this._anchors.room !== null) {
      const dur = this._buffers.room ? this._buffers.room.duration : ROOM_MUSIC.LOOP;
      const t = (this.ctx.currentTime - this._anchors.room) % dur;
      return ((t % ROOM_MUSIC.LOOP) + ROOM_MUSIC.LOOP) % ROOM_MUSIC.LOOP;
    }
    return this._roomClock;
  }

  prewarm() {
    // Buffers are preloaded automatically in start()
  }

  unlock() {
    if (!this.ctx && !this._useHtmlFallback) {
      this.start();
      return;
    }
    if (this._useHtmlFallback) {
      this._playHtmlFallback();
      return;
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().then(() => {
        this._ensureTrackPlaying(this.scene);
        this.onStateChange();
      }).catch(() => {});
    } else if (this.ctx && this.ctx.state === 'running') {
      this._ensureTrackPlaying(this.scene);
    }
  }

  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().then(() => {
          this._ensureTrackPlaying(this.scene);
          this.onStateChange();
        }).catch(() => {});
      }
      return;
    }

    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) {
      this._initHtmlFallback();
      return;
    }

    const c = (this.ctx = new AC());
    const sr = c.sampleRate;

    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : SETTINGS.MASTER_VOLUME;

    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -4;
    comp.knee.value = 10;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.14;
    this.master.connect(comp);
    comp.connect(c.destination);

    // Short noise buffer for subtle UI transition SFX (chime/whoosh/rustle)
    const R = rng(1224);
    this.noise = c.createBuffer(1, sr * 2, sr);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = R() * 2 - 1;

    this.bus = {
      train: c.createGain(),
      room: c.createGain(),
      fx: c.createGain(),
    };
    this.bus.train.gain.value = this.scene === 'train' ? 1 : 0;
    this.bus.room.gain.value = this.scene === 'room' ? 1 : 0;
    this.bus.fx.gain.value = 0.9;
    this.bus.train.connect(this.master);
    this.bus.room.connect(this.master);
    this.bus.fx.connect(this.master);

    c.onstatechange = () => {
      if (c.state === 'running') {
        this._ensureTrackPlaying(this.scene);
      }
      this.onStateChange();
    };

    // Attempt immediate autoplay right as the app opens
    if (c.state === 'suspended') {
      c.resume().then(() => {
        this._ensureTrackPlaying(this.scene);
        this.onStateChange();
      }).catch(() => {});
    }

    // Load & decode both WAV files for gapless Web Audio looping
    this._loadWavTracks();
  }

  async _loadWavTracks() {
    if (this._loading || !this.ctx) return;
    this._loading = true;
    const loadOne = async (key, url) => {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(resp.status);
      const arr = await resp.arrayBuffer();
      this._buffers[key] = await this.ctx.decodeAudioData(arr);
      if (this.scene === key) {
        this._ensureTrackPlaying(key);
        this.onStateChange();
      }
    };
    // Prioritize active scene track so playback starts as fast as possible on page load
    const first = this.scene === 'room' ? ['room', ROOM_AUDIO_URL] : ['train', TRAIN_AUDIO_URL];
    const second = this.scene === 'room' ? ['train', TRAIN_AUDIO_URL] : ['room', ROOM_AUDIO_URL];
    try {
      await Promise.all([loadOne(first[0], first[1]), loadOne(second[0], second[1])]);
    } catch {
      // Fallback to native <audio> elements (e.g. file:// protocol)
      this._initHtmlFallback();
    }
  }

  _ensureTrackPlaying(name) {
    if (this._useHtmlFallback) {
      this._playHtmlFallback();
      return;
    }
    const c = this.ctx;
    const buf = this._buffers[name];
    if (!c || c.state !== 'running' || !buf || this._sources[name]) return;

    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = buf.duration;

    // Gentle 45ms fade-in to prevent any click/pop on start or unlock
    const env = c.createGain();
    const now = c.currentTime;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(1.0, now + 0.045);
    src.connect(env);
    env.connect(this.bus[name]);

    const offset = (name === 'train' ? this._trainClock : this._roomClock) % buf.duration;
    src.start(now, offset);
    this._sources[name] = src;
    this._anchors[name] = now - offset;
  }

  _stopTrack(name) {
    const src = this._sources[name];
    if (src) {
      try { src.stop(); } catch {}
      try { src.disconnect(); } catch {}
      this._sources[name] = null;
      this._anchors[name] = null;
    }
  }

  _initHtmlFallback() {
    if (this._useHtmlFallback) return;
    this._useHtmlFallback = true;
    for (const [key, url] of [['train', TRAIN_AUDIO_URL], ['room', ROOM_AUDIO_URL]]) {
      const el = new Audio(url);
      el.loop = true;
      el.preload = 'auto';
      el.volume = (this.scene === key && !this.muted) ? SETTINGS.MASTER_VOLUME : 0;
      el.addEventListener('play', () => this.onStateChange());
      el.addEventListener('pause', () => this.onStateChange());
      this._htmlAudio[key] = el;
    }
    this._playHtmlFallback();
  }

  _playHtmlFallback() {
    const active = this._htmlAudio[this.scene];
    const otherKey = this.scene === 'train' ? 'room' : 'train';
    const other = this._htmlAudio[otherKey];
    if (other) {
      other.volume = 0;
      other.pause();
    }
    if (active) {
      active.volume = this.muted ? 0 : SETTINGS.MASTER_VOLUME;
      active.play().then(() => this.onStateChange()).catch(() => {});
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this._useHtmlFallback) {
      const a = this._htmlAudio[this.scene];
      if (a) a.volume = m ? 0 : SETTINGS.MASTER_VOLUME;
    } else if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(m ? 0 : SETTINGS.MASTER_VOLUME, this.ctx.currentTime, 0.04);
    }
    this.onMuteChange(m);
  }

  toggleMute() {
    this.setMuted(!this.muted);
  }

  setScene(name, instant = false) {
    const prev = this.scene;
    this.scene = name;

    if (this._useHtmlFallback) {
      const nextEl = this._htmlAudio[name];
      const prevEl = this._htmlAudio[prev];
      if (nextEl && name !== prev) {
        nextEl.currentTime = name === 'room' ? 0 : (this._trainClock % TRAIN_MUSIC.LOOP);
      }
      if (prevEl && prev !== name) {
        prevEl.volume = 0;
        prevEl.pause();
      }
      if (nextEl) {
        nextEl.volume = this.muted ? 0 : SETTINGS.MASTER_VOLUME;
        nextEl.play().then(() => this.onStateChange()).catch(() => {});
      }
      return;
    }

    if (!this.ctx || !this.bus) return;
    const c = this.ctx;
    const t = c.currentTime;
    const tc = instant ? 0.01 : 0.45;

    if (name !== prev) {
      // Restart room music cleanly from the beginning when entering the snow globe
      if (name === 'room') {
        this._stopTrack('room');
        this._roomClock = 0.0;
      }
      this._ensureTrackPlaying(name);
    } else {
      this._ensureTrackPlaying(name);
    }

    const isTrain = name === 'train';
    this.bus.train.gain.setTargetAtTime(isTrain ? 1 : 0, t, tc);
    this.bus.room.gain.setTargetAtTime(isTrain ? 0 : 1, t, tc);

    // Stop the faded-out track after crossfade completes to save CPU
    if (name !== prev) {
      const fadedOut = prev;
      clearTimeout(this._fadeTimer);
      this._fadeTimer = setTimeout(() => {
        if (this.scene !== fadedOut) this._stopTrack(fadedOut);
      }, instant ? 50 : 1600);
    }
  }

  // ── UI & transition one-shots ──
  _glass(f, t, vol = 0.12, len = 1.6) {
    if (!this.ctx || !this.bus) return;
    const c = this.ctx;
    for (const [m, v] of [[1, 1], [2.76, 0.4], [5.4, 0.18]]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * m;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len / Math.pow(m, 0.3));
      o.connect(g); g.connect(this.bus.fx); o.start(t); o.stop(t + len + 0.1);
    }
  }

  chime() {
    if (!this.ctx || !this.bus) return;
    const t = this.ctx.currentTime + 0.02;
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => this._glass(f, t + i * 0.09, 0.12, 2.2));
  }

  whoosh(dur = 2.2) {
    if (!this.ctx || !this.bus) return;
    const c = this.ctx, t = c.currentTime + 0.05;
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
    f.frequency.setValueAtTime(250, t);
    f.frequency.exponentialRampToValueAtTime(3200, t + dur * 0.55);
    f.frequency.exponentialRampToValueAtTime(700, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.24, t + dur * 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.bus.fx);
    s.start(t); s.stop(t + dur + 0.1);
    for (let i = 0; i < 7; i++) this._glass(2000 + Math.random() * 2800, t + dur * 0.5 + i * 0.12, 0.035, 0.9);
  }

  rustle(soft = false) {
    if (!this.ctx || !this.bus) return;
    const c = this.ctx, t0 = c.currentTime + 0.01;
    for (let i = 0; i < 7; i++) {
      const t = t0 + i * 0.05 + Math.random() * 0.04;
      const s = c.createBufferSource(); s.buffer = this.noise;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2500 + Math.random() * 3000; f.Q.value = 0.6;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.1 + Math.random() * 0.08, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      s.connect(f); f.connect(g); g.connect(this.bus.fx); s.start(t, Math.random(), 0.1);
    }
    if (!soft) { this._glass(1318.5, t0 + 0.3, 0.1, 1.6); this._glass(1760, t0 + 0.42, 0.09, 1.8); }
  }
}
