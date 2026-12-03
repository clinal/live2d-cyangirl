// Static-head Live2D viewer: head and body can't move (so the hand stays put);
// all life comes from hair sway, eye micro-motion/blink, brow and mouth.
const $ = id => document.getElementById(id);
const q = new URLSearchParams(location.search);
const still = q.has('still');

const app = new PIXI.Application({
  view: $('cv'), resizeTo: window, backgroundAlpha: 0, antialias: true,
  autoDensity: true, resolution: Math.min(devicePixelRatio || 1, 2),
  powerPreference: 'high-performance',
});

const model = await PIXI.live2d.Live2DModel.from('./model/cyangirl.model3.json?v=1796272190', { autoInteract: false });
app.stage.addChild(model);
window.__model = model;
const core = model.internalModel.coreModel;
let MOUTH_PART = 10;
try {
  const ids = core._model?.parts?.ids || [];
  const idx = ids.indexOf('07_mouth');
  if (idx >= 0) MOUTH_PART = idx;
} catch (e) {}

const cw = model.width || 1000, ch = model.height || 1000;
function fit() {
  const w = app.screen.width, h = app.screen.height;
  const s = Math.min(w / cw, h / ch) * 0.98;
  model.scale.set(s);
  model.x = (w - cw * s) / 2;
  model.y = h - ch * s;
}
fit();
app.renderer.on('resize', fit);
model.internalModel.motionManager.stopAllMotions?.();

// ---------------------------------------------------------------- state
const S = {
  eyeManual: q.has('eyeOpen') ? +q.get('eyeOpen') : null,
  mouthManual: q.has('mouthOpen') ? +q.get('mouthOpen') : null,
  irisManual: q.has('irisX') ? +q.get('irisX') : null,
  hairAmp: q.has('hair') ? +q.get('hair') : 1.0,
  auto: !still,
};
let micOn = false;
let lastMic = 0;

