// State machine, transitions, synchronized musical clocks, hit-testing, and UI wiring.
import { W, H, SETTINGS, LETTER_CONTENT } from './config.js';
import { DotRenderer } from './renderer.js';
import { AudioEngine, TRAIN_MUSIC, ROOM_MUSIC } from './audio.js';
import { TrainScene, GLOBE_SCREEN } from './scenes/train.js';
import { RoomScene, ENVELOPE_SCREEN } from './scenes/room.js';
import { clamp, lerp, smooth, makeCanvas } from './util.js';

const $ = (id) => document.getElementById(id);
const canvas = $('screen'), stage = $('stage'), tip = $('tip');
const renderer = new DotRenderer(canvas);
const g = renderer.g;
const audio = new AudioEngine();
const train = new TrainScene();
const room = new RoomScene();

// Off-screen buffers for smooth zoom & snow-swirl transitions
const bufA = makeCanvas(W, H), gA = bufA.getContext('2d');
const bufB = makeCanvas(W, H), gB = bufB.getContext('2d');
const imgA = gA.createImageData(W, H);
const imgB = gB.createImageData(W, H);

// ── state ──
// 'train' -> 'zoom' -> 'swirl' -> 'room' ; 'fadeout' -> 'fadein' -> 'train'
let state = 'train';
let stateAt = performance.now();
let letterOpen = false;
let hover = null;

// Independent scene clocks
// Train loops every 30s; Room visual runs continuously while Room music loops seamlessly
let trainTime = 0.55;      // emerges from tunnel right as "Silent Night" begins
let roomVisualTime = 0.20; // continuous visual clock for Scene 3 (never resets awkwardly)
let roomMusicTime = 0.20;  // 30s looping music clock for Scene 3
let lastFrameMs = performance.now();

const setState = (s) => { state = s; stateAt = performance.now(); };

// ── letter modal ──
function fillLetter() {
  const L = LETTER_CONTENT;
  $('letterTitle').textContent = L.title;
  $('letterGreeting').textContent = L.greeting;
  $('letterClosing').textContent = L.closing || '';
  $('letterSignature').textContent = L.signature || '';
  const body = $('letterBody');
  body.textContent = '';
  for (const para of L.body) {
    if (!para) continue;
    const p = document.createElement('p');
    p.textContent = para;
    body.appendChild(p);
  }
}
fillLetter();

const overlay = $('letterOverlay');
function openLetter() {
  if (letterOpen) return;
  letterOpen = true;
  hover = null;
  updateTip();
  audio.rustle();
  overlay.hidden = false;
  overlay.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => requestAnimationFrame(() => overlay.classList.add('show')));
  $('foldBtn').focus({ preventScroll: true });
}
function closeLetter(silent) {
  if (!letterOpen) return;
  letterOpen = false;
  if (!silent) audio.rustle(true);
  overlay.classList.remove('show');
  overlay.setAttribute('aria-hidden', 'true');
  setTimeout(() => { if (!letterOpen) overlay.hidden = true; }, 500);
  canvas.focus({ preventScroll: true });
}
$('foldBtn').addEventListener('click', () => closeLetter());
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLetter(); });
overlay.addEventListener('pointerdown', (e) => { if (e.target === overlay) closeLetter(); });

// ── navigation ──
function startJourneyIn() {
  if (state !== 'train') return;
  audio.unlock();
  audio.chime();
  audio.whoosh((SETTINGS.ZOOM_MS + SETTINGS.SWIRL_MS) / 1000 * 0.9);
  hover = null;
  updateTip();
  // Ensure Scene 3 & its audio tines are ready before entering the transition
  room.ensureBaked();
  audio.prewarm(true);
  roomVisualTime = 0.20;
  roomMusicTime = 0.20;
  audio.syncClocks(trainTime, roomMusicTime, roomVisualTime);
  setState('zoom');
  $('backBtn').hidden = true;
}
function backToTrain() {
  if (state !== 'room' && !letterOpen) return;
  closeLetter(true);
  audio.rustle(true);
  audio.setScene('train');
  setState('fadeout');
  $('backBtn').hidden = true;
}
$('backBtn').addEventListener('click', backToTrain);

// ── input (mouse + touch, accurate at any viewport size) ──
function toLogical(e) {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
}
function targetAt(p, touch) {
  const pad = touch ? 10 : 2;
  if (state === 'train' && train.hit(p.x, p.y, pad)) return 'globe';
  if (state === 'room' && !letterOpen && room.hit(p.x, p.y, pad)) return 'envelope';
  return null;
}
const primary = () => (state === 'train' ? 'globe' : state === 'room' && !letterOpen ? 'envelope' : null);
function activate(target) {
  if (target === 'globe') startJourneyIn();
  else if (target === 'envelope') { audio.unlock(); openLetter(); }
}

