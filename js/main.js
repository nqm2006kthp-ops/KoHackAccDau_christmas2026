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

// ── multi-letter storage & modal ──
const LETTERS_STORAGE_KEY = 'christmas-night-journey:letters:v1';

function loadUserLetters() {
  try {
    const raw = localStorage.getItem(LETTERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item === 'object' && typeof item.title === 'string');
  } catch {
    return [];
  }
}

function saveUserLetters(list) {
  try {
    localStorage.setItem(LETTERS_STORAGE_KEY, JSON.stringify(list));
  } catch {}
}

let userLetters = loadUserLetters();
// Letter 1 is always the original read-only letter from config.js; Letter 2+ are user letters
const getAllLetters = () => [
  { ...LETTER_CONTENT, readOnly: true },
  ...userLetters.map((l) => ({ ...l, readOnly: false })),
];

let activeLetterIndex = 0; // 0 = Letter 1 (read-only), >= 1 = userLetters[index - 1]
let editingUserIndex = null; // null = creating new letter, >= 0 = editing userLetters[editingUserIndex]
let returnToReaderAfterForm = false;

const overlay = $('letterOverlay');
const listView = $('letterListView');
const readView = $('letterReadView');
const formView = $('letterFormView');
const letterListEl = $('letterList');

function showLetterView(view) {
  listView.hidden = view !== 'list';
  readView.hidden = view !== 'read';
  formView.hidden = view !== 'form';
}

function renderLetterList() {
  const all = getAllLetters();
  letterListEl.textContent = '';

  all.forEach((letter, idx) => {
    const num = idx + 1;
    const card = document.createElement('div');
    card.className = 'letter-card';
    card.setAttribute('role', 'listitem');

    const mainBtn = document.createElement('button');
    mainBtn.type = 'button';
    mainBtn.className = 'letter-card-main';
    mainBtn.addEventListener('click', () => openLetterByIndex(idx));

    const label = document.createElement('span');
    label.className = 'letter-card-label';
    label.textContent = `Letter ${num}`;

    const title = document.createElement('span');
    title.className = 'letter-card-title';
    title.textContent = letter.title || `Letter ${num}`;

    mainBtn.appendChild(label);
    mainBtn.appendChild(title);
    card.appendChild(mainBtn);

    // Letter 1 is strictly read-only; Letter 2+ support Edit & Delete
    if (!letter.readOnly) {
      const actions = document.createElement('div');
      actions.className = 'letter-card-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'card-act';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openLetterForm(idx - 1, false);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'card-act danger';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteUserLetter(idx - 1);
      });

      actions.appendChild(editBtn);
      actions.appendChild(delBtn);
      card.appendChild(actions);
    }

    letterListEl.appendChild(card);
  });
}

function fillLetter(letter) {
  $('letterTitle').textContent = letter.title || '';
  $('letterGreeting').textContent = letter.greeting || '';
  $('letterClosing').textContent = letter.closing || '';
  $('letterSignature').textContent = letter.signature || '';
  const body = $('letterBody');
  body.textContent = '';
  const paras = Array.isArray(letter.body) ? letter.body : [];
  for (const para of paras) {
    if (!para) continue;
    const p = document.createElement('p');
    p.textContent = para;
    body.appendChild(p);
  }
  $('letterScroll').scrollTop = 0;
  // Enforce read-only permission for Letter 1
  $('editLetterBtn').hidden = !!letter.readOnly;
  $('deleteLetterBtn').hidden = !!letter.readOnly;
}

function openLetterByIndex(idx) {
  const all = getAllLetters();
  const safeIdx = clamp(idx, 0, all.length - 1);
  activeLetterIndex = safeIdx;
  fillLetter(all[safeIdx]);
  showLetterView('read');
  audio.rustle();
  $('foldBtn').focus({ preventScroll: true });
}

function openLetterForm(userIdx = null, fromReader = false) {
  editingUserIndex = userIdx;
  returnToReaderAfterForm = fromReader;
  const isEdit = userIdx !== null && userLetters[userIdx];
  $('letterFormHeading').textContent = isEdit ? `Edit Letter ${userIdx + 2}` : `New Letter (Letter ${userLetters.length + 2})`;
  if (isEdit) {
    const l = userLetters[userIdx];
    $('inputTitle').value = l.title || '';
    $('inputGreeting').value = l.greeting || '';
    $('inputBody').value = Array.isArray(l.body) ? l.body.join('\n\n') : '';
    $('inputClosing').value = l.closing || '';
    $('inputSignature').value = l.signature || '';
  } else {
    $('inputTitle').value = '';
    $('inputGreeting').value = '';
    $('inputBody').value = '';
    $('inputClosing').value = '';
    $('inputSignature').value = '';
  }
  showLetterView('form');
  $('inputTitle').focus({ preventScroll: true });
}

function deleteUserLetter(userIdx) {
  if (userIdx < 0 || userIdx >= userLetters.length) return;
  const label = `Letter ${userIdx + 2}`;
  if (!confirm(`Delete ${label}?`)) return;
  userLetters.splice(userIdx, 1);
  saveUserLetters(userLetters);
  renderLetterList();
  showLetterView('list');
  $('newLetterBtn').focus({ preventScroll: true });
}