// blink state machine
const blink = { next: 1.5 + Math.random() * 2.5, t: 0, phase: 'idle', open: 1, double: false };
// gaze: slow drift + saccades
const gaze = { x: 0, y: 0, tx: 0, ty: 0, next: 1 + Math.random() * 2 };
// brow: rare raises
const brow = { v: 0, next: 3 + Math.random() * 5, t: 0 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function stepBlink(dt) {
  blink.t += dt;
  if (blink.phase === 'idle') {
    blink.open = 1;
    if (blink.t > blink.next) { blink.phase = 'close'; blink.t = 0; blink.double = Math.random() < 0.18; }
  } else if (blink.phase === 'close') {
    blink.open = 1 - Math.min(1, blink.t / 0.075);
    if (blink.t >= 0.075) { blink.phase = 'hold'; blink.t = 0; }
  } else if (blink.phase === 'hold') {
    blink.open = 0;
    if (blink.t >= 0.045) { blink.phase = 'open'; blink.t = 0; }
  } else {
    blink.open = Math.min(1, blink.t / 0.13);
    if (blink.t >= 0.13) {
      blink.phase = 'idle'; blink.t = 0;
      blink.next = blink.double ? 0.18 : 2.2 + Math.random() * 3.2;
    }
  }
}

function stepGaze(dt, t) {
  gaze.next -= dt;
  if (gaze.next <= 0) {
    gaze.next = 1.2 + Math.random() * 2.8;
    gaze.tx = (Math.random() * 2 - 1) * 0.55;
    gaze.ty = (Math.random() * 2 - 1) * 0.35;
  }
  const k = 1 - Math.exp(-dt * 7);
  gaze.x = lerp(gaze.x, gaze.tx + Math.sin(t * 0.23) * 0.06, k);
  gaze.y = lerp(gaze.y, gaze.ty + Math.sin(t * 0.31 + 1.1) * 0.05, k);
}

function stepBrow(dt) {
  brow.next -= dt;
  if (brow.next <= 0) { brow.next = 4 + Math.random() * 6; brow.t = 0.001; }
  if (brow.t > 0) {
    brow.t += dt;
    const p = brow.t / 0.9;
    brow.v = p >= 1 ? 0 : Math.sin(Math.PI * p) * 0.45;
    if (p >= 1) brow.t = 0;
  }
}

// ---------------------------------------------------------------- params
model.internalModel.on('beforeModelUpdate', () => {
  const p = (id, v) => { try { core.setParameterValueById(id, v); } catch (e) {} };
  const open = S.eyeManual !== null ? S.eyeManual : blink.open;
  p('ParamEyeLOpen', open);
  p('ParamEyeROpen', open);
  const gx = S.irisManual !== null ? S.irisManual : gaze.x;
  p('ParamEyeBallX', gx);
  p('ParamEyeBallY', S.irisManual !== null ? 0 : gaze.y);
  const mouthOpen = micOn ? undefined : (S.mouthManual !== null ? S.mouthManual : 0.02 + 0.02 * Math.sin(performance.now() / 2400));
  if (mouthOpen !== undefined) p('ParamMouthOpenY', mouthOpen);
  // hide the closed-mouth lineart as the mouth opens
  try {
    const mo = micOn ? lastMic : (mouthOpen ?? 0);
    core.setPartOpacityByIndex(MOUTH_PART, mo > 0.02 ? Math.max(0, 1 - (mo - 0.02) / 0.25) : 1);
  } catch (e) {}
  // brows stay static on request


  if (S.auto) {
    const t = performance.now() / 1000;
    const a = S.hairAmp;
    // layered wind: each strand group has its own phase so the mass never moves as one block
    p('ParamHairFront', Math.sin(t * 0.62) * 0.45 * a);
    p('ParamHairFront2', Math.sin(t * 0.83 + 0.9) * 0.38 * a);
    // back hair: bigger, slower, with a secondary wave so the mass reads as separate from the head
    p('ParamHairBack', (Math.sin(t * 0.37 + 1.4) * 0.75 + Math.sin(t * 0.19) * 0.25) * a);
    p('ParamHairBack2', (Math.sin(t * 0.51 + 2.1) * 0.65 + Math.sin(t * 0.23 + 1.0) * 0.2) * a);
    p('ParamHairBack3', Math.sin(t * 0.77 + 0.3) * 0.55 * a);
    p('ParamHairBack4', Math.sin(t * 1.05 + 1.7) * 0.35 * a);
    p('ParamHairBack5', Math.sin(t * 1.31 + 2.6) * 0.25 * a);
    p('ParamHairFrontV', Math.sin(t * 0.44 + 0.5) * 0.22 * a);
    p('ParamHairBackV', Math.sin(t * 0.39 + 1.9) * 0.26 * a);
  }
});

// ---------------------------------------------------------------- UI
const sliders = ['mouthOpen', 'eyeOpen', 'irisX', 'hair'];
for (const id of sliders) {
  const el = $(id);
  el.addEventListener('input', () => {
    const v = parseFloat(el.value);
    $(id + 'v').textContent = v.toFixed(2);
    if (id === 'mouthOpen') S.mouthManual = v;
    if (id === 'eyeOpen') S.eyeManual = v;
    if (id === 'irisX') S.irisManual = v;
    if (id === 'hair') S.hairAmp = v;
  });
}
$('auto').addEventListener('click', e => {
  S.auto = !S.auto;
  e.currentTarget.classList.toggle('on', S.auto);
});
$('pan').addEventListener('click', () => $('hud').classList.toggle('hidden'));

let audio = null;
$('mic').addEventListener('click', async e => {
  if (micOn) { micOn = false; e.currentTarget.classList.remove('on'); audio?.ctx.close(); audio = null; $('meter').firstElementChild.style.width = '0%'; return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const an = ctx.createAnalyser(); an.fftSize = 1024; an.smoothingTimeConstant = 0.6;
    ctx.createMediaStreamSource(stream).connect(an);
    audio = { ctx, an, data: new Uint8Array(an.fftSize) };
    micOn = true; e.currentTarget.classList.add('on');
  } catch (err) { alert('麦克风权限被拒绝：' + err.message); }
});

$('bgsel').addEventListener('change', e => {
  document.body.dataset.bg = e.target.value;
  document.body.style.background = e.target.value === 'none' ? 'transparent' : '';
});
$('shot').addEventListener('click', () => {
  const a = document.createElement('a');
  a.download = 'live2d.png';
  a.href = app.view.toDataURL('image/png');
  a.click();
});
window.addEventListener('keydown', e => {
  if (['INPUT', 'SELECT'].includes(e.target.tagName)) return;
  const k = e.key.toLowerCase();
  if (k === 'h') $('hud').classList.toggle('hidden');
  if (k === 'b') { blink.phase = 'close'; blink.t = 0; blink.double = false; }
  if (k === 'm') $('mic').click();
});

if (q.has('bg')) { document.body.dataset.bg = q.get('bg'); $('bgsel').value = q.get('bg'); }
if (q.get('ui') === '0') { $('hud').style.display = 'none'; $('hint').style.display = 'none'; }
if (still) $('auto').classList.remove('on');

// ---------------------------------------------------------------- loop
let last = performance.now(), acc = 0, frames = 0;
app.ticker.add(() => {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000;
  stepBlink(dt); stepGaze(dt, t); stepBrow(dt);
  if (micOn && audio) {
    const { an, data } = audio;
    an.getByteTimeDomainData(data);
    let s = 0; for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; s += v * v; }
    const rms = Math.sqrt(s / data.length);
    const lvl = Math.min(1, Math.pow(rms * 4.2, 0.75));
    $('meter').firstElementChild.style.width = (lvl * 100).toFixed(0) + '%';
    lastMic = Math.max(lvl, 0.02);
    try { core.setParameterValueById('ParamMouthOpenY', lastMic); } catch (e) {}
  }
  acc += dt; frames++;
  if (acc > 0.5) { $('fps').textContent = (frames / acc).toFixed(0) + ' fps'; acc = 0; frames = 0; }
});