canvas.addEventListener('pointermove', (e) => {
  const t = targetAt(toLogical(e), e.pointerType === 'touch');
  if (t !== hover) {
    hover = t;
    canvas.classList.toggle('pointer', !!t);
    updateTip();
  }
});
canvas.addEventListener('pointerleave', () => {
  hover = null;
  canvas.classList.remove('pointer');
  updateTip();
});
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  const t = targetAt(toLogical(e), e.pointerType === 'touch');
  if (t) { e.preventDefault(); activate(t); }
});
canvas.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); audio.unlock(); activate(primary()); }
});

// Unlock audio smoothly on the very first user gesture if autoplay was blocked
const unlockOnGesture = (e) => {
  if (e && e.target && muteBtn.contains(e.target)) return;
  if (!audio.running) audio.unlock();
};
addEventListener('pointerdown', unlockOnGesture, { capture: true });
addEventListener('click', unlockOnGesture, { capture: true });
addEventListener('keydown', unlockOnGesture, { capture: true });
addEventListener('touchstart', unlockOnGesture, { capture: true, passive: true });

// ── mute button ──
const muteBtn = $('muteBtn');
function paintMute() {
  muteBtn.textContent = audio.muted
    ? '♪ Sound: off'
    : audio.running
      ? '♪ Sound: on'
      : '♪ Sound: tap';
  muteBtn.setAttribute('aria-pressed', String(audio.muted));
}
audio.onMuteChange = paintMute;
audio.onStateChange = paintMute;
muteBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!audio.running) {
    audio.setMuted(false);
    audio.unlock();
  } else {
    audio.toggleMute();
  }
  paintMute();
});

// ── hover / idle tooltip (positioned directly BELOW each object) ──
let tipShown = null;
function updateTip() {
  const want = hover || ((performance.now() - stateAt > 4500 && !letterOpen) ? primary() : null);
  if (want === tipShown) return;
  tipShown = want;
  if (!want) { tip.classList.remove('on'); return; }
  const p = want === 'globe'
    ? { x: GLOBE_SCREEN.x, y: GLOBE_SCREEN.y + GLOBE_SCREEN.r * 1.65 + 4, s: SETTINGS.TOOLTIP_GLOBE }
    : { x: ENVELOPE_SCREEN.x, y: ENVELOPE_SCREEN.y + 14, s: SETTINGS.TOOLTIP_ENVELOPE };
  tip.textContent = p.s;
  const r = canvas.getBoundingClientRect(), sr = stage.getBoundingClientRect();
  const half = Math.max(tip.offsetWidth / 2 + 8, 56);
  const tipH = tip.offsetHeight || 28;
  const px = clamp((p.x / W) * r.width, half, Math.max(half, r.width - half));
  const py = clamp((p.y / H) * r.height, 8, Math.max(8, r.height - tipH - 8));
  tip.style.left = `${px + (r.left - sr.left)}px`;
  tip.style.top = `${py + (r.top - sr.top)}px`;
  tip.classList.add('on');
}