function openLetter() {
  if (letterOpen) return;
  letterOpen = true;
  hover = null;
  updateTip();
  audio.rustle();
  renderLetterList();
  showLetterView('list');
  overlay.hidden = false;
  overlay.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => requestAnimationFrame(() => overlay.classList.add('show')));
  $('newLetterBtn').focus({ preventScroll: true });
}

function closeLetter(silent) {
  if (!letterOpen) return;
  letterOpen = false;
  if (!silent) audio.rustle(true);
  overlay.classList.remove('show');
  overlay.setAttribute('aria-hidden', 'true');
  setTimeout(() => { if (!letterOpen) overlay.hidden = true; }, 450);
  canvas.focus({ preventScroll: true });
}

$('foldBtn').addEventListener('click', () => closeLetter());
$('foldListBtn').addEventListener('click', () => closeLetter());
$('newLetterBtn').addEventListener('click', () => openLetterForm(null, false));
$('backToListBtn').addEventListener('click', () => {
  renderLetterList();
  showLetterView('list');
  $('newLetterBtn').focus({ preventScroll: true });
});
$('editLetterBtn').addEventListener('click', () => {
  if (activeLetterIndex >= 1) openLetterForm(activeLetterIndex - 1, true);
});
$('deleteLetterBtn').addEventListener('click', () => {
  if (activeLetterIndex >= 1) deleteUserLetter(activeLetterIndex - 1);
});
$('cancelFormBtn').addEventListener('click', () => {
  if (returnToReaderAfterForm && activeLetterIndex >= 1 && userLetters[activeLetterIndex - 1]) {
    openLetterByIndex(activeLetterIndex);
  } else {
    renderLetterList();
    showLetterView('list');
  }
});
formView.addEventListener('submit', (e) => {
  e.preventDefault();
  const title = $('inputTitle').value.trim();
  const rawBody = $('inputBody').value.trim();
  if (!title || !rawBody) return;
  const paragraphs = rawBody.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  const entry = {
    title,
    greeting: $('inputGreeting').value.trim(),
    body: paragraphs.length ? paragraphs : [rawBody],
    closing: $('inputClosing').value.trim(),
    signature: $('inputSignature').value.trim(),
  };
  let targetIdx;
  if (editingUserIndex !== null && userLetters[editingUserIndex]) {
    userLetters[editingUserIndex] = entry;
    targetIdx = editingUserIndex + 1;
  } else {
    userLetters.push(entry);
    targetIdx = userLetters.length; // sequential: Letter 2, Letter 3, ...
  }
  saveUserLetters(userLetters);
  renderLetterList();
  openLetterByIndex(targetIdx);
});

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

// Unlock audio smoothly on the very first user gesture if browser autoplay policy blocks it
const unlockOnGesture = (e) => {
  if (e && e.target && muteBtn.contains(e.target)) return;
  if (!audio.running) audio.unlock();
};
for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'touchend', 'click', 'keydown']) {
  addEventListener(ev, unlockOnGesture, { capture: true, passive: ev.startsWith('touch') });
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && audio.started && !audio.muted && !audio.running) {
    audio.unlock();
  }
});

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
  const [mainText, subText] = p.s.split('\n');
  tip.replaceChildren();

  const main = document.createElement('div');
  main.textContent = mainText;
  tip.appendChild(main);

  if (subText) {
    const sub = document.createElement('div');
    sub.className = 'tip-sub';
    sub.textContent = subText;
    tip.appendChild(sub);
  }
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
      imgB.data.set(room.getGlimpseRGBA()); // pre-warmed cozy glimpse inside the glass dome (zero per-frame stall)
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

// Silently pre-bake Scene 3 (3D raycast, lightmaps, AO, bulb glows, and dome glimpse)
// in tiny non-blocking background slices right after page load so the first click on
// the snow globe responds instantaneously with zero freeze or stutter.
function scheduleRoomPrebake() {
  if (room.isBaked) return;
  const runSlice = (idleDeadline) => {
    if (room.isBaked) return;
    const budget = idleDeadline && typeof idleDeadline.timeRemaining === 'function'
      ? Math.max(6, Math.min(12, idleDeadline.timeRemaining() - 2))
      : 10;
    if (!room.bakeStep(budget)) {
      scheduleRoomPrebake();
    }
  };
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(runSlice, { timeout: 60 });
  } else {
    setTimeout(() => runSlice(null), 12);
  }
}

// Pre-bake active scene on first frame, then start background pre-baking for Scene 3
const STEP = 1000 / SETTINGS.FPS - 3;
let lastDraw = 0;
let prebakeStarted = false;
function frame(now) {
  requestAnimationFrame(frame);
  if (now - lastDraw < STEP) return;
  const dt = Math.min((now - lastFrameMs) / 1000, 0.1);
  lastFrameMs = now;
  lastDraw = now;
  render(now, dt);
  checkTip(now);
  if (!prebakeStarted) {
    prebakeStarted = true;
    scheduleRoomPrebake();
  }
}
addEventListener('resize', () => { tipShown = null; updateTip(); });
requestAnimationFrame(frame);
