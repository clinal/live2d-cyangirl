// Static-head Live2D viewer: head and body can't move (so the hand stays put);
// all life comes from hair sway, eye micro-motion/blink, brow and mouth.
const $ = id => document.getElementById(id);
const q = new URLSearchParams(location.search);
const still = q.has('still');

const FIXED_W = q.has('w') ? +q.get('w') : null;
const FIXED_H = q.has('h') ? +q.get('h') : null;
const app = new PIXI.Application({
  view: $('cv'), ...(FIXED_W && FIXED_H ? { width: FIXED_W, height: FIXED_H } : { resizeTo: window }),
  backgroundAlpha: 0, antialias: true,
  autoDensity: true, resolution: Math.min(devicePixelRatio || 1, 2),
  powerPreference: 'high-performance',
});

// model id comes from ?id=; the manifest lists what is available
const manifest = await (await fetch('./models.json?v=1796327746')).json();
const wantId = q.get('id');
const entry = manifest.find(m => m.id === wantId) || manifest[0];
const model = await PIXI.live2d.Live2DModel.from(`./models/${entry.id}/${entry.file}`, { autoInteract: false });
app.stage.addChild(model);
window.__model = model;
const core = model.internalModel.coreModel;
// the closed-mouth lineart lives in this part; hide it by ID, not by a hand-counted index
const MOUTH_ID = '07_mouth';
const setMouthOpacity = v => {
  try { core.setPartOpacityById(MOUTH_ID, v); return; } catch (e) {}
  try {
    const i = core.getPartIndex(MOUTH_ID);
    if (i >= 0) core.setPartOpacityByIndex(i, v);
  } catch (e) {}
};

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
  headManual: q.has('head') ? +q.get('head') : null,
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

// automatic mouth: closed most of the time, a soft opening every few seconds
function autoMouth(t) {
  const cycle = Math.sin(t * 0.21);
  if (cycle < 0.72) return 0;
  const k = (cycle - 0.72) / 0.28;
  return Math.min(0.55, k * (0.25 + 0.20 * Math.sin(t * 2.1)) + 0.0);
}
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