// ── transition helpers ──
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
function warmGlow(ctx, alpha, cx = W / 2, cy = H / 2) {
  if (alpha <= 0.005) return;
  const a = clamp(alpha, 0, 1);
  ctx.save();
  const maxR = Math.hypot(W, H) * (0.45 + 0.55 * a);
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR);
  grad.addColorStop(0.0, `rgba(255, 252, 232, ${(a * 0.98).toFixed(3)})`);
  grad.addColorStop(0.45, `rgba(255, 241, 196, ${(a * 0.92).toFixed(3)})`);
  grad.addColorStop(1.0, `rgba(255, 224, 152, ${(a * 0.78).toFixed(3)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

// ── main render step ──
function render(now, dt) {
  const age = now - stateAt;
  train.hover = hover === 'globe';
  room.hover = hover === 'envelope';

  // Advance active scene clocks
  if (state === 'train' || state === 'zoom' || state === 'fadein') {
    if (audio.running && state === 'train') {
      trainTime = audio.getTrainTime();
    } else {
      trainTime = (trainTime + dt) % TRAIN_MUSIC.LOOP;
    }
  }
  if (state === 'room' || state === 'swirl' || state === 'fadeout') {
    roomVisualTime += dt;
    if (audio.running) {
      roomMusicTime = audio.getRoomMusicTime();
    } else {
      roomMusicTime = (roomMusicTime + dt) % ROOM_MUSIC.LOOP;
    }
  }
  audio.syncClocks(trainTime, roomMusicTime, roomVisualTime);

  if (state === 'train') {
    const rgba = train.renderFrame(trainTime);
    renderer.present(rgba);
    return;
  }
  if (state === 'room') {
    const rgba = room.renderFrame(roomVisualTime, roomMusicTime);
    renderer.present(rgba);
    return;
  }

  // Transitions compose into `g` (renderer.buffer) and present through the dot-matrix pipeline
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;

  if (state === 'zoom') {
    const p = clamp(age / SETTINGS.ZOOM_MS), e = ease(p);
    const SMAX = W / (2 * GLOBE_SCREEN.r);
    const s = Math.exp(Math.log(SMAX) * e);
    const px = lerp(GLOBE_SCREEN.x, W / 2, e), py = lerp(GLOBE_SCREEN.y, H / 2, e);

    imgA.data.set(train.renderFrame(trainTime));
    gA.putImageData(imgA, 0, 0);

    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    g.imageSmoothingEnabled = true;
    g.save();
    g.translate(px, py);
    g.scale(s, s);
    g.translate(-GLOBE_SCREEN.x, -GLOBE_SCREEN.y);
    g.drawImage(bufA, 0, 0);
    g.restore();

    const ra = smooth(0.30, 0.72, p);
    if (ra > 0) {
      imgB.data.set(room.renderFrame(13.5, 13.5)); // warm cozy glimpse inside the glass dome
      gB.putImageData(imgB, 0, 0);
      const k = (2 * GLOBE_SCREEN.r * s) / W;
      const R = GLOBE_SCREEN.r * s * (1 + smooth(0.8, 1, p) * 1.2);
      g.save();
      g.beginPath(); g.arc(px, py, R, 0, 6.2832); g.clip();
      g.globalAlpha = ra;
      g.translate(px, py); g.scale(k, k); g.translate(-W / 2, -H / 2);
      g.drawImage(bufB, 0, 0);
      g.restore();
      g.globalAlpha = 1;
    }
    g.imageSmoothingEnabled = false;
    const w = smooth(0.42, 1.0, p);
    warmGlow(g, Math.pow(w, 1.25), px, py);
    if (p >= 1) {
      setState('swirl');
      audio.setScene('room');
      $('backBtn').hidden = false;
    }
  } else if (state === 'swirl') {
    const p = clamp(age / SETTINGS.SWIRL_MS);
    imgB.data.set(room.renderFrame(roomVisualTime, roomMusicTime));
    g.putImageData(imgB, 0, 0);
    warmGlow(g, Math.pow(1 - smooth(0, 1, p), 1.6), W / 2, H / 2);
    if (p >= 1) setState('room');
  } else if (state === 'fadeout') {
    const p = clamp(age / 600);
    imgB.data.set(room.renderFrame(roomVisualTime, roomMusicTime));
    g.putImageData(imgB, 0, 0);
    g.fillStyle = `rgba(0,0,0,${p})`;
    g.fillRect(0, 0, W, H);
    if (p >= 1) setState('fadein');
  } else if (state === 'fadein') {
    const p = clamp(age / 900);
    imgA.data.set(train.renderFrame(trainTime));
    g.putImageData(imgA, 0, 0);
    g.fillStyle = `rgba(0,0,0,${1 - p})`;
    g.fillRect(0, 0, W, H);
    if (p >= 1) setState('train');
  }

  renderer.present();
}

// ── periodic tooltip check ──
let lastTipCheck = 0;
function checkTip(now) {
  if (now - lastTipCheck < 220) return;
  lastTipCheck = now;
  updateTip();
}

// ── URL params for quick preview/testing (?scene=room&t=14) ──
const qs = new URLSearchParams(location.search);
if (qs.get('scene') === 'room') {
  state = 'room';
  $('backBtn').hidden = false;
  const t = qs.has('t') ? (parseFloat(qs.get('t')) || 13.5) : 13.5;
  roomVisualTime = t;
  roomMusicTime = t % ROOM_MUSIC.LOOP;
  audio.scene = 'room';
} else if (qs.has('t')) {
  trainTime = parseFloat(qs.get('t')) || 0.55;
}

// Sync initial clocks and attempt automatic audio startup right away
audio.syncClocks(trainTime, roomMusicTime, roomVisualTime);
audio.start();
paintMute();

// Pre-bake active scene on first frame
const STEP = 1000 / SETTINGS.FPS - 3;
let lastDraw = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (now - lastDraw < STEP) return;
  const dt = Math.min((now - lastFrameMs) / 1000, 0.1);
  lastFrameMs = now;
  lastDraw = now;
  render(now, dt);
  checkTip(now);
}
addEventListener('resize', () => { tipShown = null; updateTip(); });
requestAnimationFrame(frame);
