// Real Live2D viewer: the .moc3 is evaluated by the Cubism core through
// pixi-live2d-display. We only drive parameters (head/eyes/mouth) and the rig's
// own physics (hair, accessories) runs inside the runtime.
const $ = id => document.getElementById(id);
const q = new URLSearchParams(location.search);
const still = q.has('still');

const app = new PIXI.Application({
  view: $('cv'),
  resizeTo: window,
  backgroundAlpha: 0,
  antialias: true,
  autoDensity: true,
  resolution: Math.min(devicePixelRatio || 1, 2),
  powerPreference: 'high-performance',
});

const P = {
  angleX: +(q.get('angleX') ?? 0),
  angleY: +(q.get('angleY') ?? 0),
  angleZ: +(q.get('angleZ') ?? 0),
  bodyX: +(q.get('bodyAngleX') ?? 0),
  mouth: +(q.get('mouthOpen') ?? 0),
  eye: +(q.get('eyeOpen') ?? 1),
};
const T = { ...P };
let follow = !still;
const look = { x: 0, y: 0, tx: 0, ty: 0 };

const model = await PIXI.live2d.Live2DModel.from('./model/cyangirl.model3.json', { autoInteract: false });
app.stage.addChild(model);
window.__model = model;

const core = model.internalModel.coreModel;
const canvasW = model.internalModel.settings.canvasSize?.width ?? model.width;
const canvasH = model.internalModel.settings.canvasSize?.height ?? model.height;

function fit() {
  const w = app.screen.width, h = app.screen.height;
  const s = Math.min(w / (canvasW || model.width), h / (canvasH || model.height)) * 0.98;
  model.scale.set(s);
  model.x = (w - (canvasW || model.width) * s) / 2;
  model.y = h - (canvasH || model.height) * s;
}
fit();
app.renderer.on('resize', fit);

// Stop the packaged motions: we drive parameters directly so the head follows the
// pointer. The runtime still runs its own eye-blink and physics.
model.internalModel.motionManager.stopAllMotions?.();
model.internalModel.motionManager.expressionManager?.resetExpression?.();

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- parameter injection, right before the runtime evaluates the model -----
model.internalModel.on('beforeModelUpdate', () => {
  const p = P;
  core.setParameterValueById('ParamAngleX', p.angleX);
  core.setParameterValueById('ParamAngleY', p.angleY);
  core.setParameterValueById('ParamAngleZ', p.angleZ);
  core.setParameterValueById('ParamBodyAngleX', p.bodyX);
  core.setParameterValueById('ParamEyeBallX', look.x);
  core.setParameterValueById('ParamEyeBallY', -look.y);
  if (!micOn) core.setParameterValueById('ParamMouthOpenY', p.mouth);
  if (forceEye) {
    core.setParameterValueById('ParamEyeLOpen', p.eye);
    core.setParameterValueById('ParamEyeROpen', p.eye);
  }
});

let micOn = false;
let forceEye = still || q.has('eyeOpen');

// ---- pointer ---------------------------------------------------------------
let px = 0, py = 0;
window.addEventListener('pointermove', e => {
  px = (e.clientX / innerWidth) * 2 - 1;
  py = (e.clientY / innerHeight) * 2 - 1;
});

// ---- UI --------------------------------------------------------------------
const sliders = ['angleX', 'angleY', 'angleZ', 'bodyAngleX', 'mouthOpen', 'eyeOpen'];
for (const id of sliders) {
  const el = $(id);
  el.value = P[id === 'bodyAngleX' ? 'bodyX' : id];
  el.addEventListener('input', () => {
    const v = parseFloat(el.value);
    const key = id === 'bodyAngleX' ? 'bodyX' : id;
    T[key] = v;
    P[key] = v;
    $(id + 'v').textContent = id === 'eyeOpen' || id === 'mouthOpen' ? v.toFixed(2) : Math.round(v);
    if (['angleX', 'angleY', 'angleZ', 'bodyAngleX'].includes(id)) {
      follow = false; $('look').classList.remove('on');
    }
    if (id === 'eyeOpen') forceEye = true;
  });
}
$('look').addEventListener('click', e => { follow = !follow; e.currentTarget.classList.toggle('on', follow); });
$('pan').addEventListener('click', () => $('hud').classList.toggle('hidden'));

// microphone lip sync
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
    follow = false; $('look').classList.remove('on');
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
  if (k === 'b') { forceEye = true; const t0 = performance.now(); const tick = () => { const d = (performance.now() - t0) / 1000; P.eye = d < 0.08 ? 1 - d / 0.08 : smooth(0, 0.14, d - 0.12); if (d < 0.3) requestAnimationFrame(tick); else { forceEye = false; P.eye = 1; } }; tick(); }
  if (k === 'm') $('mic').click();
});

if (q.has('bg')) { document.body.dataset.bg = q.get('bg'); $('bgsel').value = q.get('bg'); }
if (q.get('ui') === '0') { $('hud').style.display = 'none'; $('hint').style.display = 'none'; }
if (still) $('look').classList.remove('on');

// ---- loop ------------------------------------------------------------------
let last = performance.now(), accT = 0, frames = 0;
app.ticker.add(() => {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000;

  if (follow) {
    T.angleX = px * 24 + Math.sin(t * 0.37) * 2.2;
    T.angleY = py * 14 + Math.sin(t * 0.53 + 1.1) * 1.6;
    T.angleZ = Math.sin(t * 0.29 + 0.6) * 2.0;
    T.bodyX = px * 5 + Math.sin(t * 0.33) * 1.0;
    look.tx = px * 0.85; look.ty = py * 0.75;
  } else {
    look.tx = look.ty = 0;
  }
  const k = 1 - Math.exp(-dt * 9);
  for (const key of ['angleX', 'angleY', 'angleZ', 'bodyX']) P[key] = lerp(P[key], T[key], k);
  look.x = lerp(look.x, look.tx, k);
  look.y = lerp(look.y, look.ty, k);

  if (micOn && audio) {
    const { an, data } = audio;
    an.getByteTimeDomainData(data);
    let s = 0; for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; s += v * v; }
    const rms = Math.sqrt(s / data.length);
    const lvl = Math.min(1, Math.pow(rms * 4.2, 0.75));
    P.mouth = lerp(P.mouth, lvl, 1 - Math.exp(-dt * 20));
    $('meter').firstElementChild.style.width = (lvl * 100).toFixed(0) + '%';
  }

  if (follow) {
    for (const id of ['angleX', 'angleY', 'angleZ', 'bodyAngleX']) {
      const el = $(id); if (!el) continue;
      el.value = P[id === 'bodyAngleX' ? 'bodyX' : id];
      $(id + 'v').textContent = Math.round(el.value);
    }
  }
  accT += dt; frames++;
  if (accT > 0.5) { $('fps').textContent = (frames / accT).toFixed(0) + ' fps'; accT = 0; frames = 0; }
});