// head angles: idle sway plus pointer follow (models without ParamAngle* just ignore this)
const head = { x: 0, y: 0, z: 0, tx: 0, ty: 0, last: 0 };
// The head only ever turns a little: a single-view drawing has no turn art, so a big angle slides the
// head off the neck. Pointer influence is measured from the model itself (not the window), softly
// saturated (tanh) so a pointer parked in a screen corner asks for the limit, never for more.
const HEAD_MAX_YAW = 8, HEAD_MAX_PITCH = 5, HEAD_SWAY_YAW = 3.5, HEAD_SWAY_PITCH = 2;
function headTargets(clientX, clientY) {
  const cx = model.x + model.width * model.scale.x * 0.5;
  const cy = model.y + model.height * model.scale.y * 0.32;
  const halfW = Math.max(1, model.width * model.scale.x * 0.5);
  const halfH = Math.max(1, model.height * model.scale.y * 0.5);
  const dz = v => (Math.abs(v) < 0.06 ? 0 : v);              // dead zone around the face
  const sat = v => Math.tanh(v * 1.1);                        // |sat| < 1 for every input
  return [sat(dz((clientX - cx) / halfW)) * HEAD_MAX_YAW,
          sat(dz((clientY - cy) / halfH)) * HEAD_MAX_PITCH];
}
if (!still) {
  window.addEventListener('pointermove', e => {
    const [yaw, pitch] = headTargets(e.clientX, e.clientY);
    head.tx = yaw; head.ty = pitch;
  }, { passive: true });
  const release = () => { head.tx = 0; head.ty = 0; };
  window.addEventListener('pointerleave', release, { passive: true });
  window.addEventListener('pointerout', e => { if (!e.relatedTarget) release(); }, { passive: true });
  window.addEventListener('blur', release);
}
function stepHead(t) {
  const now = performance.now() / 1000;
  const dt = head.last ? Math.min(0.05, now - head.last) : 0.016;
  head.last = now;
  const idle = (still || !S.auto) ? 0.25 : 1;
  const k = 1 - Math.exp(-dt * 5.5);
  head.x = lerp(head.x, head.tx * idle + Math.sin(t * 0.31) * HEAD_SWAY_YAW * idle, k);
  head.y = lerp(head.y, head.ty * idle + Math.sin(t * 0.43 + 1.7) * HEAD_SWAY_PITCH * idle, k);
  head.z = lerp(head.z, Math.sin(t * 0.27 + 0.6) * 2.5 * idle, k);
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
  const t = performance.now() / 1000;
  const open = S.eyeManual !== null ? S.eyeManual : blink.open;
  p('ParamEyeLOpen', open);
  p('ParamEyeROpen', open);
  const gx = S.irisManual !== null ? S.irisManual : gaze.x;
  p('ParamEyeBallX', gx);
  p('ParamEyeBallY', S.irisManual !== null ? 0 : gaze.y);
  const mouthOpen = S.mouthManual !== null ? S.mouthManual : autoMouth(t);
  p('ParamMouthOpenY', mouthOpen);
  // the closed-mouth lineart only hides once the mouth is really open
  try {
    // the lineart and the cavity must never coexist: hide the line at the first sign of opening
    setMouthOpacity(mouthOpen > 0.02 ? 0 : 1);
  } catch (e) {}
  // brows stay static on request

  // head angles: model 2 can turn the head, model 1 has no such params (calls throw and are swallowed)
  const hx = S.headManual !== null ? S.headManual * 10 : head.x;
  p('ParamAngleX', hx);
  p('ParamAngleY', S.headManual !== null ? 0 : head.y);
  p('ParamAngleZ', S.headManual !== null ? 0 : head.z);

  if (S.auto) {
    const a = S.hairAmp;
    // layered wind: each strand group has its own phase so the mass never moves as one block
    p('ParamHairFront', Math.sin(t * 0.62) * 0.45 * a);
    p('ParamHairFront2', Math.sin(t * 0.83 + 0.9) * 0.38 * a);
    // back hair: bigger, slower, with a secondary wave so the mass reads as separate from the head
    p('ParamHairBack', (Math.sin(t * 0.37 + 1.4) * 0.75 + Math.sin(t * 0.19) * 0.25) * a);
    p('ParamHairBack2', (Math.sin(t * 0.51 + 2.1) * 0.65 + Math.sin(t * 0.23 + 1.0) * 0.2) * a);
    p('ParamHairBack3', Math.sin(t * 0.77 + 0.3) * 0.55 * a);
    p('ParamHairBack4', Math.sin(t * 1.05 + 1.7) * 0.35 * a);
    p('ParamHairBack5', Math.sin(t * 1.31 + 2.6) * 0.85 * a);   // this one also swings the top-right ornament
    p('ParamHairFrontV', Math.sin(t * 0.44 + 0.5) * 0.22 * a);
    p('ParamHairBackV', Math.sin(t * 0.39 + 1.9) * 0.26 * a);
  }
});

// ---------------------------------------------------------------- UI
const sliders = ['mouthOpen', 'eyeOpen', 'irisX', 'head', 'hair'];
for (const id of sliders) {
  const el = $(id);
  el.addEventListener('input', () => {
    const v = parseFloat(el.value);
    $(id + 'v').textContent = v.toFixed(2);
    if (id === 'mouthOpen') S.mouthManual = v;
    if (id === 'eyeOpen') S.eyeManual = v;
    if (id === 'irisX') S.irisManual = v;
    if (id === 'head') S.headManual = v;
    if (id === 'hair') S.hairAmp = v;
  });
}
$('auto').addEventListener('click', e => {
  S.auto = !S.auto;
  e.currentTarget.classList.toggle('on', S.auto);
});
$('pan').addEventListener('click', () => $('hud').classList.toggle('hidden'));

let audio = null;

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
});

if (q.has('bg')) { document.body.dataset.bg = q.get('bg'); $('bgsel').value = q.get('bg'); }
if (q.get('ui') === '0') { $('hud').style.display = 'none'; $('hint').style.display = 'none'; }
if (still) $('auto').classList.remove('on');

// ---------------------------------------------------------------- model picker
const sel = $('modelsel');
if (sel) {
  for (const m of manifest) {
    const o = document.createElement('option');
    o.value = m.id; o.textContent = m.id;
    if (m.id === entry.id) o.selected = true;
    sel.appendChild(o);
  }
  sel.addEventListener('change', e => {
    const u = new URL(location.href);
    u.searchParams.set('id', e.target.value);
    location.href = u.toString();
  });
}

// ---------------------------------------------------------------- loop
let last = performance.now(), acc = 0, frames = 0;
app.ticker.add(() => {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000;
  stepBlink(dt); stepGaze(dt, t); stepBrow(dt); stepHead(t);
  acc += dt; frames++;
  if (acc > 0.5) { $('fps').textContent = (frames / acc).toFixed(0) + ' fps'; acc = 0; frames = 0; }
});
