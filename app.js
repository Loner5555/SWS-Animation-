(() => {
'use strict';

// Preload all WebP textures for both rigs
const unitImages = {};
for (const rigKey of Object.keys(UNITS_BUNDLE)) {
  unitImages[rigKey] = {};
  for (const [k, src] of Object.entries(UNITS_BUNDLE[rigKey].images)) {
    const im = new Image();
    im.onload = () => { if (ready) renderStage(); };
    im.src = src;
    unitImages[rigKey][k] = im;
  }
}

const CURVES = {
  linear:    { label: 'Linear',      vals: null, desc: 'Constant speed between keys.' },
  stepped:   { label: 'Stepped',     vals: 'stepped', desc: 'Instant snap/hold until next key.' },
  easeIn:    { label: 'Ease In',     vals: [0.42, 0.0, 1.0, 1.0], desc: 'Slow start, accelerates into impact.' },
  easeOut:   { label: 'Ease Out',    vals: [0.0, 0.0, 0.58, 1.0], desc: 'Fast start, settles smoothly.' },
  easeInOut: { label: 'Ease In-Out', vals: [0.42, 0.0, 0.58, 1.0], desc: 'Smooth acceleration and settle.' },
  snap:      { label: 'Fast Snap',   vals: [0.16, 1.0, 0.3, 1.0], desc: 'Punchy attack swing & quick hold.' }
};

const QUICK_CLIP_NAMES = [
  'Jugg-Attack1','Jugg-Attack2','Swordwrath-Attack1','Spearton-Attack1',
  'Archidon-Draw','Walk','Run','Stand','Death','Skill1'
];

const BONE_GROUPS = [
  { label: 'Core', names: ['root','bone','minertorso1','bone2','bone3'] },
  { label: 'Head / Helm', names: ['minerhead1','helm','bone4'] },
  { label: 'Front Arm & Weapon', names: ['minerarm3','minerarm4','pickaxe1'] },
  { label: 'Back Arm & Shield', names: ['minerarm1','minerarm2','Arrow1','jugg/jugger-shield2'] },
  { label: 'Legs & Feet', names: ['minerleg2','minerleg1','minerfoot1','minerleg4','minerleg3','minerfoot2'] },
  { label: 'Extra / Cape', names: ['bone5','bone6','bone7','bone8','bone9','bone10','spearinhead','ninja-staff-1','xiphos/pauldron-xiphos'] }
];

const IK_CHAINS = [
  { id: 'frontArm', label: 'Weapon Arm', upper: 'minerarm3', lower: 'minerarm4', tip: 'pickaxe1', bendDir: -1, color: '#f59e0b' },
  { id: 'backArm',  label: 'Shield Arm', upper: 'minerarm1', lower: 'minerarm2', tip: 'Arrow1', bendDir: -1, color: '#38bdf8' },
  { id: 'frontLeg', label: 'Front Leg',  upper: 'minerleg2', lower: 'minerleg1', tip: 'minerfoot1', bendDir: 1, color: '#22c55e' },
  { id: 'backLeg',  label: 'Back Leg',   upper: 'minerleg4', lower: 'minerleg3', tip: 'minerfoot2', bendDir: 1, color: '#a78bfa' }
];

const STORAGE_KEY = 'sw3_spine_studio_v7_en';
const FRAME_DT = 1 / 30;
let ready = false;

let state = {
  rigKey: 'jugg',
  skin: 'Classic',
  hiddenSlots: {},
  clips: {},
  activeClip: 'Jugg-Attack1',
  selectedBone: 'pickaxe1',
  time: 0,
  playing: false,
  loop: true,
  speed: 1,
  tool: 'rotate',
  activeCurve: 'easeInOut',
  onion: true,
  soilMask: false,
  tplFilter: 'all',
  tlZoom: 1,
  tlScroll: 0,
  snapStep: 0.01,
  stretchOnDur: false,
  showMesh: true,
  showBones: true,
  boneLayer: 'main',
  rotSpeed: 0.4,
  panelTall: false,
  showMod: true,
  showLabels: false,
  flipX: false,
  camX: 10,
  camY: 205,
  zoom: 0.78,
  copiedPose: null,
  refOpacity: 0.35,
  refScale: 1
};

const undoStack = [];
const redoStack = [];
let refType = null;



// Custom .swsmod state (loaded offline in memory)
let loadedMod = null; // { name, baseUnitName, unitScale, tint, attachments: [{ boneName, img, ox, oy, rot, sx, sy, alpha, flipH, flipV, zOrder, enabled, label, slotNameToReplace }], hiddenVanillaSlots: [] }

// Performance: rAF render coalescing & debounced JSON export size estimation
let _rafStage = 0, _rafTl = 0, _sizeTimer = 0, _cachedExportBytes = 0;
function scheduleRender() {
  if (_rafStage) return;
  _rafStage = requestAnimationFrame(() => { _rafStage = 0; renderStage(); });
}
function scheduleTimeline() {
  if (_rafTl) return;
  _rafTl = requestAnimationFrame(() => { _rafTl = 0; renderTimeline(); });
}
function scheduleSizeUpdate() {
  clearTimeout(_sizeTimer);
  _sizeTimer = setTimeout(() => {
    try { _cachedExportBytes = JSON.stringify(buildSpine41Export()).length; } catch (_) { _cachedExportBytes = 0; }
    const el = $('chipSize');
    if (el) el.textContent = `${(_cachedExportBytes / 1024).toFixed(1)} KB / 6 MB`;
  }, 320);
}

function getBoneLayer(name) {
  const n = (name || '').toLowerCase();
  // Always Layer 2: capes, pauldrons, shields, dangles, high numbered extra bones (bone5+)
  if (/pauldron|cape|cloak|scarf|banner|flag|plume|feather|hair|beard|cloth|skirt|sash|ribbon|chain|quiver|dangle|bag|pack|pouch|spearinhead|jugger-shield|ninja-staff|wing|tail|jaw|eye|brow|mouth|fx|glow|smoke|shadow/.test(n)) {
    return 2;
  }
  const mBone = /^bone(\d+)$/.exec(n);
  if (mBone && parseInt(mBone[1], 10) >= 5) return 2;
  // Layer 1 (Main): root, bone/bone2/bone3/bone4, torso, head, helm, arm, leg, foot, hand, weapon
  if (/^(root|bone|bone[234])$/.test(n)) return 1;
  if (/torso|chest|pelvis|hip|waist|spine|body|head|helm|neck|arm|shoulder|elbow|wrist|hand|forearm|leg|thigh|knee|shin|calf|foot|ankle|toe|pickaxe|arrow1|sword|spear|bow|staff|hammer|club|weapon|blade/.test(n)) {
    return 1;
  }
  return 2;
}
function isBoneClickable(name) {
  if (state.boneLayer === 'all') return true;
  const lyr = getBoneLayer(name);
  return state.boneLayer === 'main' ? lyr === 1 : lyr === 2;
}
function isFootOrHandBone(name) {
  return /foot|ankle|toe|hand|wrist/i.test(name || '');
}

function curRig() { return UNITS_BUNDLE[state.rigKey]; }

// Presets
function makeSlashClip() {
  return {
    duration: 1.0,
    events: [{ time: 0.55, name: 'Hit' }],
    bones: {
      bone: { translate: [{ time:0,x:0,y:0,curve:'easeOut' },{ time:0.34,x:-20,y:12,curve:'snap' },{ time:0.55,x:32,y:-18,curve:'easeInOut' },{ time:1,x:0,y:0,curve:'linear' }] },
      minertorso1: { rotate: [{ time:0,value:0,curve:'easeOut' },{ time:0.34,value:20,curve:'snap' },{ time:0.55,value:-28,curve:'easeInOut' },{ time:1,value:0,curve:'linear' }] },
      bone3: { rotate: [{ time:0,value:0,curve:'easeOut' },{ time:0.34,value:14,curve:'snap' },{ time:0.55,value:-20,curve:'easeInOut' },{ time:1,value:0,curve:'linear' }] },
      minerarm3: { rotate: [{ time:0,value:-20,curve:'easeOut' },{ time:0.34,value:125,curve:'snap' },{ time:0.55,value:10,curve:'easeInOut' },{ time:1,value:-20,curve:'linear' }] },
      minerarm4: { rotate: [{ time:0,value:15,curve:'easeOut' },{ time:0.34,value:40,curve:'snap' },{ time:0.55,value:-18,curve:'easeInOut' },{ time:1,value:15,curve:'linear' }] },
      pickaxe1: { rotate: [{ time:0,value:-10,curve:'easeOut' },{ time:0.34,value:42,curve:'snap' },{ time:0.55,value:-68,curve:'easeInOut' },{ time:1,value:-10,curve:'linear' }] },
      minerarm1: { rotate: [{ time:0,value:0,curve:'easeOut' },{ time:0.34,value:-26,curve:'snap' },{ time:0.55,value:22,curve:'easeInOut' },{ time:1,value:0,curve:'linear' }] },
      minerhead1: { rotate: [{ time:0,value:0,curve:'easeOut' },{ time:0.34,value:-14,curve:'snap' },{ time:0.55,value:16,curve:'easeInOut' },{ time:1,value:0,curve:'linear' }] },
      minerleg2: { rotate: [{ time:0,value:8,curve:'easeOut' },{ time:0.34,value:20,curve:'snap' },{ time:0.55,value:28,curve:'easeInOut' },{ time:1,value:8,curve:'linear' }] },
      minerleg4: { rotate: [{ time:0,value:-8,curve:'easeOut' },{ time:0.34,value:-18,curve:'snap' },{ time:0.55,value:-28,curve:'easeInOut' },{ time:1,value:-8,curve:'linear' }] }
    }
  };
}
function makeBashClip() {
  return {
    duration: 0.85,
    events: [{ time: 0.42, name: 'Hit' }],
    bones: {
      bone: { translate: [{ time:0,x:0,y:0,curve:'easeOut' },{ time:0.22,x:-24,y:-6,curve:'snap' },{ time:0.42,x:48,y:4,curve:'easeInOut' },{ time:0.85,x:0,y:0,curve:'linear' }] },
      minertorso1: { rotate: [{ time:0,value:0,curve:'easeOut' },{ time:0.22,value:14,curve:'snap' },{ time:0.42,value:-18,curve:'easeInOut' },{ time:0.85,value:0,curve:'linear' }] },
      minerarm1: { rotate: [{ time:0,value:0,curve:'easeOut' },{ time:0.22,value:20,curve:'snap' },{ time:0.42,value:-36,curve:'easeInOut' },{ time:0.85,value:0,curve:'linear' }] },
      minerarm3: { rotate: [{ time:0,value:-10,curve:'easeOut' },{ time:0.22,value:32,curve:'snap' },{ time:0.42,value:-18,curve:'easeInOut' },{ time:0.85,value:-10,curve:'linear' }] },
      minerleg2: { rotate: [{ time:0,value:10,curve:'easeOut' },{ time:0.22,value:26,curve:'snap' },{ time:0.42,value:32,curve:'easeInOut' },{ time:0.85,value:10,curve:'linear' }] },
      minerleg4: { rotate: [{ time:0,value:-10,curve:'easeOut' },{ time:0.22,value:-24,curve:'snap' },{ time:0.42,value:-32,curve:'easeInOut' },{ time:0.85,value:-10,curve:'linear' }] }
    }
  };
}
function makeWalkClip() {
  return {
    duration: 0.9,
    events: [],
    bones: {
      bone: { translate: [{ time:0,x:0,y:0,curve:'easeInOut' },{ time:0.22,x:0,y:12,curve:'easeInOut' },{ time:0.45,x:0,y:-2,curve:'easeInOut' },{ time:0.67,x:0,y:12,curve:'easeInOut' },{ time:0.9,x:0,y:0,curve:'linear' }] },
      minertorso1: { rotate: [{ time:0,value:-8,curve:'easeInOut' },{ time:0.45,value:-12,curve:'easeInOut' },{ time:0.9,value:-8,curve:'linear' }] },
      minerleg2: { rotate: [{ time:0,value:28,curve:'easeInOut' },{ time:0.45,value:-26,curve:'easeInOut' },{ time:0.9,value:28,curve:'linear' }] },
      minerleg1: { rotate: [{ time:0,value:-10,curve:'easeInOut' },{ time:0.22,value:-28,curve:'easeInOut' },{ time:0.45,value:-6,curve:'easeInOut' },{ time:0.67,value:-20,curve:'easeInOut' },{ time:0.9,value:-10,curve:'linear' }] },
      minerleg4: { rotate: [{ time:0,value:-26,curve:'easeInOut' },{ time:0.45,value:28,curve:'easeInOut' },{ time:0.9,value:-26,curve:'linear' }] },
      minerleg3: { rotate: [{ time:0,value:-6,curve:'easeInOut' },{ time:0.22,value:-22,curve:'easeInOut' },{ time:0.45,value:-10,curve:'easeInOut' },{ time:0.67,value:-28,curve:'easeInOut' },{ time:0.9,value:-6,curve:'linear' }] },
      minerarm3: { rotate: [{ time:0,value:-16,curve:'easeInOut' },{ time:0.45,value:18,curve:'easeInOut' },{ time:0.9,value:-16,curve:'linear' }] },
      minerarm1: { rotate: [{ time:0,value:10,curve:'easeInOut' },{ time:0.45,value:-10,curve:'easeInOut' },{ time:0.9,value:10,curve:'linear' }] }
    }
  };
}
function makeIdleClip() {
  return {
    duration: 1.6,
    events: [],
    bones: {
      bone: { translate: [{ time:0,x:0,y:0,curve:'easeInOut' },{ time:0.8,x:0,y:-8,curve:'easeInOut' },{ time:1.6,x:0,y:0,curve:'linear' }] },
      minertorso1: { rotate: [{ time:0,value:0,curve:'easeInOut' },{ time:0.8,value:-4,curve:'easeInOut' },{ time:1.6,value:0,curve:'linear' }] },
      minerarm3: { rotate: [{ time:0,value:0,curve:'easeInOut' },{ time:0.8,value:6,curve:'easeInOut' },{ time:1.6,value:0,curve:'linear' }] },
      minerhead1: { rotate: [{ time:0,value:0,curve:'easeInOut' },{ time:0.8,value:5,curve:'easeInOut' },{ time:1.6,value:0,curve:'linear' }] }
    }
  };
}

state.clips['Jugg-Attack1'] = makeSlashClip();

const $ = id => document.getElementById(id);
let toastTimer = null;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}
function round(n, p = 3) { const f = Math.pow(10, p); return Math.round(n * f) / f; }
function snapTime(t) { return Math.max(0, Math.round(t * 100) / 100); }
function snapEditTime(t) {
  const step = state.snapStep === 'frame' ? FRAME_DT : (Number(state.snapStep) || 0.01);
  return snapTime(Math.max(0, Math.round(t / step) * step));
}
function tlViewWindow(dur) {
  const d = Math.max(0.2, dur || 1);
  const z = Math.max(1, Math.min(8, state.tlZoom || 1));
  const viewDur = d / z;
  const maxStart = Math.max(0, d - viewDur);
  const start = Math.max(0, Math.min(maxStart, (state.tlScroll || 0) * maxStart));
  return { start, end: start + viewDur, viewDur, maxStart };
}
function ensurePlayheadVisible(dur) {
  if ((state.tlZoom || 1) <= 1) { state.tlScroll = 0; return; }
  const { start, end, viewDur, maxStart } = tlViewWindow(dur);
  if (maxStart <= 0.001) { state.tlScroll = 0; return; }
  if (state.time < start + viewDur * 0.08) {
    state.tlScroll = Math.max(0, Math.min(1, (state.time - viewDur * 0.12) / maxStart));
  } else if (state.time > end - viewDur * 0.08) {
    state.tlScroll = Math.max(0, Math.min(1, (state.time - viewDur * 0.88) / maxStart));
  }
}
function updateTlScrollUI() {
  if ($('btnTlZoom')) $('btnTlZoom').textContent = `${state.tlZoom}×`;
  if ($('tlScrollWrap')) $('tlScrollWrap').hidden = (state.tlZoom || 1) <= 1;
  if ($('tlScrollBar')) $('tlScrollBar').value = String(state.tlScroll || 0);
}
function getLastContentTime(clip = activeClipObj()) {
  let maxT = 0.2;
  for (const kt of getAllKeyTimes(clip)) if (kt > maxT) maxT = kt;
  const hitT = getHitTime(clip);
  if (hitT !== null && hitT > maxT) maxT = hitT;
  return round(maxT, 2);
}
function adjustClipDuration(newDur, stretch = false) {
  const c = activeClipObj();
  const oldDur = Math.max(0.2, c.duration || 1);
  const target = Math.max(0.2, Math.min(60, round(newDur, 2)));
  if (stretch && Math.abs(target - oldDur) > 0.004) {
    const ratio = target / oldDur;
    for (const bt of Object.values(c.bones)) {
      for (const tr of ['rotate', 'translate', 'scale']) {
        if (!Array.isArray(bt[tr])) continue;
        bt[tr].forEach(k => k.time = snapTime(k.time * ratio));
        bt[tr].sort((a, b) => a.time - b.time);
      }
    }
    if (Array.isArray(c.events)) {
      c.events.forEach(ev => ev.time = snapTime(ev.time * ratio));
      c.events.sort((a, b) => a.time - b.time);
    }
    state.time = snapTime(state.time * ratio);
  }
  c.duration = target;
  state.time = Math.max(0, Math.min(target, state.time));
  if (Array.isArray(c.events)) {
    c.events.forEach(ev => { if (ev.time > target) ev.time = target; });
  }
  ensurePlayheadVisible(target);
}
function flipCurveDir(curve) {
  if (curve === 'easeIn') return 'easeOut';
  if (curve === 'easeOut') return 'easeIn';
  if (Array.isArray(curve) && curve.length >= 4) {
    return [round(1 - curve[2], 4), round(1 - curve[3], 4), round(1 - curve[0], 4), round(1 - curve[1], 4)];
  }
  return curve;
}
function moveBoneKeysAtTime(bn, fromT, toT, clip = activeClipObj()) {
  const bt = clip.bones[bn];
  if (!bt) return false;
  const st = snapTime(Math.max(0, Math.min(clip.duration, toT)));
  let changed = false;
  for (const tr of ['rotate', 'translate', 'scale']) {
    if (!Array.isArray(bt[tr])) continue;
    const idx = bt[tr].findIndex(k => Math.abs(k.time - fromT) < 0.015);
    if (idx < 0) continue;
    const moved = { ...bt[tr][idx], time: st };
    bt[tr].splice(idx, 1);
    const dupIdx = bt[tr].findIndex(k => Math.abs(k.time - st) < 0.008);
    if (dupIdx >= 0) bt[tr][dupIdx] = moved;
    else bt[tr].push(moved);
    bt[tr].sort((a, b) => a.time - b.time);
    changed = true;
  }
  return changed;
}
function moveAllKeysAtTime(fromT, toT, clip = activeClipObj()) {
  let changed = false;
  for (const bn of Object.keys(clip.bones)) {
    if (moveBoneKeysAtTime(bn, fromT, toT, clip)) changed = true;
  }
  return changed;
}
function activeClipObj() {
  if (!state.clips[state.activeClip]) state.clips[state.activeClip] = { duration: 1.0, events: [], bones: {} };
  return state.clips[state.activeClip];
}
function pushUndo() {
  const s = JSON.stringify({ clips: state.clips, activeClip: state.activeClip });
  if (undoStack.length && undoStack[undoStack.length - 1] === s) return;
  undoStack.push(s);
  if (undoStack.length > 40) undoStack.shift();
  redoStack.length = 0;
}
function applySnap(s) {
  const o = JSON.parse(s);
  state.clips = o.clips;
  state.activeClip = o.activeClip;
  syncAllUI(); saveLocal();
}
function saveLocal() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      clips: state.clips,
      activeClip: state.activeClip,
      selectedBone: state.selectedBone,
      rigKey: state.rigKey,
      skin: state.skin
    }));
  } catch (_) {}
}
function loadLocal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const o = JSON.parse(raw);
    if (o && o.clips && Object.keys(o.clips).length) {
      state.clips = o.clips;
      state.activeClip = o.clips[o.activeClip] ? o.activeClip : Object.keys(o.clips)[0];
      if (o.rigKey && UNITS_BUNDLE[o.rigKey]) state.rigKey = o.rigKey;
      if (o.skin && UNITS_BUNDLE[state.rigKey].skins[o.skin]) state.skin = o.skin;
      if (o.selectedBone && curRig().bones.some(b => b.name === o.selectedBone)) state.selectedBone = o.selectedBone;
    }
  } catch (_) {}
}

// Bezier evaluator matching native nuwaxxImportSpineAnimJson
function resolveCurve(spec) {
  if (!spec) return { kind: 'linear' };
  if (typeof spec === 'string') {
    if (spec === 'stepped') return { kind: 'stepped' };
    const p = CURVES[spec];
    if (p && Array.isArray(p.vals)) return { kind: 'bezier', c: p.vals };
    return { kind: 'linear' };
  }
  if (Array.isArray(spec) && spec.length >= 4) return { kind: 'bezier', c: spec.slice(0, 4) };
  return { kind: 'linear' };
}
function evalCurve(spec, a) {
  if (a <= 0) return 0;
  if (a >= 1) return 1;
  const r = resolveCurve(spec);
  if (r.kind === 'stepped') return 0;
  if (r.kind === 'linear') return a;
  const [cx1, cy1, cx2, cy2] = r.c;
  const bx = u => { const i = 1 - u; return 3*i*i*u*cx1 + 3*i*u*u*cx2 + u*u*u; };
  const by = u => { const i = 1 - u; return 3*i*i*u*cy1 + 3*i*u*u*cy2 + u*u*u; };
  let lo = 0, hi = 1;
  for (let k = 0; k < 14; k++) {
    const m = (lo + hi) * 0.5;
    if (bx(m) < a) lo = m; else hi = m;
  }
  return by((lo + hi) * 0.5);
}
function updateCurvePreview() {
  const c = CURVES[state.activeCurve] || CURVES.linear;
  $('curveNameLbl').textContent = c.label;
  $('curveDescLbl').textContent = c.desc;
  const path = $('curvePath');
  if (!c.vals) {
    path.setAttribute('d', 'M8,92 L92,8');
  } else if (c.vals === 'stepped') {
    path.setAttribute('d', 'M8,92 L92,92 L92,8');
  } else {
    const [x1, y1, x2, y2] = c.vals;
    const sx = x => 8 + x * 84;
    const sy = y => 92 - y * 84;
    path.setAttribute('d', `M8,92 C${sx(x1)},${sy(y1)} ${sx(x2)},${sy(y2)} 92,8`);
  }
}

function sampleRot(arr, t) {
  if (!arr || !arr.length) return 0;
  if (t <= arr[0].time || arr.length === 1) return arr[0].value ?? 0;
  const last = arr[arr.length - 1];
  if (t >= last.time) return last.value ?? 0;
  for (let i = 0; i < arr.length - 1; i++) {
    const a = arr[i], b = arr[i + 1];
    if (t >= a.time && t <= b.time) {
      const dt = b.time - a.time;
      if (dt <= 1e-5) return b.value ?? 0;
      const e = evalCurve(a.curve, (t - a.time) / dt);
      return (a.value ?? 0) + ((b.value ?? 0) - (a.value ?? 0)) * e;
    }
  }
  return last.value ?? 0;
}
function sampleVec(arr, t, dx = 0, dy = 0) {
  if (!arr || !arr.length) return { x: dx, y: dy };
  if (t <= arr[0].time || arr.length === 1) return { x: arr[0].x ?? dx, y: arr[0].y ?? dy };
  const last = arr[arr.length - 1];
  if (t >= last.time) return { x: last.x ?? dx, y: last.y ?? dy };
  for (let i = 0; i < arr.length - 1; i++) {
    const a = arr[i], b = arr[i + 1];
    if (t >= a.time && t <= b.time) {
      const dt = b.time - a.time;
      if (dt <= 1e-5) return { x: b.x ?? dx, y: b.y ?? dy };
      const e = evalCurve(a.curve, (t - a.time) / dt);
      return { x: (a.x ?? dx) + ((b.x ?? dx) - (a.x ?? dx)) * e, y: (a.y ?? dy) + ((b.y ?? dy) - (a.y ?? dy)) * e };
    }
  }
  return { x: last.x ?? dx, y: last.y ?? dy };
}
function getBonePoseAt(nm, t, clip = activeClipObj()) {
  const bt = clip.bones[nm];
  if (!bt) return { rot: 0, x: 0, y: 0, sx: 1, sy: 1 };
  const tr = sampleVec(bt.translate, t, 0, 0);
  const sc = sampleVec(bt.scale, t, 1, 1);
  return { rot: sampleRot(bt.rotate, t), x: tr.x, y: tr.y, sx: sc.x, sy: sc.y };
}
function computeWorldPose(t, clip = activeClipObj()) {
  const map = {}, list = [];
  for (const b of curRig().bones) {
    const anim = getBonePoseAt(b.name, t, clip);
    const lx = (b.x || 0) + anim.x;
    const ly = (b.y || 0) + anim.y;
    const lr = ((b.rotation || 0) + anim.rot) * Math.PI / 180;
    const lsx = (b.scaleX ?? 1) * anim.sx;
    const lsy = (b.scaleY ?? 1) * anim.sy;
    const ca = Math.cos(lr), sa = Math.sin(lr);
    const la = ca * lsx, lb = -sa * lsy, lc = sa * lsx, ld = ca * lsy;
    let a, bb, c, d, wx, wy;
    const p = b.parent ? map[b.parent] : null;
    if (!p) { a = la; bb = lb; c = lc; d = ld; wx = lx; wy = ly; }
    else {
      a = p.a*la + p.b*lc; bb = p.a*lb + p.b*ld;
      c = p.c*la + p.d*lc; d = p.c*lb + p.d*ld;
      wx = p.a*lx + p.b*ly + p.wx; wy = p.c*lx + p.d*ly + p.wy;
    }
    const len = b.length || 0;
    const node = { def: b, parent: p, anim, a, b: bb, c, d, wx, wy, ex: wx + a*len, ey: wy + c*len, wRot: Math.atan2(c, a)*180/Math.PI, len };
    map[b.name] = node;
    list.push(node);
  }
  return { map, list };
}

function getAllKeyTimes(clip = activeClipObj()) {
  const s = new Set();
  for (const bt of Object.values(clip.bones))
    for (const tr of ['rotate','translate','scale'])
      if (Array.isArray(bt[tr])) for (const k of bt[tr]) s.add(snapTime(k.time));
  return [...s].sort((a,b) => a - b);
}
function getBoneKeyTimes(nm, clip = activeClipObj()) {
  const bt = clip.bones[nm];
  if (!bt) return [];
  const s = new Set();
  for (const tr of ['rotate','translate','scale'])
    if (Array.isArray(bt[tr])) for (const k of bt[tr]) s.add(snapTime(k.time));
  return [...s].sort((a,b) => a - b);
}
function getHitTime(clip = activeClipObj()) {
  if (!Array.isArray(clip.events)) return null;
  const ev = clip.events.find(e => e && String(e.name).toLowerCase().includes('hit'));
  return ev ? snapTime(ev.time) : null;
}

function upsertKey(bt, track, t, fields, curve) {
  const st = snapTime(t);
  if (!bt[track]) bt[track] = [];
  let kf = bt[track].find(k => Math.abs(k.time - st) < 0.006);
  if (!kf) {
    kf = { time: st, ...fields, curve: curve || state.activeCurve };
    bt[track].push(kf);
    bt[track].sort((a,b) => a.time - b.time);
  } else {
    Object.assign(kf, fields);
    if (curve) kf.curve = curve;
  }
  const clip = activeClipObj();
  if (st > clip.duration) clip.duration = round(st, 2);
}
function setBoneProp(nm, prop, val, recordUndo = true) {
  const clip = activeClipObj();
  const t = snapTime(state.time);
  if (recordUndo) pushUndo();
  if (!clip.bones[nm]) clip.bones[nm] = {};
  const bt = clip.bones[nm];
  const cur = getBonePoseAt(nm, t, clip);
  if (prop === 'rot') upsertKey(bt, 'rotate', t, { value: round(val, 2) });
  else if (prop === 'x' || prop === 'y') upsertKey(bt, 'translate', t, { x: round(prop==='x'?val:cur.x, 2), y: round(prop==='y'?val:cur.y, 2) });
  else upsertKey(bt, 'scale', t, { x: round(Math.max(0.05, prop==='sx'?val:cur.sx), 3), y: round(Math.max(0.05, prop==='sy'?val:cur.sy), 3) });
  saveLocal();
}
function keyFullBone(nm, t = state.time) {
  const clip = activeClipObj();
  const p = getBonePoseAt(nm, t, clip);
  if (!clip.bones[nm]) clip.bones[nm] = {};
  const bt = clip.bones[nm];
  upsertKey(bt, 'rotate', t, { value: round(p.rot, 2) });
  upsertKey(bt, 'translate', t, { x: round(p.x, 2), y: round(p.y, 2) });
  upsertKey(bt, 'scale', t, { x: round(p.sx, 3), y: round(p.sy, 3) });
}
function deleteBoneKeyAt(nm, t) {
  const clip = activeClipObj();
  const bt = clip.bones[nm];
  if (!bt) return false;
  let removed = false;
  for (const tr of ['rotate','translate','scale']) {
    if (!bt[tr]) continue;
    const prev = bt[tr].length;
    bt[tr] = bt[tr].filter(k => Math.abs(k.time - t) >= 0.015);
    if (bt[tr].length !== prev) removed = true;
    if (!bt[tr].length) delete bt[tr];
  }
  if (!Object.keys(bt).length) delete clip.bones[nm];
  return removed;
}

// 2-Bone Analytical IK
function normDeg(a) { while (a > 180) a -= 360; while (a < -180) a += 360; return a; }
function solveTwoBoneIK(chain, targetWX, targetWY) {
  const world = computeWorldPose(state.time);
  const u = world.map[chain.upper], l = world.map[chain.lower], tip = world.map[chain.tip];
  if (!u || !l || !tip || !u.parent) return;
  const px = u.wx, py = u.wy;
  const L1 = Math.max(10, Math.hypot(l.wx - u.wx, l.wy - u.wy));
  const L2 = Math.max(10, Math.hypot(tip.wx - l.wx, tip.wy - l.wy));
  const dx = targetWX - px, dy = targetWY - py;
  const d = Math.max(Math.abs(L1 - L2) + 2, Math.min(L1 + L2 - 2, Math.hypot(dx, dy)));
  const baseAng = Math.atan2(dy, dx);
  const angA = Math.acos(Math.max(-1, Math.min(1, (L1*L1 + d*d - L2*L2) / (2 * L1 * d))));
  const angB = Math.acos(Math.max(-1, Math.min(1, (L1*L1 + L2*L2 - d*d) / (2 * L1 * L2))));
  const bend = chain.bendDir;
  const upperWorldDeg = (baseAng - bend * angA) * 180 / Math.PI;
  const lowerLocalDeg = bend * (180 - angB * 180 / Math.PI);
  const pWorldDeg = Math.atan2(u.parent.c, u.parent.a) * 180 / Math.PI;
  setBoneProp(chain.upper, 'rot', normDeg(upperWorldDeg - pWorldDeg - (u.def.rotation || 0)), false);
  setBoneProp(chain.lower, 'rot', normDeg(lowerLocalDeg - (l.def.rotation || 0)), false);
}

// Canvas
const canvas = $('canvas'), ctx = canvas.getContext('2d');
const tlCanvas = $('tlCanvas'), tlCtx = tlCanvas.getContext('2d');

function resizeCanvases() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const st = $('stage').getBoundingClientRect();
  canvas.width = Math.max(1, Math.floor(st.width * dpr));
  canvas.height = Math.max(1, Math.floor(st.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const tl = tlCanvas.parentElement.getBoundingClientRect();
  tlCanvas.width = Math.max(1, Math.floor(Math.max(10, tl.width - 28) * dpr));
  tlCanvas.height = Math.max(1, Math.floor(Math.max(10, tl.height - 14) * dpr));
  tlCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
function worldToScreen(wx, wy) {
  const w = $('stage').clientWidth, h = $('stage').clientHeight;
  const sx = state.flipX ? -1 : 1;
  return { x: w * 0.5 + (wx - state.camX) * state.zoom * sx, y: h * 0.62 - (wy - state.camY) * state.zoom };
}
function screenToWorld(px, py) {
  const w = $('stage').clientWidth, h = $('stage').clientHeight;
  const sx = state.flipX ? -1 : 1;
  return { x: state.camX + (px - w * 0.5) / (state.zoom * sx), y: state.camY - (py - h * 0.62) / state.zoom };
}

function drawTexturedTriangle(img, p0, p1, p2, uv0, uv1, uv2) {
  const iw = img.naturalWidth, ih = img.naturalHeight;
  if (!iw || !ih) return;
  const u0 = uv0[0]*iw, v0 = uv0[1]*ih, u1 = uv1[0]*iw, v1 = uv1[1]*ih, u2 = uv2[0]*iw, v2 = uv2[1]*ih;
  const det = u0*(v1 - v2) + u1*(v2 - v0) + u2*(v0 - v1);
  if (Math.abs(det) < 1e-4) return;
  const x0=p0.x,y0=p0.y,x1=p1.x,y1=p1.y,x2=p2.x,y2=p2.y;
  const a=(x0*(v1-v2)+x1*(v2-v0)+x2*(v0-v1))/det, c=(x0*(u2-u1)+x1*(u0-u2)+x2*(u1-u0))/det;
  const e=(x0*(u1*v2-u2*v1)+x1*(u2*v0-u0*v2)+x2*(u0*v1-u1*v0))/det;
  const b=(y0*(v1-v2)+y1*(v2-v0)+y2*(v0-v1))/det, d=(y0*(u2-u1)+y1*(u0-u2)+y2*(u1-u0))/det;
  const f=(y0*(u1*v2-u2*v1)+y1*(u2*v0-u0*v2)+y2*(u0*v1-u1*v0))/det;
  ctx.save(); ctx.beginPath(); ctx.moveTo(x0,y0); ctx.lineTo(x1,y1); ctx.lineTo(x2,y2); ctx.closePath(); ctx.clip();
  ctx.transform(a,b,c,d,e,f); ctx.drawImage(img,0,0); ctx.restore();
}

function drawUnitModel(world, alpha = 1.0, filter = null) {
  const rig = curRig();
  const skinMap = rig.skins[state.skin] || Object.values(rig.skins)[0];
  const imgs = unitImages[state.rigKey];
  const w = $('stage').clientWidth, h = $('stage').clientHeight;
  const sx = state.flipX ? -1 : 1;

  for (const sl of rig.slots) {
    if (state.hiddenSlots[sl.name]) continue;
    const att = skinMap[sl.name];
    if (!att) continue;
    const img = imgs[att.path];
    if (!img || !img.complete || !img.naturalWidth) continue;
    const bone = world.map[sl.bone];
    if (!bone) continue;
    ctx.save();
    ctx.globalAlpha = alpha * (sl.color ? sl.color[3] : 1);
    // filter skipped for smooth 60fps mobile rendering

    if (att.type === 0) {
      const cr = Math.cos((att.rotation||0)*Math.PI/180), sr = Math.sin((att.rotation||0)*Math.PI/180);
      const la=cr*att.sx, lb=-sr*att.sy, lc=sr*att.sx, ld=cr*att.sy;
      const ma=bone.a*la+bone.b*lc, mb=bone.a*lb+bone.b*ld;
      const mc=bone.c*la+bone.d*lc, md=bone.c*lb+bone.d*ld;
      const mwx=bone.a*att.x+bone.b*att.y+bone.wx, mwy=bone.c*att.x+bone.d*att.y+bone.wy;
      const ox = w*0.5 + (mwx - state.camX)*state.zoom*sx;
      const oy = h*0.62 - (mwy - state.camY)*state.zoom;
      ctx.transform(ma*state.zoom*sx, -mc*state.zoom, mb*state.zoom*sx, -md*state.zoom, ox, oy);
      ctx.scale(1, -1);
      ctx.drawImage(img, -att.w*0.5, -att.h*0.5, att.w, att.h);
    } else if (att.type === 2) {
      const pts = [];
      if (att.weighted) {
        let bi=0, wi=0;
        for (let k=0; k<att.vcount; k++) {
          const cnt = att.bones[bi++];
          let vx=0, vy=0;
          for (let j=0; j<cnt; j++) {
            const bn = world.list[att.bones[bi++]];
            const wx_=att.weights[wi], wy_=att.weights[wi+1], wt=att.weights[wi+2]; wi+=3;
            vx += (bn.a*wx_+bn.b*wy_+bn.wx)*wt;
            vy += (bn.c*wx_+bn.d*wy_+bn.wy)*wt;
          }
          pts.push(worldToScreen(vx, vy));
        }
      } else {
        for (let k=0; k<att.vcount; k++) {
          const vx=att.verts[2*k], vy=att.verts[2*k+1];
          pts.push(worldToScreen(bone.a*vx+bone.b*vy+bone.wx, bone.c*vx+bone.d*vy+bone.wy));
        }
      }
      for (let t=0; t<att.tris.length; t+=3) {
        const i0=att.tris[t], i1=att.tris[t+1], i2=att.tris[t+2];
        drawTexturedTriangle(img, pts[i0], pts[i1], pts[i2], [att.uvs[2*i0],att.uvs[2*i0+1]], [att.uvs[2*i1],att.uvs[2*i1+1]], [att.uvs[2*i2],att.uvs[2*i2+1]]);
      }
    }
    ctx.restore();
  }

  // Draw custom .swsmod texture attachments on matching bones (sorted by zOrder)
  if (loadedMod && state.showMod && alpha > 0.5) {
    const atts = loadedMod.attachments;
    for (let i = 0; i < atts.length; i++) {
      const a = atts[i];
      if (!a.enabled || !a.img || !a.img.complete || !a.img.naturalWidth) continue;
      const bone = world.map[a.boneName];
      if (!bone) continue;
      ctx.save();
      ctx.globalAlpha = alpha * a.alpha;
      const cr = Math.cos(a.rot * Math.PI / 180), sr = Math.sin(a.rot * Math.PI / 180);
      const fsx = a.sx * (a.flipH ? -1 : 1), fsy = a.sy * (a.flipV ? -1 : 1);
      const la = cr * fsx, lb = -sr * fsy, lc = sr * fsx, ld = cr * fsy;
      const ma = bone.a * la + bone.b * lc, mb = bone.a * lb + bone.b * ld;
      const mc = bone.c * la + bone.d * lc, md = bone.c * lb + bone.d * ld;
      const mwx = bone.a * a.ox + bone.b * a.oy + bone.wx;
      const mwy = bone.c * a.ox + bone.d * a.oy + bone.wy;
      const ox = w * 0.5 + (mwx - state.camX) * state.zoom * sx;
      const oy = h * 0.62 - (mwy - state.camY) * state.zoom;
      ctx.transform(ma * state.zoom * sx, -mc * state.zoom, mb * state.zoom * sx, -md * state.zoom, ox, oy);
      ctx.scale(1, -1);
      const iw = a.img.naturalWidth, ih = a.img.naturalHeight;
      const maxTex = Math.max(1, iw, ih);
      // Match native/nuwaxx_workshop.h lines 2769-2781 exactly:
      // Normalize PNG size to original replaced slot maxDim OR 135 Spine px (1.35 world units)
      let refPx = 135;
      if (a.slotNameToReplace && skinMap[a.slotNameToReplace]) {
        const orig = skinMap[a.slotNameToReplace];
        if (orig.type === 0 && orig.w && orig.h) {
          refPx = Math.max(20, Math.abs(orig.w * (orig.sx || 1)), Math.abs(orig.h * (orig.sy || 1)));
        }
      }
      const modMult = (loadedMod && loadedMod.globalScale) ? loadedMod.globalScale : 1.0;
      const drawW = refPx * (iw / maxTex) * modMult;
      const drawH = refPx * (ih / maxTex) * modMult;
      ctx.drawImage(a.img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
      ctx.restore();
    }
  }
}

function distToSeg(px,py,x1,y1,x2,y2) {
  const dx=x2-x1, dy=y2-y1, l2=dx*dx+dy*dy;
  if (l2<1e-3) return Math.hypot(px-x1,py-y1);
  const t = Math.max(0, Math.min(1, ((px-x1)*dx+(py-y1)*dy)/l2));
  return Math.hypot(px-(x1+t*dx), py-(y1+t*dy));
}

function drawBonesAndIK(world) {
  for (const node of world.list) {
    const nm = node.def.name;
    const isSel = nm === state.selectedBone;
    const clickable = isBoneClickable(nm);
    if (!clickable && !isSel) continue; // hide non-active layer bones to reduce clutter
    const isTip = isFootOrHandBone(nm);
    const p1 = worldToScreen(node.wx, node.wy);
    const p2 = worldToScreen(node.ex, node.ey);
    if (node.len > 2) {
      const dx=p2.x-p1.x, dy=p2.y-p1.y, dist=Math.hypot(dx,dy);
      if (dist > 4) {
        const nx=-dy/dist, ny=dx/dist, bw=Math.min(6.5, Math.max(2.8, dist*0.12));
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(p1.x,p1.y); ctx.lineTo(p1.x+dx*0.22+nx*bw,p1.y+dy*0.22+ny*bw);
        ctx.lineTo(p2.x,p2.y); ctx.lineTo(p1.x+dx*0.22-nx*bw,p1.y+dy*0.22-ny*bw);
        ctx.closePath();
        ctx.fillStyle = isSel ? 'rgba(245,158,11,0.48)' : 'rgba(226,232,240,0.12)';
        ctx.strokeStyle = isSel ? '#fde68a' : 'rgba(226,232,240,0.38)';
        ctx.lineWidth = isSel ? 2 : 1;
        ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    }
    ctx.save();
    ctx.beginPath(); ctx.arc(p1.x, p1.y, isSel ? 7.5 : (isTip ? 5.2 : 3.5), 0, Math.PI*2);
    ctx.fillStyle = isSel ? '#f59e0b' : (isTip ? '#4ade80' : 'rgba(226,232,240,0.78)');
    ctx.strokeStyle = '#0a0e16'; ctx.lineWidth = 1.4;
    ctx.fill(); ctx.stroke();
    ctx.restore();
    if (state.showLabels || isSel) {
      ctx.save();
      ctx.font = isSel ? 'bold 11px system-ui, sans-serif' : '10px system-ui, sans-serif';
      ctx.fillStyle = isSel ? '#fde68a' : 'rgba(226,232,240,0.7)';
      ctx.fillText(nm, p1.x + 9, p1.y - 6);
      ctx.restore();
    }
  }
  if (state.tool === 'ik') {
    for (const ch of IK_CHAINS) {
      const tip = world.map[ch.tip];
      if (!tip || !world.map[ch.upper] || !world.map[ch.lower]) continue;
      const p = worldToScreen(tip.wx, tip.wy);
      ctx.save();
      ctx.beginPath(); ctx.arc(p.x, p.y, 14, 0, Math.PI*2);
      ctx.fillStyle = 'rgba(10,14,22,0.72)';
      ctx.strokeStyle = ch.color; ctx.lineWidth = 2.6;
      ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(p.x, p.y, 4.2, 0, Math.PI*2);
      ctx.fillStyle = ch.color; ctx.fill();
      ctx.restore();
    }
  }
}

function renderStage() {
  const w = $('stage').clientWidth, h = $('stage').clientHeight;
  ctx.clearRect(0, 0, w, h);

  // Subtle floor grid
  ctx.save();
  ctx.strokeStyle = 'rgba(148,163,184,0.07)';
  ctx.lineWidth = 1;
  for (let gx=-600; gx<=600; gx+=100) { const p=worldToScreen(gx,0); ctx.beginPath(); ctx.moveTo(p.x,0); ctx.lineTo(p.x,h); ctx.stroke(); }
  for (let gy=-200; gy<=700; gy+=100) { const p=worldToScreen(0,gy); ctx.beginPath(); ctx.moveTo(0,p.y); ctx.lineTo(w,p.y); ctx.stroke(); }
  const g0=worldToScreen(-1000,0), g1=worldToScreen(1000,0);
  ctx.strokeStyle = 'rgba(245,158,11,0.45)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(g0.x,g0.y); ctx.lineTo(g1.x,g1.y); ctx.stroke();
  ctx.restore();

  const clip = activeClipObj();
  const world = computeWorldPose(state.time, clip);
  const shC = worldToScreen(world.map.bone ? world.map.bone.wx : 0, 0);
  ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.44)';
  ctx.beginPath(); ctx.ellipse(shC.x, shC.y + 4, 86*state.zoom, 15*state.zoom, 0, 0, Math.PI*2); ctx.fill(); ctx.restore();

  if (state.onion && !state.playing && state.showMesh) {
    const allKt = getAllKeyTimes(clip);
    const prevT = [...allKt].reverse().find(kt => kt < state.time - 0.015);
    const nextT = allKt.find(kt => kt > state.time + 0.015);
    if (prevT !== undefined) drawUnitModel(computeWorldPose(prevT, clip), 0.2, 'sepia(1) hue-rotate(-50deg) saturate(4)');
    if (nextT !== undefined) drawUnitModel(computeWorldPose(nextT, clip), 0.2, 'sepia(1) hue-rotate(70deg) saturate(4)');
  }
  if (state.showMesh) drawUnitModel(world, 1.0, null);
  if (state.soilMask) {
    ctx.save();
    const gy = Math.max(0, Math.min(h, g0.y));
    const grad = ctx.createLinearGradient(0, gy, 0, Math.min(h, gy + 140));
    grad.addColorStop(0, 'rgba(30,22,14,0.92)');
    grad.addColorStop(0.28, 'rgba(18,14,10,0.97)');
    grad.addColorStop(1, 'rgba(8,11,18,0.99)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, gy, w, Math.max(0, h - gy));
    ctx.strokeStyle = 'rgba(245,158,11,0.75)';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(251,191,36,0.78)';
    ctx.fillText('GROUND (y = 0)', 12, Math.min(h - 6, gy + 14));
    ctx.restore();
  }
  if (state.showBones) drawBonesAndIK(world);

  const hitT = getHitTime(clip);
  if (hitT !== null && Math.abs(state.time - hitT) < 0.04) {
    const ax = world.map.pickaxe1 || world.map[state.selectedBone];
    const p = ax ? worldToScreen(ax.ex, ax.ey) : { x: w*0.5, y: h*0.5 };
    ctx.save();
    ctx.fillStyle = 'rgba(245,158,11,0.34)'; ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(p.x, p.y, 28, 0, Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.font = 'bold 13px system-ui, sans-serif'; ctx.fillStyle = '#fef3c7';
    ctx.fillText('HIT!', p.x - 14, p.y - 34);
    ctx.restore();
  }

  const media = refType === 'video' ? $('refVideo') : (refType === 'image' ? $('refImg') : null);
  if (media) { media.style.opacity = String(state.refOpacity); media.style.transform = `scale(${state.refScale})`; }
}

function renderTimeline() {
  const wrap = tlCanvas.parentElement;
  const w = Math.max(10, wrap.clientWidth - 28);
  const h = Math.max(10, wrap.clientHeight - 14);
  tlCtx.clearRect(0, 0, w, h);

  const clip = activeClipObj();
  const dur = Math.max(0.2, clip.duration || 1);
  const vw = tlViewWindow(dur);
  const xOf = t => ((t - vw.start) / vw.viewDur) * w;

  tlCtx.fillStyle = '#080c13';
  tlCtx.beginPath(); tlCtx.roundRect(0, 0, w, h, 8); tlCtx.fill();
  tlCtx.strokeStyle = '#243046'; tlCtx.lineWidth = 1; tlCtx.stroke();

  const step = vw.viewDur <= 0.8 ? 0.05 : (vw.viewDur <= 1.8 ? 0.1 : (vw.viewDur <= 4 ? 0.25 : (vw.viewDur <= 9 ? 0.5 : 1)));
  const firstTick = Math.ceil(vw.start / step) * step;
  tlCtx.font = '10px system-ui, sans-serif'; tlCtx.fillStyle = '#7e90ab';
  for (let t = firstTick; t <= vw.end + 0.001; t += step) {
    const x = xOf(t);
    tlCtx.strokeStyle = '#192233';
    tlCtx.beginPath(); tlCtx.moveTo(x, 0); tlCtx.lineTo(x, h); tlCtx.stroke();
    if (x >= 2 && x < w - 26) tlCtx.fillText(t.toFixed(step < 0.2 ? 2 : 1) + 's', x + 3, 12);
  }
  tlCtx.fillStyle = 'rgba(148,163,184,0.45)'; tlCtx.fillText('ALL', 4, h * 0.54);
  tlCtx.fillStyle = 'rgba(34,197,94,0.75)'; tlCtx.fillText(state.selectedBone.slice(0, 10), 4, h - 7);
  if (!tlDrag) {
    tlCtx.fillStyle = 'rgba(148,163,184,0.34)';
    tlCtx.font = '9.5px system-ui, sans-serif';
    const hint = 'Drag HIT / ◆ / ●';
    tlCtx.fillText(hint, Math.max(70, w - 92), h - 6);
  }

  for (const kt of getAllKeyTimes(clip)) {
    if (kt < vw.start - 0.05 || kt > vw.end + 0.05) continue;
    const x = xOf(kt), active = tlDrag && tlDrag.mode === 'frameKey' && Math.abs(tlDrag.curT - kt) < 0.015;
    tlCtx.fillStyle = active ? '#7dd3fc' : '#38bdf8';
    tlCtx.beginPath(); tlCtx.arc(x, h * 0.48, active ? 6.2 : 4.2, 0, Math.PI * 2); tlCtx.fill();
    if (active) { tlCtx.strokeStyle = '#e0f2fe'; tlCtx.lineWidth = 1.5; tlCtx.stroke(); }
  }
  for (const kt of getBoneKeyTimes(state.selectedBone, clip)) {
    if (kt < vw.start - 0.05 || kt > vw.end + 0.05) continue;
    const x = xOf(kt), y = h * 0.78, active = tlDrag && tlDrag.mode === 'boneKey' && Math.abs(tlDrag.curT - kt) < 0.015;
    const s = active ? 7.8 : 6.0;
    tlCtx.fillStyle = active ? '#86efac' : '#22c55e';
    tlCtx.beginPath(); tlCtx.moveTo(x, y - s); tlCtx.lineTo(x + s, y); tlCtx.lineTo(x, y + s); tlCtx.lineTo(x - s, y); tlCtx.closePath(); tlCtx.fill();
    if (active) { tlCtx.strokeStyle = '#f0fdf4'; tlCtx.lineWidth = 1.5; tlCtx.stroke(); }
  }
  const hitT = getHitTime(clip);
  if (hitT !== null && hitT >= vw.start - 0.05 && hitT <= vw.end + 0.05) {
    const hx = xOf(hitT);
    const active = tlDrag && tlDrag.mode === 'hit';
    tlCtx.strokeStyle = active ? '#fde047' : 'rgba(245,158,11,0.85)'; tlCtx.lineWidth = active ? 2.4 : 1.6;
    tlCtx.beginPath(); tlCtx.moveTo(hx, 0); tlCtx.lineTo(hx, h); tlCtx.stroke();
    tlCtx.fillStyle = active ? '#fde047' : '#f59e0b';
    tlCtx.beginPath(); tlCtx.roundRect(hx - 12, 2, 24, 15, 4); tlCtx.fill();
    tlCtx.fillStyle = '#141008'; tlCtx.font = 'bold 9.5px system-ui, sans-serif'; tlCtx.fillText('HIT', hx - 8.5, 12.6);
  }
  const px = xOf(state.time);
  if (px >= -4 && px <= w + 4) {
    tlCtx.strokeStyle = '#f8fafc'; tlCtx.lineWidth = 2;
    tlCtx.beginPath(); tlCtx.moveTo(px, 0); tlCtx.lineTo(px, h); tlCtx.stroke();
    tlCtx.fillStyle = '#f59e0b';
    tlCtx.beginPath(); tlCtx.moveTo(px - 6, 0); tlCtx.lineTo(px + 6, 0); tlCtx.lineTo(px, 8); tlCtx.closePath(); tlCtx.fill();
    if (tlDrag && tlDrag.mode !== 'scrub') {
      const lbl = `${tlDrag.curT.toFixed(2)}s`;
      const bx = Math.max(4, Math.min(w - 42, px - 19));
      tlCtx.fillStyle = 'rgba(15,23,42,0.92)';
      tlCtx.beginPath(); tlCtx.roundRect(bx, h * 0.16, 38, 16, 4); tlCtx.fill();
      tlCtx.fillStyle = '#fef3c7'; tlCtx.font = 'bold 9.5px system-ui, sans-serif';
      tlCtx.fillText(lbl, bx + 5, h * 0.16 + 11.5);
    }
  }
  updateTlScrollUI();
}

function estimateExportBytes() {
  try { return JSON.stringify(buildSpine41Export()).length; } catch (_) { return 0; }
}

function syncHUDFast() {
  const clip = activeClipObj();
  const p = getBonePoseAt(state.selectedBone, state.time, clip);
  $('hudBoneName').textContent = state.selectedBone;
  $('hudVals').textContent = `rot ${p.rot.toFixed(1)}°  x ${p.x.toFixed(0)}  y ${p.y.toFixed(0)}`;
  $('rngRot').value = Math.max(-240, Math.min(240, p.rot));
  $('inpRot').value = round(p.rot, 1);
  $('rngX').value = Math.max(-240, Math.min(240, p.x));
  $('inpX').value = round(p.x, 1);
  $('rngY').value = Math.max(-240, Math.min(240, p.y));
  $('inpY').value = round(p.y, 1);
}

function syncHUD() {
  const clip = activeClipObj(), rig = curRig();
  const p = getBonePoseAt(state.selectedBone, state.time, clip);
  const bDef = rig.bones.find(b => b.name === state.selectedBone);
  $('hudBoneName').textContent = state.selectedBone;
  $('selBoneParent').textContent = bDef && bDef.parent ? `← ${bDef.parent}` : '(root)';
  $('hudVals').textContent = `rot ${p.rot.toFixed(1)}°  x ${p.x.toFixed(0)}  y ${p.y.toFixed(0)}`;
  $('rngRot').value = Math.max(-240, Math.min(240, p.rot)); $('inpRot').value = round(p.rot, 1);
  $('rngX').value = Math.max(-240, Math.min(240, p.x)); $('inpX').value = round(p.x, 1);
  $('rngY').value = Math.max(-240, Math.min(240, p.y)); $('inpY').value = round(p.y, 1);
  $('rngSx').value = Math.max(0.1, Math.min(3, p.sx)); $('inpSx').value = round(p.sx, 2);
  $('rngSy').value = Math.max(0.1, Math.min(3, p.sy)); $('inpSy').value = round(p.sy, 2);
  $('timeReadout').textContent = `${state.time.toFixed(2)} / ${clip.duration.toFixed(2)}s`;
  if ($('frameCountLbl')) $('frameCountLbl').textContent = `F${Math.round(state.time * 30)} / ${Math.round(clip.duration * 30)}`;
  const dynMax = Math.max(15, Math.min(60, Math.ceil(clip.duration + 2)));
  $('rngDuration').max = String(dynMax);
  $('rngDuration').value = Math.min(dynMax, clip.duration);
  $('inpDuration').value = round(clip.duration, 2);
  $('rngHitTime').max = String(Math.max(0.2, round(clip.duration, 2)));
  if ($('chkStretchOnDur')) $('chkStretchOnDur').checked = !!state.stretchOnDur;
  if ($('snapLbl')) $('snapLbl').textContent = state.snapStep === 'frame' ? '1f (30fps)' : `${Number(state.snapStep).toFixed(2)}s`;
  document.querySelectorAll('#snapChips .bone-chip').forEach(b => {
    b.classList.toggle('active', String(b.dataset.snap) === String(state.snapStep));
  });
  updateTlScrollUI();

  const hitT = getHitTime(clip);
  const isAtk = /attack|slash|bash|hit|slam/i.test(state.activeClip);
  const hitEl = $('chipHit');
  hitEl.textContent = hitT !== null ? `Hit: ${hitT.toFixed(2)}s` : (isAtk ? 'Hit: missing!' : 'Hit: none');
  hitEl.classList.toggle('warn', hitT === null && isAtk);
  if (hitT !== null) { $('rngHitTime').value = hitT; $('inpHitTime').value = hitT.toFixed(2); }

  $('chipUnit').textContent = (() => {
    const r = curRig();
    const sk = state.skin === 'default' ? '' : state.skin.replace(/_/g, ' ');
    return sk ? (state.rigKey === 'universal' ? sk : `${r.label} · ${sk}`) : r.label;
  })();
  $('chipSize').textContent = `${(_cachedExportBytes / 1024).toFixed(1)} KB / 6 MB`;
  scheduleSizeUpdate();

  $('unitSelect').value = `${state.rigKey}:${state.skin}`;
  $('clipNameInput').value = state.activeClip;
  document.querySelectorAll('.curve-btn').forEach(b => b.classList.toggle('active', b.dataset.curve === state.activeCurve));
  updateCurvePreview();
}

function renderBoneChips() {
  const wrap = $('boneGroups'); wrap.innerHTML = '';
  const clip = activeClipObj();
  const allBones = curRig().bones.map(b => b.name);
  const layer1 = allBones.filter(n => getBoneLayer(n) === 1);
  const layer2 = allBones.filter(n => getBoneLayer(n) === 2);

  function addSection(title, names, isL2) {
    if (!names.length) return;
    const lbl = document.createElement('div');
    lbl.className = 'hint';
    lbl.style.cssText = 'font-weight:800;margin:6px 0 3px;color:' + (isL2 ? '#94a3b8' : '#fde68a');
    lbl.textContent = title;
    wrap.appendChild(lbl);
    const row = document.createElement('div'); row.className = 'bone-chips';
    for (const nm of names) {
      const btn = document.createElement('button');
      btn.className = 'bone-chip' + (isL2 ? ' layer2' : '') + (isFootOrHandBone(nm) ? ' foot-chip' : '');
      btn.textContent = nm;
      const kt = getBoneKeyTimes(nm, clip);
      if (nm === state.selectedBone) btn.classList.add('active');
      else if (kt.some(t => Math.abs(t - state.time) < 0.015)) btn.classList.add('at-key');
      else if (kt.length) btn.classList.add('has-key');
      btn.onclick = () => {
        state.selectedBone = nm;
        // If user picks a foot/detail bone directly from the list while in IK mode, switch to Rotate so it rotates immediately!
        if (state.tool === 'ik') {
          state.tool = 'rotate';
          toast(`Switched to Rotate for ${nm}`);
        }
        syncAllUI();
      };
      row.appendChild(btn);
    }
    wrap.appendChild(row);
  }

  addSection('Layer 1 · Main (Core, Limbs & Feet)', layer1, false);
  addSection('Layer 2 · Detail (Cape, Pauldron, Extras)', layer2, true);
}

function renderSlotToggles() {
  const wrap = $('slotToggles'); wrap.innerHTML = '';
  const rig = curRig(), skinMap = rig.skins[state.skin] || Object.values(rig.skins)[0];
  for (const sl of rig.slots) {
    if (!skinMap[sl.name]) continue;
    const isHid = !!state.hiddenSlots[sl.name];
    const row = document.createElement('div');
    row.className = 'slot-toggle' + (isHid ? ' hidden-slot' : '');
    row.innerHTML = `<span>${sl.name}</span><span>${isHid ? 'HIDDEN' : 'ON'}</span>`;
    row.onclick = () => { state.hiddenSlots[sl.name] = !state.hiddenSlots[sl.name]; renderSlotToggles(); renderStage(); };
    wrap.appendChild(row);
  }
}

function renderClipList() {
  const wrap = $('clipList'); wrap.innerHTML = '';
  for (const name of Object.keys(state.clips)) {
    const row = document.createElement('div'); row.className = 'row nowrap';
    const b = document.createElement('button');
    b.className = 'small' + (name === state.activeClip ? ' active' : '');
    b.style.flex = '1'; b.style.justifyContent = 'space-between';
    b.innerHTML = `<span>${name}</span><span style="opacity:.7">${state.clips[name].duration.toFixed(2)}s</span>`;
    b.onclick = () => {
      state.activeClip = name;
      state.time = 0;
      const cl = activeClipObj();
      if (typeof cl.loop === 'boolean') state.loop = cl.loop;
      syncAllUI();
    };
    const del = document.createElement('button');
    del.className = 'small danger'; del.textContent = 'X';
    del.onclick = () => {
      if (Object.keys(state.clips).length <= 1) return toast('Keep at least 1 clip');
      pushUndo(); delete state.clips[name];
      if (state.activeClip === name) state.activeClip = Object.keys(state.clips)[0];
      state.time = 0; syncAllUI(); saveLocal();
    };
    row.append(b, del); wrap.appendChild(row);
  }
  const qc = $('clipQuickChips'); qc.innerHTML = '';
  for (const n of QUICK_CLIP_NAMES) {
    const btn = document.createElement('button');
    btn.className = 'bone-chip'; btn.textContent = n;
    btn.onclick = () => renameActiveClip(n);
    qc.appendChild(btn);
  }
}

function renameActiveClip(newName) {
  const clean = newName.trim();
  if (!clean || clean === state.activeClip) return;
  if (state.clips[clean]) return toast('Clip name already exists');
  pushUndo();
  state.clips[clean] = state.clips[state.activeClip];
  delete state.clips[state.activeClip];
  state.activeClip = clean;
  syncAllUI(); saveLocal();
}

function inferClipRole(name, clip) {
  if (clip && clip.role) return clip.role;
  const n = String(name || '').toLowerCase();
  if (n.includes('spawn') || n.includes('emerge') || n.includes('burrow')) return 'spawn';
  if (n.includes('death') || n.includes('die')) return 'death';
  if (n.includes('walk') || n.includes('run')) return 'walk';
  if (n.includes('idle') || n.includes('stand') || n.includes('fly')) return 'idle';
  if (n.includes('relentless') || n.includes('retreat') || n.includes('hit')) return 'relentless';
  if (n.includes('skill') || n.includes('leap') || n.includes('roar')) return 'skill';
  return 'attack';
}

function renderTemplateAndRoleUI() {
  const P = window.SW3_PRESETS;
  if (!P) return;
  const clip = activeClipObj();
  const roleId = inferClipRole(state.activeClip, clip);
  const roleObj = P.MOD_ROLES.find(r => r.id === roleId) || P.MOD_ROLES[0];
  if ($('roleBadgeLbl')) $('roleBadgeLbl').textContent = roleObj.label;
  if ($('chkLoop')) $('chkLoop').checked = !!state.loop;
  if ($('btnSoilMask')) $('btnSoilMask').classList.toggle('active', !!state.soilMask);

  const rc = $('roleChips');
  if (rc) {
    rc.innerHTML = '';
    for (const r of P.MOD_ROLES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bone-chip' + (r.id === roleObj.id ? ' active' : '');
      btn.textContent = r.label;
      btn.onclick = () => {
        pushUndo();
        const c = activeClipObj();
        c.role = r.id;
        c.loop = r.loop;
        state.loop = r.loop;
        syncAllUI();
        saveLocal();
        toast(`Role: ${r.label}${r.loop ? ' (Loop)' : ' (One-shot)'} — tip name: ${r.defaultName}`);
      };
      rc.appendChild(btn);
    }
  }

  const fc = $('tplFilterChips');
  if (fc) {
    fc.innerHTML = '';
    const filters = [
      { id: 'all', label: 'All (14)' },
      { id: 'spawn', label: 'Spawn' },
      { id: 'combat', label: 'Combat' },
      { id: 'motion', label: 'Loop' },
      { id: 'reaction', label: 'React/Death' }
    ];
    for (const f of filters) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bone-chip' + (state.tplFilter === f.id ? ' active' : '');
      btn.textContent = f.label;
      btn.onclick = () => { state.tplFilter = f.id; renderTemplateAndRoleUI(); };
      fc.appendChild(btn);
    }
  }

  const grid = $('templateGrid');
  if (grid) {
    grid.innerHTML = '';
    const items = state.tplFilter === 'all' ? P.TEMPLATES : P.TEMPLATES.filter(t => t.tag === state.tplFilter);
    for (const tpl of items) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'tpl-card';
      card.innerHTML = `<div class="tpl-name"><span>${tpl.name}</span><span class="tpl-tag ${tpl.tag}">${tpl.tagLabel}</span></div><div class="tpl-meta">${tpl.desc}</div>`;
      card.onclick = () => {
        pushUndo();
        const built = tpl.build(curRig().bones);
        const addNew = $('chkTplNewClip') && $('chkTplNewClip').checked;
        if (addNew) {
          const base = tpl.suggestedClip || tpl.id;
          let name = base, idx = 2;
          while (state.clips[name]) name = `${base}_${idx++}`;
          state.clips[name] = built;
          state.activeClip = name;
        } else {
          state.clips[state.activeClip] = built;
        }
        state.loop = !!built.loop;
        if (tpl.soilAuto) state.soilMask = true;
        state.time = 0;
        state.playing = true;
        $('btnPlay').textContent = 'Pause';
        syncAllUI();
        saveLocal();
        toast(`Applied ${tpl.name}${tpl.soilAuto ? ' (Soil mask ON)' : ''}`);
      };
      grid.appendChild(card);
    }
  }
}

function syncAllUI() {
  syncHUD();
  renderBoneChips();
  renderClipList();
  renderTemplateAndRoleUI();
  renderSlotToggles();
  renderStage();
  renderTimeline();
}

// Multi-touch Pointer Controls (Simultaneous Pinch-Zoom + Two-Finger Pan!)
let activePtrs = new Map(), dragState = null;

canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  const rect = canvas.getBoundingClientRect();
  const px = e.clientX - rect.left, py = e.clientY - rect.top;
  activePtrs.set(e.pointerId, { x: px, y: py });

  if (activePtrs.size === 2) {
    const pts = [...activePtrs.values()];
    dragState = {
      mode: 'pinchPan',
      startDist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
      startMidX: (pts[0].x + pts[1].x) * 0.5,
      startMidY: (pts[0].y + pts[1].y) * 0.5,
      startZoom: state.zoom,
      startCamX: state.camX,
      startCamY: state.camY
    };
    return;
  }
  if (state.tool === 'pan') {
    dragState = { mode: 'pan', sx: px, sy: py, camX: state.camX, camY: state.camY };
    return;
  }

  const world = computeWorldPose(state.time);
  if (state.tool === 'ik') {
    let bestChain = null, bestD = 34;
    for (const ch of IK_CHAINS) {
      const tip = world.map[ch.tip];
      if (!tip || !world.map[ch.upper] || !world.map[ch.lower]) continue;
      const p = worldToScreen(tip.wx, tip.wy);
      const d = Math.hypot(px - p.x, py - p.y);
      if (d < bestD) { bestD = d; bestChain = ch; }
    }
    if (bestChain) {
      state.selectedBone = bestChain.upper;
      pushUndo();
      dragState = { mode: 'ik', chain: bestChain };
      syncHUD(); renderBoneChips();
      return;
    }
  }

  let bestName = null, bestD = 34;
  for (const node of world.list) {
    const nm = node.def.name;
    if (!isBoneClickable(nm)) continue;
    const p1 = worldToScreen(node.wx, node.wy), p2 = worldToScreen(node.ex, node.ey);
    const dp = Math.hypot(px - p1.x, py - p1.y);
    const ds = node.len > 2 ? distToSeg(px, py, p1.x, p1.y, p2.x, p2.y) : 999;
    // Give foot/hand/head joints priority so tapping minerfoot1/minerfoot2 never selects the shin!
    const bias = isFootOrHandBone(nm) ? 0.58 : 0.85;
    const d = Math.min(dp * bias, ds);
    if (d < bestD) { bestD = d; bestName = nm; }
  }
  if (bestName && bestName !== state.selectedBone) { state.selectedBone = bestName; syncAllUI(); }

  const node = world.map[state.selectedBone];
  if (!node) return;
  const pivotS = worldToScreen(node.wx, node.wy);
  pushUndo();
  const initAng = Math.atan2(py - pivotS.y, px - pivotS.x);
  dragState = {
    mode: state.tool === 'ik' ? 'rotate' : state.tool,
    bone: state.selectedBone,
    pivotS,
    startAng: initAng,
    prevAng: initAng,
    accumDeg: 0,
    startW: screenToWorld(px, py),
    startPose: getBonePoseAt(state.selectedBone, state.time),
    sx: px, sy: py
  };
});

canvas.addEventListener('pointermove', e => {
  if (!activePtrs.has(e.pointerId)) return;
  const rect = canvas.getBoundingClientRect();
  const px = e.clientX - rect.left, py = e.clientY - rect.top;
  activePtrs.set(e.pointerId, { x: px, y: py });
  if (!dragState) return;

  if (dragState.mode === 'pinchPan' && activePtrs.size >= 2) {
    const pts = [...activePtrs.values()];
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    const midX = (pts[0].x + pts[1].x) * 0.5, midY = (pts[0].y + pts[1].y) * 0.5;
    if (dragState.startDist > 10) state.zoom = Math.max(0.25, Math.min(3.5, dragState.startZoom * (dist / dragState.startDist)));
    const sx = state.flipX ? -1 : 1;
    state.camX = dragState.startCamX - (midX - dragState.startMidX) / (state.zoom * sx);
    state.camY = dragState.startCamY + (midY - dragState.startMidY) / state.zoom;
    scheduleRender(); return;
  }
  if (dragState.mode === 'pan') {
    const sx = state.flipX ? -1 : 1;
    state.camX = dragState.camX - (px - dragState.sx) / (state.zoom * sx);
    state.camY = dragState.camY + (py - dragState.sy) / state.zoom;
    scheduleRender(); return;
  }
  if (dragState.mode === 'ik') {
    const wPos = screenToWorld(px, py);
    solveTwoBoneIK(dragState.chain, wPos.x, wPos.y);
    syncHUDFast(); scheduleRender(); scheduleTimeline(); return;
  }
  if (dragState.mode === 'rotate') {
    const dxp = px - dragState.pivotS.x, dyp = py - dragState.pivotS.y;
    if (Math.hypot(dxp, dyp) < 8) return; // dead-zone near pivot prevents wild angle jumps
    const ang = Math.atan2(dyp, dxp);
    let stepDeg = normDeg((ang - dragState.prevAng) * 180 / Math.PI);
    dragState.prevAng = ang;
    dragState.accumDeg += stepDeg * (state.rotSpeed || 0.4);
    setBoneProp(dragState.bone, 'rot', dragState.startPose.rot + dragState.accumDeg * (state.flipX ? 1 : -1), false);
    syncHUDFast(); scheduleRender(); scheduleTimeline();
  } else if (dragState.mode === 'move') {
    const cw = screenToWorld(px, py);
    setBoneProp(dragState.bone, 'x', dragState.startPose.x + (cw.x - dragState.startW.x), false);
    setBoneProp(dragState.bone, 'y', dragState.startPose.y + (cw.y - dragState.startW.y), false);
    syncHUDFast(); scheduleRender(); scheduleTimeline();
  } else if (dragState.mode === 'scale') {
    setBoneProp(dragState.bone, 'sx', Math.max(0.1, dragState.startPose.sx + (px - dragState.sx) * 0.01), false);
    setBoneProp(dragState.bone, 'sy', Math.max(0.1, dragState.startPose.sy + (dragState.sy - py) * 0.01), false);
    syncHUDFast(); scheduleRender(); scheduleTimeline();
  }
});

function endPtr(e) {
  activePtrs.delete(e.pointerId);
  if (activePtrs.size === 0) {
    if (dragState && dragState.mode !== 'pan' && dragState.mode !== 'pinchPan') { renderBoneChips(); scheduleSizeUpdate(); }
    dragState = null;
  }
}
canvas.addEventListener('pointerup', endPtr);
canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  state.zoom = Math.max(0.25, Math.min(3.5, state.zoom * (e.deltaY < 0 ? 1.12 : 0.89)));
  renderStage();
}, { passive: false });

// Direct Timeline Manipulation: Scrub, Drag HIT, Drag Bone Diamond (◆), Drag Frame Dot (●)
let tlDrag = null;
function tlTimeFromClientX(clientX) {
  const rect = tlCanvas.getBoundingClientRect();
  const dur = Math.max(0.2, activeClipObj().duration || 1);
  const vw = tlViewWindow(dur);
  const u = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  return snapEditTime(Math.max(0, Math.min(dur, vw.start + u * vw.viewDur)));
}
tlCanvas.addEventListener('pointerdown', e => {
  tlCanvas.setPointerCapture(e.pointerId);
  state.playing = false;
  $('btnPlay').textContent = 'Play';
  const rect = tlCanvas.getBoundingClientRect();
  const px = e.clientX - rect.left;
  const py = e.clientY - rect.top;
  const w = Math.max(1, rect.width);
  const h = Math.max(1, rect.height);
  const clip = activeClipObj();
  const dur = Math.max(0.2, clip.duration || 1);
  const vw = tlViewWindow(dur);
  const xOf = t => ((t - vw.start) / vw.viewDur) * w;

  const hitT = getHitTime(clip);
  if (hitT !== null && Math.abs(px - xOf(hitT)) <= 18 && py <= 26) {
    tlDrag = { mode: 'hit', origT: hitT, curT: hitT, moved: false };
    renderTimeline();
    return;
  }
  const boneKeys = getBoneKeyTimes(state.selectedBone, clip);
  const nearBone = boneKeys.find(kt => Math.abs(px - xOf(kt)) <= 14 && Math.abs(py - h * 0.78) <= 18);
  if (nearBone !== undefined) {
    tlDrag = { mode: 'boneKey', origT: nearBone, curT: nearBone, moved: false };
    state.time = nearBone;
    syncVideo(); syncHUD(); renderStage(); renderTimeline();
    return;
  }
  const allKeys = getAllKeyTimes(clip);
  const nearAll = allKeys.find(kt => Math.abs(px - xOf(kt)) <= 13 && Math.abs(py - h * 0.48) <= 14);
  if (nearAll !== undefined) {
    tlDrag = { mode: 'frameKey', origT: nearAll, curT: nearAll, moved: false };
    state.time = nearAll;
    syncVideo(); syncHUD(); renderStage(); renderTimeline();
    return;
  }
  tlDrag = { mode: 'scrub', origT: state.time, curT: state.time, moved: false };
  state.time = tlTimeFromClientX(e.clientX);
  syncVideo(); syncHUD(); renderBoneChips(); renderStage(); renderTimeline();
});
tlCanvas.addEventListener('pointermove', e => {
  if (!tlDrag) return;
  const t = tlTimeFromClientX(e.clientX);
  if (tlDrag.mode === 'scrub') {
    state.time = t;
    syncVideo(); syncHUD(); renderBoneChips(); renderStage(); renderTimeline();
    return;
  }
  if (Math.abs(t - tlDrag.curT) < 0.005) return;
  if (!tlDrag.moved) {
    pushUndo();
    tlDrag.moved = true;
    tlDrag.origBonesJson = JSON.stringify(activeClipObj().bones);
  }
  const clip = activeClipObj();
  if (tlDrag.mode === 'hit') {
    if (!Array.isArray(clip.events)) clip.events = [];
    const ex = clip.events.find(ev => ev && String(ev.name).toLowerCase().includes('hit'));
    if (ex) ex.time = t;
    else clip.events.push({ time: t, name: 'Hit' });
    state.time = t;
  } else if (tlDrag.mode === 'boneKey') {
    clip.bones = JSON.parse(tlDrag.origBonesJson);
    moveBoneKeysAtTime(state.selectedBone, tlDrag.origT, t, clip);
    state.time = t;
  } else if (tlDrag.mode === 'frameKey') {
    clip.bones = JSON.parse(tlDrag.origBonesJson);
    moveAllKeysAtTime(tlDrag.origT, t, clip);
    state.time = t;
  }
  tlDrag.curT = t;
  syncVideo(); syncHUD(); renderStage(); renderTimeline();
});
function endTlDrag() {
  if (!tlDrag) return;
  const finished = tlDrag;
  tlDrag = null;
  if (finished.moved) {
    saveLocal();
    const label = finished.mode === 'hit' ? 'Hit' : (finished.mode === 'boneKey' ? `${state.selectedBone} key` : 'Frame pose');
    toast(`Moved ${label} → ${finished.curT.toFixed(2)}s`);
  }
  syncAllUI();
}
tlCanvas.addEventListener('pointerup', endTlDrag);
tlCanvas.addEventListener('pointercancel', endTlDrag);

function syncVideo() {
  if (refType !== 'video') return;
  const v = $('refVideo');
  if (v && v.readyState >= 1) v.currentTime = Math.min((v.duration || 1) - 0.01, (state.time / Math.max(0.05, activeClipObj().duration)) * (v.duration || 1));
}

let lastMs = 0;
function tick(now) {
  if (state.playing) {
    if (!lastMs) lastMs = now;
    const dt = Math.min(0.1, (now - lastMs) * 0.001) * state.speed;
    lastMs = now;
    const dur = Math.max(0.2, activeClipObj().duration);
    state.time += dt;
    if (state.time >= dur) {
      if (state.loop) state.time %= dur;
      else { state.time = dur; state.playing = false; $('btnPlay').textContent = 'Play'; }
    }
    ensurePlayheadVisible(dur);
    syncVideo(); syncHUD(); renderStage(); renderTimeline();
  } else lastMs = 0;
  requestAnimationFrame(tick);
}

// Spine 4.1.24 Export matching native nuwaxxImportSpineAnimJson
function buildSpine41Export() {
  const rig = curRig();
  const outAnims = {};
  for (const [clipName, clip] of Object.entries(state.clips)) {
    const outBones = {};
    for (const [bName, bt] of Object.entries(clip.bones)) {
      const ob = {};
      for (const tr of ['rotate','translate','scale']) {
        if (!Array.isArray(bt[tr]) || !bt[tr].length) continue;
        const sorted = [...bt[tr]].sort((a,b) => a.time - b.time);
        ob[tr] = sorted.map((k, idx) => {
          const item = { time: round(k.time, 4) };
          if (tr === 'rotate') item.value = round(k.value ?? 0, 3);
          else if (tr === 'translate') { item.x = round(k.x ?? 0, 3); item.y = round(k.y ?? 0, 3); }
          else { item.x = round(k.x ?? 1, 4); item.y = round(k.y ?? 1, 4); }
          if (idx < sorted.length - 1 && k.curve && k.curve !== 'linear') {
            const rc = resolveCurve(k.curve);
            if (rc.kind === 'stepped') item.curve = 'stepped';
            else if (rc.kind === 'bezier') { item.curve = round(rc.c[0],4); item.c2 = round(rc.c[1],4); item.c3 = round(rc.c[2],4); item.c4 = round(rc.c[3],4); }
          }
          return item;
        });
      }
      if (Object.keys(ob).length) outBones[bName] = ob;
    }
    const animObj = { bones: outBones };
    if (Array.isArray(clip.events) && clip.events.length) {
      animObj.events = [...clip.events].sort((a,b) => a.time - b.time).map(ev => ({ time: round(ev.time, 4), name: String(ev.name || 'Hit') }));
    }
    outAnims[clipName] = animObj;
  }
  return {
    skeleton: { hash: rig.skeleton.hash, spine: '4.1.24', x: -107.33, y: -4.62, width: 397.42, height: 504.50 },
    bones: rig.bones.map(b => ({ name: b.name, ...(b.parent ? { parent: b.parent } : {}), ...(b.length ? { length: b.length } : {}), x: b.x, y: b.y, rotation: b.rotation, scaleX: b.scaleX, scaleY: b.scaleY })),
    animations: outAnims
  };
}

async function exportJson() {
  const text = JSON.stringify(buildSpine41Export(), null, 2);
  if (text.length > 6 * 1024 * 1024) return toast('File exceeds 6 MB mod menu limit!');
  const safe = (state.activeClip || 'sw3_anim').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `${safe}.json`;
  const blob = new Blob([text], { type: 'application/json' });

  // Mobile native share sheet if available (lets user send directly to ZArchiver / SW3Mods)
  try {
    const file = new File([blob], filename, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      toast(`Shared ${filename}`);
      return;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  toast(`Exported ${filename} (${(text.length/1024).toFixed(1)} KB)`);
}

function normalizeCurveImport(k) {
  if (!k || k.curve === undefined) return 'linear';
  if (typeof k.curve === 'string') return k.curve.toLowerCase() === 'stepped' ? 'stepped' : 'linear';
  if (typeof k.curve === 'number') return [k.curve, k.c2 ?? 0, k.c3 ?? 1, k.c4 ?? 1];
  if (Array.isArray(k.curve) && k.curve.length >= 4) return k.curve.slice(0, 4);
  return 'linear';
}
function importJsonText(text) {
  const doc = JSON.parse(text);
  if (!doc || !doc.animations) throw new Error('Missing "animations" object');
  pushUndo();
  const out = {};
  for (const [name, anim] of Object.entries(doc.animations)) {
    const bonesOut = {}; let maxT = 0.25;
    for (const [bn, tr] of Object.entries(anim.bones || {})) {
      const bo = {};
      if (Array.isArray(tr.rotate) && tr.rotate.length) bo.rotate = tr.rotate.map(k => { const t=Math.max(0,+k.time||0); maxT=Math.max(maxT,t); return { time:t, value:+(k.value??k.angle??0), curve:normalizeCurveImport(k) }; }).sort((a,b)=>a.time-b.time);
      if (Array.isArray(tr.translate) && tr.translate.length) bo.translate = tr.translate.map(k => { const t=Math.max(0,+k.time||0); maxT=Math.max(maxT,t); return { time:t, x:+(k.x??0), y:+(k.y??0), curve:normalizeCurveImport(k) }; }).sort((a,b)=>a.time-b.time);
      if (Array.isArray(tr.scale) && tr.scale.length) bo.scale = tr.scale.map(k => { const t=Math.max(0,+k.time||0); maxT=Math.max(maxT,t); return { time:t, x:+(k.x??1), y:+(k.y??1), curve:normalizeCurveImport(k) }; }).sort((a,b)=>a.time-b.time);
      if (Object.keys(bo).length) bonesOut[bn] = bo;
    }
    const events = Array.isArray(anim.events) ? anim.events.map(ev => { const t=Math.max(0,+ev.time||0); maxT=Math.max(maxT,t); return { time:t, name:String(ev.name||'Hit') }; }) : [];
    out[name] = { duration: round(maxT, 2), events, bones: bonesOut };
  }
  const names = Object.keys(out);
  if (!names.length) throw new Error('No clips found');
  state.clips = out; state.activeClip = names[0]; state.time = 0;
  syncAllUI(); saveLocal();
  toast(`Imported ${names.length} clip(s): ${names[0]}`);
}

// Bindings
function bindRangeNum(rId, nId, fn) {
  const r = $(rId), n = $(nId);
  r.addEventListener('input', () => { n.value = r.value; fn(parseFloat(r.value) || 0); });
  n.addEventListener('change', () => { r.value = n.value; fn(parseFloat(n.value) || 0); });
}
bindRangeNum('rngRot','inpRot', v => { setBoneProp(state.selectedBone,'rot',v); syncAllUI(); });
bindRangeNum('rngX','inpX', v => { setBoneProp(state.selectedBone,'x',v); syncAllUI(); });
bindRangeNum('rngY','inpY', v => { setBoneProp(state.selectedBone,'y',v); syncAllUI(); });
bindRangeNum('rngSx','inpSx', v => { setBoneProp(state.selectedBone,'sx',v); syncAllUI(); });
bindRangeNum('rngSy','inpSy', v => { setBoneProp(state.selectedBone,'sy',v); syncAllUI(); });
let _lastDurUndoMs = 0;
bindRangeNum('rngDuration','inpDuration', v => {
  const now = performance.now();
  if (now - _lastDurUndoMs > 450) { pushUndo(); _lastDurUndoMs = now; }
  adjustClipDuration(v, !!state.stretchOnDur);
  syncAllUI(); saveLocal();
});
bindRangeNum('rngHitTime','inpHitTime', v => setHitAt(v));
bindRangeNum('rngRefOp','inpRefOp', v => { state.refOpacity = Math.max(0, Math.min(1, v)); renderStage(); });
bindRangeNum('rngRefScale','inpRefScale', v => { state.refScale = Math.max(0.1, v); renderStage(); });

function setHitAt(t) {
  pushUndo();
  const c = activeClipObj();
  const st = snapTime(Math.max(0, Math.min(c.duration, t)));
  if (!Array.isArray(c.events)) c.events = [];
  const ex = c.events.find(e => e && String(e.name).toLowerCase().includes('hit'));
  if (ex) ex.time = st; else c.events.push({ time: st, name: 'Hit' });
  syncAllUI(); saveLocal();
}

const TOOL_IDS = { ik: 'toolIK', rotate: 'toolRotate', move: 'toolMove', scale: 'toolScale', pan: 'toolPan' };
function setTool(t) {
  const id = TOOL_IDS[t] || 'toolRotate';
  state.tool = TOOL_IDS[t] ? t : 'rotate';
  document.querySelectorAll('#toolIK,#toolRotate,#toolMove,#toolScale,#toolPan').forEach(b => b.classList.remove('active'));
  if ($(id)) $(id).classList.add('active');
  renderStage();
}
for (const [t, id] of Object.entries(TOOL_IDS)) {
  $(id).onclick = () => setTool(t);
}
if ($('btnSoilMask')) {
  $('btnSoilMask').onclick = () => {
    state.soilMask = !state.soilMask;
    $('btnSoilMask').classList.toggle('active', state.soilMask);
    renderStage();
    toast(state.soilMask ? 'Soil ground mask ON (y < 0 hidden)' : 'Soil ground mask OFF');
  };
}
$('btnZoomIn').onclick = () => { state.zoom = Math.min(3.5, state.zoom * 1.18); renderStage(); };
$('btnZoomOut').onclick = () => { state.zoom = Math.max(0.25, state.zoom * 0.84); renderStage(); };
$('btnResetView').onclick = () => { fitCameraToRig(); scheduleRender(); toast('View fitted'); };
$('btnOnion').onclick = () => { state.onion = !state.onion; $('btnOnion').classList.toggle('active', state.onion); renderStage(); };
$('btnToggleShield').onclick = () => {
  const keys = ['Arrow1', 'jugg/jugger-shield2'];
  const anyOn = keys.some(k => !state.hiddenSlots[k]);
  keys.forEach(k => state.hiddenSlots[k] = anyOn);
  $('btnToggleShield').classList.toggle('active', anyOn);
  renderSlotToggles(); renderStage();
  toast(anyOn ? 'Shields hidden' : 'Shields shown');
};
function setPanelOpen(open) {
  const ws = $('workspace');
  ws.classList.toggle('collapsed', !open);
  $('btnTogglePanel').classList.toggle('active', open);
  $('btnTogglePanel').textContent = open ? 'Close' : 'Edit Panel';
  setTimeout(() => { resizeCanvases(); renderStage(); renderTimeline(); }, 230);
}
function togglePanel() {
  const isClosed = $('workspace').classList.contains('collapsed');
  setPanelOpen(isClosed);
}
$('btnTogglePanel').onclick = togglePanel;
$('btnClosePanel').onclick = () => setPanelOpen(false);
$('sheetGrab').onclick = () => setPanelOpen(false);
$('btnExpandPanel').onclick = () => {
  state.panelTall = !state.panelTall;
  $('inspector').classList.toggle('tall', state.panelTall);
  $('btnExpandPanel').textContent = state.panelTall ? 'Short' : 'Tall';
  setTimeout(() => { resizeCanvases(); renderStage(); }, 220);
};

// Bone Layer toggles (Main / Detail / All)
function setBoneLayer(lyr) {
  state.boneLayer = lyr;
  $('btnLayerMain').classList.toggle('active', lyr === 'main');
  $('btnLayerDetail').classList.toggle('active', lyr === 'detail');
  $('btnLayerAll').classList.toggle('active', lyr === 'all');
  renderStage();
  toast(lyr === 'main' ? 'Layer 1: Main bones only' : lyr === 'detail' ? 'Layer 2: Detail bones only' : 'All bone layers clickable');
}
$('btnLayerMain').onclick = () => setBoneLayer('main');
$('btnLayerDetail').onclick = () => setBoneLayer('detail');
$('btnLayerAll').onclick = () => setBoneLayer('all');

// Rotation speed controls
function setRotSpeed(val, label) {
  state.rotSpeed = val;
  $('rotSpeedLbl').textContent = `${label} (${val}×)`;
  $('btnSpdFine').classList.toggle('active', val === 0.15);
  $('btnSpdSmooth').classList.toggle('active', val === 0.4);
  $('btnSpdNormal').classList.toggle('active', val === 1.0);
  toast(`Rotate speed: ${label} (${val}×)`);
}
$('btnSpdFine').onclick = () => setRotSpeed(0.15, 'Fine');
$('btnSpdSmooth').onclick = () => setRotSpeed(0.4, 'Smooth');
$('btnSpdNormal').onclick = () => setRotSpeed(1.0, 'Fast');

document.querySelectorAll('.insp-tabs button').forEach(btn => {
  btn.onclick = () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.insp-tabs button').forEach(b => b.classList.toggle('active', b === btn));
    for (const id of ['bones','key','clips','model']) $('tab-' + id).style.display = id === tab ? 'flex' : 'none';
  };
});

function fitCameraToRig() {
  const skel = curRig().skeleton;
  const stage = $('stage');
  const sw = Math.max(240, stage.clientWidth || 360);
  const sh = Math.max(220, stage.clientHeight || 400);
  const bw = Math.max(180, skel.width || 350);
  const bh = Math.max(220, skel.height || 450);
  const z = Math.min((sw * 0.78) / bw, (sh * 0.80) / bh);
  state.zoom = Math.max(0.22, Math.min(1.6, z));
  state.camX = (skel.x || 0) + bw * 0.5;
  state.camY = (skel.y || 0) + bh * 0.45;
}

$('unitSelect').onchange = e => {
  const [rk, sk] = e.target.value.split(':');
  if (!UNITS_BUNDLE[rk] || !UNITS_BUNDLE[rk].skins[sk]) return;
  state.rigKey = rk;
  state.skin = sk;
  state.hiddenSlots = {};
  if (!curRig().bones.some(b => b.name === state.selectedBone)) {
    const preferred = ['pickaxe1', 'minerhead1', 'torso', 'body', 'root'];
    state.selectedBone = preferred.find(n => curRig().bones.some(b => b.name === n)) || curRig().bones[0].name;
  }
  fitCameraToRig();
  syncAllUI(); saveLocal();
  const label = sk === 'default' ? curRig().label : `${curRig().label} · ${sk.replace(/_/g, ' ')}`;
  toast(`Loaded ${label}`);
};
$('clipNameInput').onchange = e => renameActiveClip(e.target.value);
$('btnUndo').onclick = () => { if (!undoStack.length) return toast('Nothing to undo'); redoStack.push(JSON.stringify({ clips: state.clips, activeClip: state.activeClip })); applySnap(undoStack.pop()); };
$('btnRedo').onclick = () => { if (!redoStack.length) return toast('Nothing to redo'); undoStack.push(JSON.stringify({ clips: state.clips, activeClip: state.activeClip })); applySnap(redoStack.pop()); };
$('btnExport').onclick = exportJson;
if ($('btnPreviewJson')) {
  $('btnPreviewJson').onclick = () => {
    const text = JSON.stringify(buildSpine41Export(), null, 2);
    if ($('jsonPreviewArea')) $('jsonPreviewArea').value = text;
    if ($('jsonModal')) $('jsonModal').classList.add('open');
    if (text.length > 6 * 1024 * 1024) toast('Warning: exceeds 6 MB mod menu limit!');
  };
}
if ($('btnCloseJsonX')) $('btnCloseJsonX').onclick = () => $('jsonModal').classList.remove('open');
if ($('jsonModal')) $('jsonModal').addEventListener('click', e => { if (e.target === $('jsonModal')) $('jsonModal').classList.remove('open'); });
if ($('btnShareFromModal')) $('btnShareFromModal').onclick = exportJson;
if ($('btnCopyJson')) {
  $('btnCopyJson').onclick = async () => {
    const area = $('jsonPreviewArea');
    if (!area) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(area.value);
        toast(`Copied JSON (${(area.value.length / 1024).toFixed(1)} KB)`);
        return;
      }
    } catch (_) {}
    area.focus();
    area.select();
    try {
      document.execCommand('copy');
      toast(`Copied JSON (${(area.value.length / 1024).toFixed(1)} KB)`);
    } catch (_) {
      toast('Select text & copy manually');
    }
  };
}
$('btnImport').onclick = () => $('fileImportJson').click();
$('fileImportJson').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => { try { importJsonText(String(r.result)); } catch (err) { toast('Import error: ' + err.message); } };
  r.readAsText(f); e.target.value = '';
};
const GUIDE_STEPS = [
  {
    title: '1. Pick a Unit & Move the View',
    body: '<p>Use the <strong>Unit Dropdown</strong> at the top-left to switch between <strong>58 real Stick War Saga skins</strong> across 11 rigs (Juggerknight, Swordwrath, Spearton, Miner, Giant, Crawler, Ripptor, Zombie, and more).</p><ul><li><strong>Pinch with 2 fingers</strong> to zoom in/out anytime.</li><li>Tap <strong>FIT</strong> on the left rail to center the unit on screen.</li></ul>'
  },
  {
    title: '2. Bone Layers (No Accidental Clicks!)',
    body: '<p>Tap the <strong>Main / Detail / All</strong> pill at the top-right:</p><ul><li><strong>Main (Layer 1 — Default):</strong> Core body, torso, head, arms, legs, <strong>feet (foot1/foot2)</strong>, and weapons.</li><li><strong>Detail (Layer 2):</strong> Capes, pauldrons, shields, bags, and extra chains. Switch here only when you want to animate accessories!</li></ul>'
  },
  {
    title: '3. Selecting & Rotating Feet or Limbs',
    body: '<p><strong>Rotate</strong> is active by default so tapping <strong>minerfoot1</strong> or <strong>minerfoot2</strong> selects and rotates that exact foot (green dots highlight feet &amp; hands).</p><ul><li>Open <strong>Edit Panel → Pose</strong> to change <strong>Rotate Drag Speed</strong> (<strong>Fine 0.15×</strong>, <strong>Smooth 0.4×</strong>, or <strong>Fast 1.0×</strong>).</li><li>Use the quick bone chips to pick any bone accurately even on small phone screens.</li></ul>'
  },
  {
    title: '4. Tools & Closing the Edit Panel',
    body: '<ul><li><strong>ROT:</strong> Rotate one bone smoothly.</li><li><strong>MOV / SCL:</strong> Slide or stretch a bone.</li><li><strong>IK Pull:</strong> Drag wrists/feet to auto-bend elbows &amp; knees.</li><li>Tap <strong>✕ Close</strong> at the top of the Edit Panel (or <strong>Tall / Short</strong> on portrait phones) to free up your full canvas.</li></ul>'
  },
  {
    title: '5. Keyframes, Loops & Hit Timing',
    body: '<ul><li>Drag the bottom timeline (or tap <strong>-1f / +1f</strong>) to pick a frame, pose the unit, and a keyframe is saved automatically.</li><li>Open <strong>Edit Panel → Timing</strong> to change the easing curve, tap <strong>Copy 0s → End</strong> for a clean loop, and tap <strong>Set Hit at Current Time</strong> on the exact attack impact frame!</li></ul>'
  },
  {
    title: '6. Export JSON to SW3 Mod Menu',
    body: '<ul><li>Tap <strong>Export JSON</strong> at the top-right. The file uses Spine <strong>4.1.24</strong> format with auto <code>posScale = 0.01</code> and checks the <strong>6 MB</strong> limit.</li><li>Move the file to <code>/storage/emulated/0/SW3Mods/anims/</code>.</li><li>In game: <strong>Mod Menu → Lab Studio → Animations → Scan /SW3Mods/anims</strong>.</li></ul>'
  }
];
let guideIdx = 0;
function renderGuide() {
  const s = GUIDE_STEPS[guideIdx];
  $('guideCard').innerHTML = `<h4>${s.title}</h4>${s.body}`;
  $('guideStepLbl').textContent = `Step ${guideIdx + 1} / ${GUIDE_STEPS.length}`;
  $('btnGuidePrev').disabled = guideIdx === 0;
  $('btnGuideNext').textContent = guideIdx === GUIDE_STEPS.length - 1 ? 'Done ✓' : 'Next →';
  const dots = $('guideDots'); dots.innerHTML = '';
  GUIDE_STEPS.forEach((_, i) => {
    const d = document.createElement('div');
    d.className = 'guide-dot' + (i === guideIdx ? ' active' : '');
    d.onclick = () => { guideIdx = i; renderGuide(); };
    dots.appendChild(d);
  });
}
$('btnHelp').onclick = () => { guideIdx = 0; renderGuide(); $('helpModal').classList.add('open'); };
$('btnCloseHelp').onclick = () => $('helpModal').classList.remove('open');
$('btnCloseHelpX').onclick = () => $('helpModal').classList.remove('open');
$('btnGuidePrev').onclick = () => { if (guideIdx > 0) { guideIdx--; renderGuide(); } };
$('btnGuideNext').onclick = () => {
  if (guideIdx < GUIDE_STEPS.length - 1) { guideIdx++; renderGuide(); }
  else { $('helpModal').classList.remove('open'); }
};
$('helpModal').addEventListener('click', e => { if (e.target === $('helpModal')) $('helpModal').classList.remove('open'); });

$('btnResetBone').onclick = () => { pushUndo(); setBoneProp(state.selectedBone,'rot',0,false); setBoneProp(state.selectedBone,'x',0,false); setBoneProp(state.selectedBone,'y',0,false); setBoneProp(state.selectedBone,'sx',1,false); setBoneProp(state.selectedBone,'sy',1,false); syncAllUI(); };
$('btnCopyPose').onclick = () => { state.copiedPose = Object.fromEntries(curRig().bones.map(b => [b.name, getBonePoseAt(b.name, state.time)])); toast('Pose copied'); };
$('btnPastePose').onclick = () => {
  if (!state.copiedPose) return toast('Copy a pose first');
  pushUndo(); const c = activeClipObj();
  for (const [bn, p] of Object.entries(state.copiedPose)) {
    if (!c.bones[bn]) c.bones[bn] = {};
    upsertKey(c.bones[bn],'rotate',state.time,{ value: round(p.rot,2) });
    upsertKey(c.bones[bn],'translate',state.time,{ x: round(p.x,2), y: round(p.y,2) });
    upsertKey(c.bones[bn],'scale',state.time,{ x: round(p.sx,3), y: round(p.sy,3) });
  }
  syncAllUI(); saveLocal(); toast('Pose pasted');
};
$('btnMirrorPose').onclick = () => {
  pushUndo(); const c = activeClipObj();
  for (const [a,b] of [['minerarm1','minerarm3'],['minerarm2','minerarm4'],['minerleg2','minerleg4'],['minerleg1','minerleg3'],['minerfoot1','minerfoot2']]) {
    const pa = getBonePoseAt(a, state.time, c), pb = getBonePoseAt(b, state.time, c);
    if (!c.bones[a]) c.bones[a] = {}; if (!c.bones[b]) c.bones[b] = {};
    upsertKey(c.bones[a],'rotate',state.time,{ value: round(pb.rot,2) });
    upsertKey(c.bones[b],'rotate',state.time,{ value: round(pa.rot,2) });
  }
  syncAllUI(); saveLocal(); toast('Mirrored L/R limbs');
};
$('btnResetPose').onclick = () => {
  pushUndo(); const c = activeClipObj();
  for (const b of curRig().bones) if (c.bones[b.name]) { upsertKey(c.bones[b.name],'rotate',state.time,{ value: 0 }); upsertKey(c.bones[b.name],'translate',state.time,{ x: 0, y: 0 }); }
  syncAllUI(); saveLocal(); toast('Pose reset');
};

document.querySelectorAll('.curve-btn').forEach(btn => {
  btn.onclick = () => {
    state.activeCurve = btn.dataset.curve;
    const bt = activeClipObj().bones[state.selectedBone];
    if (bt) for (const tr of ['rotate','translate','scale']) {
      const kf = bt[tr] && bt[tr].find(k => Math.abs(k.time - state.time) < 0.015);
      if (kf) kf.curve = state.activeCurve;
    }
    syncHUD(); saveLocal();
  };
});
$('btnLoopPose').onclick = () => {
  pushUndo();
  const c = activeClipObj(), endT = c.duration;
  for (const [bn, bt] of Object.entries(c.bones)) {
    const p0 = getBonePoseAt(bn, 0, c);
    if (bt.rotate) upsertKey(bt, 'rotate', endT, { value: round(p0.rot, 2) }, 'linear');
    if (bt.translate) upsertKey(bt, 'translate', endT, { x: round(p0.x, 2), y: round(p0.y, 2) }, 'linear');
    if (bt.scale) upsertKey(bt, 'scale', endT, { x: round(p0.sx, 3), y: round(p0.sy, 3) }, 'linear');
  }
  syncAllUI(); saveLocal(); toast('Copied 0s pose to end for clean loop');
};
function quickExtendDur(delta) {
  pushUndo();
  const c = activeClipObj();
  adjustClipDuration((c.duration || 1) + delta, false);
  syncAllUI(); saveLocal();
  toast(`Duration: ${c.duration.toFixed(2)}s`);
}
function trimClipToContent() {
  pushUndo();
  const c = activeClipObj();
  const lastT = getLastContentTime(c);
  adjustClipDuration(lastT, false);
  syncAllUI(); saveLocal();
  toast(`Trimmed to ${c.duration.toFixed(2)}s`);
}
function bindDurBtns(minusId, plus05Id, plus1Id, trimId) {
  if ($(minusId)) $(minusId).onclick = () => quickExtendDur(-0.5);
  if ($(plus05Id)) $(plus05Id).onclick = () => quickExtendDur(0.5);
  if ($(plus1Id)) $(plus1Id).onclick = () => quickExtendDur(1.0);
  if ($(trimId)) $(trimId).onclick = trimClipToContent;
}
bindDurBtns('btnDurMinus05', 'btnDurPlus05', 'btnDurPlus1', 'btnDurTrim');
bindDurBtns('btnClipDurMinus05', 'btnClipDurPlus05', 'btnClipDurPlus1', 'btnClipDurTrim');
if ($('btnTlMinus05')) $('btnTlMinus05').onclick = () => quickExtendDur(-0.5);
if ($('btnTlPlus05')) $('btnTlPlus05').onclick = () => quickExtendDur(0.5);
if ($('btnTlZoom')) {
  $('btnTlZoom').onclick = () => {
    state.tlZoom = state.tlZoom === 1 ? 2 : (state.tlZoom === 2 ? 4 : 1);
    ensurePlayheadVisible(activeClipObj().duration);
    updateTlScrollUI(); renderTimeline();
    toast(`Timeline zoom: ${state.tlZoom}×`);
  };
}
if ($('tlScrollBar')) {
  $('tlScrollBar').oninput = e => {
    state.tlScroll = Math.max(0, Math.min(1, parseFloat(e.target.value) || 0));
    renderTimeline();
  };
}
if ($('chkStretchOnDur')) {
  $('chkStretchOnDur').onchange = e => {
    state.stretchOnDur = e.target.checked;
    toast(state.stretchOnDur ? 'Editing Dur now stretches all keys' : 'Editing Dur trims/extends end only');
  };
}
document.querySelectorAll('.retime-btn').forEach(btn => {
  btn.onclick = () => {
    const scale = parseFloat(btn.dataset.scale) || 1;
    pushUndo();
    const c = activeClipObj();
    adjustClipDuration(c.duration * scale, true);
    syncAllUI(); saveLocal();
    toast(`Scaled clip ${scale}× → ${c.duration.toFixed(2)}s`);
  };
});
document.querySelectorAll('#snapChips .bone-chip').forEach(btn => {
  btn.onclick = () => {
    const raw = btn.dataset.snap;
    state.snapStep = raw === 'frame' ? 'frame' : (parseFloat(raw) || 0.01);
    syncHUD();
    toast(`Snap: ${raw === 'frame' ? '1f (30fps)' : `${state.snapStep}s`}`);
  };
});
if ($('btnInsertHold')) {
  $('btnInsertHold').onclick = () => {
    pushUndo();
    const c = activeClipObj(), cut = state.time, add = 0.2;
    for (const bt of Object.values(c.bones)) {
      for (const tr of ['rotate', 'translate', 'scale']) {
        if (Array.isArray(bt[tr])) bt[tr].forEach(k => { if (k.time > cut + 0.005) k.time = snapTime(k.time + add); });
      }
    }
    if (Array.isArray(c.events)) c.events.forEach(ev => { if (ev.time > cut + 0.005) ev.time = snapTime(ev.time + add); });
    c.duration = Math.min(60, round((c.duration || 1) + add, 2));
    syncAllUI(); saveLocal();
    toast(`Inserted +${add.toFixed(1)}s hold @ ${cut.toFixed(2)}s`);
  };
}
if ($('btnRemoveHold')) {
  $('btnRemoveHold').onclick = () => {
    pushUndo();
    const c = activeClipObj(), cut = state.time, sub = 0.1;
    for (const bt of Object.values(c.bones)) {
      for (const tr of ['rotate', 'translate', 'scale']) {
        if (Array.isArray(bt[tr])) bt[tr].forEach(k => {
          if (k.time > cut + 0.005) k.time = snapTime(Math.max(cut + 0.01, k.time - sub));
        });
      }
    }
    if (Array.isArray(c.events)) c.events.forEach(ev => {
      if (ev.time > cut + 0.005) ev.time = snapTime(Math.max(cut + 0.01, ev.time - sub));
    });
    c.duration = Math.max(0.2, Math.max(getLastContentTime(c), round((c.duration || 1) - sub, 2)));
    syncAllUI(); saveLocal();
    toast(`Tightened -${sub.toFixed(1)}s after ${cut.toFixed(2)}s`);
  };
}
if ($('btnShiftBack')) {
  $('btnShiftBack').onclick = () => {
    const c = activeClipObj();
    const all = getAllKeyTimes(c);
    if (!all.length) return toast('No keys to shift');
    const shift = Math.min(0.05, all[0]);
    if (shift <= 0.001) return toast('Already starts at 0.00s');
    pushUndo();
    for (const bt of Object.values(c.bones))
      for (const tr of ['rotate', 'translate', 'scale'])
        if (Array.isArray(bt[tr])) bt[tr].forEach(k => k.time = snapTime(k.time - shift));
    if (Array.isArray(c.events)) c.events.forEach(ev => ev.time = snapTime(Math.max(0, ev.time - shift)));
    c.duration = Math.max(0.2, round(c.duration - shift, 2));
    state.time = Math.max(0, state.time - shift);
    syncAllUI(); saveLocal(); toast(`Shifted keys -${shift.toFixed(2)}s`);
  };
}
$('btnShiftKeys').onclick = () => {
  pushUndo();
  const c = activeClipObj();
  for (const bt of Object.values(c.bones))
    for (const tr of ['rotate','translate','scale'])
      if (Array.isArray(bt[tr])) bt[tr].forEach(k => k.time = snapTime(k.time + 0.05));
  if (Array.isArray(c.events)) c.events.forEach(ev => ev.time = snapTime(ev.time + 0.05));
  c.duration = Math.min(60, round(c.duration + 0.05, 2));
  syncAllUI(); saveLocal(); toast('Shifted all keys +0.05s');
};
if ($('btnCopyFrame')) $('btnCopyFrame').onclick = () => { $('btnCopyPose').onclick(); };
if ($('btnPasteFrame')) $('btnPasteFrame').onclick = () => { $('btnPastePose').onclick(); };
if ($('btnReverseClip')) {
  $('btnReverseClip').onclick = () => {
    pushUndo();
    const c = activeClipObj(), dur = Math.max(0.2, c.duration || 1);
    for (const bt of Object.values(c.bones)) {
      for (const tr of ['rotate', 'translate', 'scale']) {
        if (!Array.isArray(bt[tr]) || !bt[tr].length) continue;
        const old = [...bt[tr]].sort((a, b) => a.time - b.time);
        bt[tr] = old.map((k, i) => ({
          ...k,
          time: snapTime(Math.max(0, dur - k.time)),
          curve: i > 0 ? flipCurveDir(old[i - 1].curve) : 'linear'
        })).sort((a, b) => a.time - b.time);
      }
    }
    if (Array.isArray(c.events)) {
      c.events.forEach(ev => ev.time = snapTime(Math.max(0, dur - ev.time)));
      c.events.sort((a, b) => a.time - b.time);
    }
    state.time = 0;
    syncAllUI(); saveLocal();
    toast('Reversed clip & curves!');
  };
}
if ($('btnPingPong')) {
  $('btnPingPong').onclick = () => {
    const c = activeClipObj(), dur = Math.max(0.2, c.duration || 1);
    if (dur * 2 > 60) return toast('Clip too long to ping-pong (>60s)');
    pushUndo();
    for (const bt of Object.values(c.bones)) {
      for (const tr of ['rotate', 'translate', 'scale']) {
        if (!Array.isArray(bt[tr]) || !bt[tr].length) continue;
        const orig = [...bt[tr]].sort((a, b) => a.time - b.time);
        if (orig.length < 2) continue;
        // Outgoing curve of seam key (orig[last]) drives reversed segment back to orig[last - 1]
        orig[orig.length - 1] = { ...orig[orig.length - 1], curve: flipCurveDir(orig[orig.length - 2].curve || 'easeInOut') };
        const mirrored = orig.slice(0, orig.length - 1).reverse().map((k, revIdx) => {
          const origIdx = orig.length - 2 - revIdx;
          return {
            ...k,
            time: snapTime(dur + (dur - k.time)),
            curve: origIdx > 0 ? flipCurveDir(orig[origIdx - 1].curve || 'easeInOut') : 'linear'
          };
        });
        bt[tr] = [...orig, ...mirrored].sort((a, b) => a.time - b.time);
      }
    }
    c.duration = round(dur * 2, 2);
    c.loop = true;
    state.loop = true;
    if ($('chkLoop')) $('chkLoop').checked = true;
    syncAllUI(); saveLocal();
    toast(`Ping-Pong loop created (${c.duration.toFixed(2)}s)`);
  };
}
if ($('btnEaseAll')) {
  $('btnEaseAll').onclick = () => {
    pushUndo();
    const c = activeClipObj();
    for (const bt of Object.values(c.bones)) {
      for (const tr of ['rotate', 'translate', 'scale']) {
        if (!Array.isArray(bt[tr])) continue;
        bt[tr].forEach((k, i) => { if (i < bt[tr].length - 1) k.curve = state.activeCurve; });
      }
    }
    syncAllUI(); saveLocal();
    toast(`Applied "${state.activeCurve}" to all keyframes`);
  };
}
$('btnDelKey').onclick = () => { pushUndo(); if (deleteBoneKeyAt(state.selectedBone, state.time)) { syncAllUI(); saveLocal(); toast('Key deleted'); } };
$('btnDelAllKeysAtT').onclick = () => { pushUndo(); for (const b of curRig().bones) deleteBoneKeyAt(b.name, state.time); syncAllUI(); saveLocal(); toast('Frame cleared'); };
$('btnSetHitNow').onclick = () => { setHitAt(state.time); toast(`Hit @ ${state.time.toFixed(2)}s`); };
$('btnClearHit').onclick = () => { pushUndo(); const c = activeClipObj(); if (Array.isArray(c.events)) c.events = c.events.filter(e => !String(e.name).toLowerCase().includes('hit')); syncAllUI(); saveLocal(); };

$('btnAddClip').onclick = () => { pushUndo(); let i=1; while(state.clips[`Clip_${i}`]) i++; state.clips[`Clip_${i}`]={duration:1,events:[],bones:{}}; state.activeClip=`Clip_${i}`; state.time=0; syncAllUI(); saveLocal(); };
$('chkLoop').onchange = e => {
  state.loop = e.target.checked;
  activeClipObj().loop = state.loop;
  saveLocal();
};
if ($('btnDuplicateClip')) {
  $('btnDuplicateClip').onclick = () => {
    pushUndo();
    const base = state.activeClip || 'Clip';
    let name = `${base}_copy`, idx = 2;
    while (state.clips[name]) name = `${base}_copy${idx++}`;
    state.clips[name] = JSON.parse(JSON.stringify(activeClipObj()));
    state.activeClip = name;
    state.time = 0;
    syncAllUI();
    saveLocal();
    toast(`Duplicated as ${name}`);
  };
}
$('btnClearKeysClip').onclick = () => { pushUndo(); state.clips[state.activeClip] = { duration: 1, events: [], bones: {} }; state.time = 0; syncAllUI(); saveLocal(); toast('Cleared all keyframes'); };

$('chkMesh').onchange = e => { state.showMesh = e.target.checked; renderStage(); };
$('chkBones').onchange = e => { state.showBones = e.target.checked; renderStage(); };
$('chkLabels').onchange = e => { state.showLabels = e.target.checked; renderStage(); };
$('chkFlipX').onchange = e => { state.flipX = e.target.checked; renderStage(); };

$('btnLoadRef').onclick = () => $('fileRefMedia').click();
$('fileRefMedia').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const url = URL.createObjectURL(f);
  if (f.type.startsWith('video/')) { refType='video'; $('refImg').style.display='none'; $('refVideo').src=url; $('refVideo').style.display='block'; }
  else { refType='image'; $('refVideo').style.display='none'; $('refImg').src=url; $('refImg').style.display='block'; }
  renderStage(); e.target.value = '';
};
$('btnClearRef').onclick = () => { refType=null; $('refVideo').style.display='none'; $('refImg').style.display='none'; };

$('btnPlay').onclick = () => { state.playing = !state.playing; $('btnPlay').textContent = state.playing ? 'Pause' : 'Play'; if (state.playing && state.time >= activeClipObj().duration - 0.01) state.time = 0; };
$('btnStart').onclick = () => { state.time=0; state.playing=false; $('btnPlay').textContent='Play'; ensurePlayheadVisible(activeClipObj().duration); syncVideo(); syncAllUI(); };
$('btnStepBack').onclick = () => { state.playing=false; $('btnPlay').textContent='Play'; state.time = snapTime(Math.max(0, state.time - FRAME_DT)); ensurePlayheadVisible(activeClipObj().duration); syncVideo(); syncAllUI(); };
$('btnStepFwd').onclick = () => { state.playing=false; $('btnPlay').textContent='Play'; state.time = snapTime(Math.min(activeClipObj().duration, state.time + FRAME_DT)); ensurePlayheadVisible(activeClipObj().duration); syncVideo(); syncAllUI(); };
$('btnPrevKey').onclick = () => { const prev=[...getAllKeyTimes()].reverse().find(t=>t<state.time-0.015); state.time=prev??0; ensurePlayheadVisible(activeClipObj().duration); syncVideo(); syncAllUI(); };
$('btnNextKey').onclick = () => { const next=getAllKeyTimes().find(t=>t>state.time+0.015); state.time=next??activeClipObj().duration; ensurePlayheadVisible(activeClipObj().duration); syncVideo(); syncAllUI(); };
$('playSpeed').onchange = e => state.speed = parseFloat(e.target.value) || 1;
$('btnAddKey').onclick = () => { pushUndo(); keyFullBone(state.selectedBone, state.time); syncAllUI(); saveLocal(); toast(`Keyed ${state.selectedBone}`); };
$('btnAddAllKey').onclick = () => { pushUndo(); for (const b of curRig().bones) keyFullBone(b.name, state.time); syncAllUI(); saveLocal(); toast('Keyed all bones'); };
$('btnHitMarker').onclick = () => { setHitAt(state.time); toast(`Hit @ ${state.time.toFixed(2)}s`); };

// Desktop / tablet keyboard shortcuts
document.addEventListener('keydown', e => {
  const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.code === 'Space') { e.preventDefault(); $('btnPlay').onclick(); }
  else if (e.code === 'ArrowLeft') {
    e.preventDefault(); state.playing = false; $('btnPlay').textContent = 'Play';
    state.time = snapEditTime(Math.max(0, state.time - (e.shiftKey ? 0.1 : FRAME_DT)));
    ensurePlayheadVisible(activeClipObj().duration); syncVideo(); syncAllUI();
  } else if (e.code === 'ArrowRight') {
    e.preventDefault(); state.playing = false; $('btnPlay').textContent = 'Play';
    state.time = snapEditTime(Math.min(activeClipObj().duration, state.time + (e.shiftKey ? 0.1 : FRAME_DT)));
    ensurePlayheadVisible(activeClipObj().duration); syncVideo(); syncAllUI();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) $('btnRedo').onclick();
    else $('btnUndo').onclick();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault(); $('btnRedo').onclick();
  } else if (e.key.toLowerCase() === 'k' && !e.ctrlKey && !e.metaKey) {
    $('btnAddKey').onclick();
  }
});

if (window.innerWidth <= 900) { $('workspace').classList.add('collapsed'); $('btnTogglePanel').classList.remove('active'); }
window.addEventListener('resize', () => { resizeCanvases(); renderStage(); renderTimeline(); });


// =========================================================================
// Pure-JS Offline .swsmod (ZIP) Reader using DecompressionStream('deflate-raw')
// =========================================================================
async function parseZipEntries(arrayBuffer) {
  const u8 = new Uint8Array(arrayBuffer);
  const dv = new DataView(arrayBuffer);
  // Locate End of Central Directory (PK\x05\x06)
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) {
    if (u8[i] === 0x50 && u8[i+1] === 0x4b && u8[i+2] === 0x05 && u8[i+3] === 0x06) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not a valid .swsmod ZIP archive');
  const cdCount = dv.getUint16(eocd + 10, true);
  let pos = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder('utf-8');
  const files = {};

  for (let idx = 0; idx < cdCount; idx++) {
    if (dv.getUint32(pos, true) !== 0x02014b50) break;
    const method = dv.getUint16(pos + 10, true);
    const csize = dv.getUint32(pos + 20, true);
    const fnLen = dv.getUint16(pos + 28, true);
    const exLen = dv.getUint16(pos + 30, true);
    const cmLen = dv.getUint16(pos + 32, true);
    const lhOff = dv.getUint32(pos + 42, true);
    const name = dec.decode(u8.subarray(pos + 46, pos + 46 + fnLen)).replace(/\\/g, '/');
    pos += 46 + fnLen + exLen + cmLen;

    if (name.endsWith('/')) continue;
    const lfnLen = dv.getUint16(lhOff + 26, true);
    const lexLen = dv.getUint16(lhOff + 28, true);
    const dataStart = lhOff + 30 + lfnLen + lexLen;
    const comp = u8.subarray(dataStart, dataStart + csize);

    if (method === 0) {
      files[name] = comp;
    } else if (method === 8) {
      if (typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        writer.write(comp); writer.close();
        const buf = await new Response(ds.readable).arrayBuffer();
        files[name] = new Uint8Array(buf);
      } else {
        throw new Error('Browser does not support DecompressionStream deflate-raw');
      }
    }
  }
  return files;
}

// Exact baseUnitIdx (0..73) table from native/sw3_8105_catalog.h
const SW3_BASE_UNIT_MAP = {
  0:  ['universal', 'Eclipsor', 'Albowtross'],
  1:  ['universal', 'Archidon', 'Archidon'],
  2:  ['universal', 'Archis', 'Archis'],
  3:  ['universal', 'Atreyos', 'Atreyos'],
  4:  ['bomber', 'default', 'Behemoth Bomber'],
  5:  ['bomber', 'default', 'Bomber'],
  6:  ['ripptor', 'clicky', 'Clicky'],
  7:  ['crawler', 'default', 'Crawler'],
  8:  ['zombie', 'Zombie', 'Dead'],
  9:  ['zombie', 'Zombie', 'Summoned Large Dead'],
  10: ['zombie', 'Zombie-Spearton', 'Spearton Dead'],
  11: ['zombie', 'Zombie', 'Spirit Dead'],
  12: ['zombie', 'Zombie', 'Summoned Dead'],
  13: ['zombie', 'Toxic-Dead', 'Toxic Dead'],
  14: ['universal', 'Eclipsor', 'Eclipsor'],
  15: ['enslaved_giant', 'Enslaved-Giant', 'Enslaved Giant'],
  16: ['universal', 'Miner', 'Enslaved Miner'],
  17: ['giant', 'Giant', 'Giant'],
  18: ['giant_lord', 'Giantlord', 'Giantlord Sightless'],
  19: ['jugg', 'Classic', 'Juggerknight'],
  20: ['giant_lord', 'Giant-Rider-2', 'Kai Rider'],
  21: ['universal', 'Kytchu', 'Kytchu'],
  22: ['universal', 'Lavish', 'Lavish'],
  23: ['zombie', 'Lunar', 'Lunarclops'],
  24: ['universal', 'Magikill', 'Magikill'],
  25: ['universal', 'Magikill', 'Magikill Vampiric'],
  26: ['universal', 'Magikill', 'Magikill Vampiric'],
  27: ['universal', 'Magis', 'Magis'],
  28: ['zombie', 'Zombie-Leader2', 'Marrowkai'],
  29: ['universal', 'Magikill', 'Medusa'],
  30: ['meric', 'mera', 'Mera'],
  31: ['meric', 'classic', 'Meric'],
  32: ['universal', 'Miner', 'Miner'],
  33: ['universal', 'Swordwrath', 'Minion'],
  34: ['ripptor', 'red', 'Riprider'],
  35: ['ripptor', 'ripper', 'Riptor'],
  36: ['universal', 'Shade', 'Shade'],
  37: ['universal', 'Shadowrath', 'Shadowrath'],
  38: ['universal', 'SickleBear', 'Sicklebear'],
  39: ['universal', 'Swordwrath', 'Sicklewrath'],
  40: ['universal', 'Swordwrath', 'Sicklewrath'],
  41: ['universal', 'Swordwrath', 'Sicklewrath'],
  42: ['universal', 'Spearos', 'Spearos'],
  43: ['universal', 'Spearton', 'Spearton'],
  44: ['universal', 'Spearton', 'Golden Spearton'],
  45: ['universal', 'Spearton', 'Spearton Spirit'],
  46: ['universal', 'Spearton', 'Voltaic Spearton'],
  47: ['universal', 'Swordwrath', 'Swordwrath'],
  48: ['meric', 'thera', 'Thera'],
  49: ['universal', 'Trumpet_Man', 'Trumpet Man'],
  50: ['universal', 'Wrathnar', 'Wrathnar'],
  51: ['universal', 'Xiphos', 'Xiphos'],
  52: ['universal', 'King', 'King Zarek'],
  53: ['universal', 'Zilaros', 'Zilaros'],
  54: ['jugg', 'Twins', 'Juggerknight Berserk Brother'],
  55: ['universal', 'King', 'King Zarek'],
  56: ['universal', 'SickleBear', 'Sicklebear'],
  57: ['universal', 'SickleBear', 'Sicklebear'],
  58: ['universal', 'Archis', 'Archis'],
  59: ['universal', 'Atreyos', 'Atreyos'],
  60: ['universal', 'King', 'King Zarek'],
  61: ['universal', 'Kytchu', 'Kytchu'],
  62: ['universal', 'Magis', 'Magis'],
  63: ['zombie', 'Zombie-Leader2', 'Marrowkai'],
  64: ['meric', 'mera', 'Mera'],
  65: ['universal', 'Shade', 'Shade'],
  66: ['universal', 'Spearos', 'Spearos'],
  67: ['meric', 'thera', 'Thera'],
  68: ['universal', 'Wrathnar', 'Wrathnar'],
  69: ['universal', 'Wrathnar', 'Wrathnar'],
  70: ['universal', 'Xiphos', 'Xiphos'],
  71: ['universal', 'Castle_Archidon', 'Castle Archer Militia'],
  72: ['universal', 'Swordwrath', 'Statue'],
  73: ['zombie', 'Toxic-Dead', 'Toxic Dead Militia']
};

function resolveRigForMod(baseUnitIdx, baseName) {
  if (baseUnitIdx !== null && baseUnitIdx !== undefined && baseUnitIdx !== '') {
    const n = Number(baseUnitIdx);
    if (Number.isInteger(n) && SW3_BASE_UNIT_MAP[n]) {
      return SW3_BASE_UNIT_MAP[n];
    }
  }
  const s = (baseName || '').toLowerCase();
  if (/jugg|voidknight|knight/.test(s)) return ['jugg', 'Classic', 'Juggerknight'];
  if (/giantlord|giant lord|kai/.test(s)) return ['giant_lord', 'Giantlord', 'Giant Lord'];
  if (/enslaved/.test(s)) return ['enslaved_giant', 'Enslaved-Giant', 'Enslaved Giant'];
  if (/giant/.test(s)) return ['giant', 'Giant', 'Giant'];
  if (/marrowkai/.test(s)) return ['zombie', 'Zombie-Leader2', 'Marrowkai'];
  if (/lunarclops|lunar/.test(s)) return ['zombie', 'Lunar', 'Lunarclops'];
  if (/toxic/.test(s)) return ['zombie', 'Toxic-Dead', 'Toxic Dead'];
  if (/zombie|dead/.test(s)) return ['zombie', 'Zombie', 'Dead'];
  if (/riprider/.test(s)) return ['ripptor', 'red', 'Riprider'];
  if (/clicky/.test(s)) return ['ripptor', 'clicky', 'Clicky'];
  if (/ripptor|riptor|ripper/.test(s)) return ['ripptor', 'ripper', 'Riptor'];
  if (/bomber|boomer/.test(s)) return ['bomber', 'default', 'Bomber'];
  if (/crawler/.test(s)) return ['crawler', 'default', 'Crawler'];
  if (/mera/.test(s)) return ['meric', 'mera', 'Mera'];
  if (/thera/.test(s)) return ['meric', 'thera', 'Thera'];
  if (/meric/.test(s)) return ['meric', 'classic', 'Meric'];
  if (/hell|fist/.test(s)) return ['hell_fist', 'default', 'Hell Fist'];
  if (/atreyos|adicai/.test(s)) return ['universal', 'Atreyos', 'Atreyos'];
  if (/archis/.test(s)) return ['universal', 'Archis', 'Archis'];
  if (/kytchu/.test(s)) return ['universal', 'Kytchu', 'Kytchu'];
  if (/magis/.test(s)) return ['universal', 'Magis', 'Magis'];
  if (/spearos/.test(s)) return ['universal', 'Spearos', 'Spearos'];
  if (/wrathnar/.test(s)) return ['universal', 'Wrathnar', 'Wrathnar'];
  if (/xiphos/.test(s)) return ['universal', 'Xiphos', 'Xiphos'];
  if (/zilaros/.test(s)) return ['universal', 'Zilaros', 'Zilaros'];
  if (/spearton/.test(s)) return ['universal', 'Spearton', 'Spearton'];
  if (/archidon|eclipsor|albowtross/.test(s)) return ['universal', 'Archidon', 'Archidon'];
  if (/magikill/.test(s)) return ['universal', 'Magikill', 'Magikill'];
  if (/miner/.test(s)) return ['universal', 'Miner', 'Miner'];
  return null;
}


// =========================================================================
// v7 Built-in 1,181 Game Texture Library + 2,804 equipGuid Resolver
// =========================================================================
const _texImgCache = {};
const _regNormIndex = {};
for (const k of Object.keys(EQUIP_PACK.regions || {})) {
  const nk = k.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (nk && !_regNormIndex[nk]) _regNormIndex[nk] = k;
  const lk = k.toLowerCase();
  if (!_regNormIndex[lk]) _regNormIndex[lk] = k;
}
function getBuiltinRegionKey(candidates) {
  const regs = EQUIP_PACK.regions || {};
  for (const raw of candidates) {
    if (!raw) continue;
    const cleaned = String(raw).replace(/\s*\[[^\]]*\]\s*/g, '').trim();
    if (!cleaned) continue;
    if (regs[cleaned]) return cleaned;
    const under = cleaned.replace(/[\s/]+/g, '_');
    if (regs[under]) return under;
    const lastPart = cleaned.split(/[\s/\\]+/).pop();
    if (regs[lastPart]) return lastPart;
    const lcl = cleaned.toLowerCase();
    if (_regNormIndex[lcl]) return _regNormIndex[lcl];
    const llast = lastPart.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (llast && _regNormIndex[llast]) return _regNormIndex[llast];
    const norm = cleaned.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (norm && _regNormIndex[norm]) return _regNormIndex[norm];
  }
  return null;
}
function getBuiltinRegionImage(regKey) {
  if (!regKey || !EQUIP_PACK.regions[regKey]) return null;
  if (_texImgCache[regKey]) return _texImgCache[regKey];
  const im = new Image();
  im.onload = () => scheduleRender();
  im.src = 'data:image/webp;base64,' + EQUIP_PACK.regions[regKey];
  _texImgCache[regKey] = im;
  return im;
}
function resolveEquipTexture(a) {
  const cands = [];
  if (a.equipGuid && EQUIP_PACK.equips && EQUIP_PACK.equips[String(a.equipGuid)]) {
    const eq = EQUIP_PACK.equips[String(a.equipGuid)];
    cands.push(eq[2]); // official equip name from equip_data.h
  }
  if (a.displayName) cands.push(a.displayName);
  if (a.texturePath) cands.push(baseNameOf(a.texturePath).replace(/\.(png|jpg|jpeg|webp|gif)$/i, ''));
  const rk = getBuiltinRegionKey(cands);
  if (!rk) return null;
  return { key: rk, img: getBuiltinRegionImage(rk) };
}

function renderTexBrowser(query) {
  const grid = $('texGrid'), hint = $('texSearchHint');
  if (!grid) return;
  const q = (query || '').trim().toLowerCase();
  const keys = Object.keys(EQUIP_PACK.regions || {});
  const matches = q ? keys.filter(k => k.toLowerCase().includes(q)) : keys;
  const shown = matches.slice(0, 24);
  grid.innerHTML = '';
  for (const k of shown) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'tex-card';
    card.title = k;
    const im = document.createElement('img');
    im.loading = 'lazy';
    im.src = 'data:image/webp;base64,' + EQUIP_PACK.regions[k];
    const sp = document.createElement('span');
    sp.textContent = k;
    card.appendChild(im);
    card.appendChild(sp);
    card.onclick = () => {
      if (!loadedMod) {
        loadedMod = { name: 'Custom Equip', baseUnitName: curRig().label, attachments: [] };
      }
      const targetBone = state.selectedBone || 'pickaxe1';
      loadedMod.attachments.push({
        boneName: targetBone,
        img: getBuiltinRegionImage(k),
        label: k,
        ox: 0, oy: 0, rot: 0, sx: 1, sy: 1, alpha: 1,
        flipH: false, flipV: false, zOrder: 50 + loadedMod.attachments.length,
        enabled: true, slotNameToReplace: ''
      });
      state.showMod = true;
      $('chkShowMod').checked = true;
      renderModUI();
      scheduleRender();
      toast(`Equipped ${k} on ${targetBone}`);
    };
    grid.appendChild(card);
  }
  hint.textContent = `Showing ${shown.length} of ${matches.length} texture(s). Tap to attach to ${state.selectedBone}.`;
}

function baseNameOf(p) {
  return (p || '').replace(/\\/g, '/').split('/').pop().toLowerCase();
}

function renderModUI() {
  const status = $('swsModStatus'), list = $('swsModList'), chip = $('chipMod'), btnClear = $('btnClearMod');
  if (!loadedMod) {
    status.textContent = 'No .swsmod loaded. Import a pack to preview custom PNG textures while animating!';
    list.innerHTML = '';
    chip.style.display = 'none';
    btnClear.disabled = true;
    return;
  }
  const activeCount = loadedMod.attachments.filter(a => a.img).length;
  status.innerHTML = `<strong>${loadedMod.name}</strong> &middot; ${activeCount} texture(s) attached` + (loadedMod.baseUnitName ? ` (Base: ${loadedMod.baseUnitName})` : '');
  chip.textContent = `Mod: ${loadedMod.name}`;
  chip.style.display = 'inline-flex';
  btnClear.disabled = false;
  list.innerHTML = '';
  loadedMod.attachments.forEach((a, idx) => {
    const row = document.createElement('div');
    row.className = 'mod-item';
    row.style.opacity = a.enabled ? '1' : '0.45';
    row.innerHTML = `<span>${a.label}</span><span>${a.boneName} · ${a.enabled ? 'ON' : 'OFF'}</span>`;
    row.onclick = () => { a.enabled = !a.enabled; renderModUI(); scheduleRender(); };
    list.appendChild(row);
  });
}

async function importSwsModFile(file) {
  try {
    const ab = await file.arrayBuffer();
    const files = await parseZipEntries(ab);
    const dec = new TextDecoder('utf-8');
    const manifest = files['manifest.json'] ? JSON.parse(dec.decode(files['manifest.json'])) : {};
    const cfg = files['config.json'] ? JSON.parse(dec.decode(files['config.json'])) : {};

    // Index all image blobs by lowercase basename
    const texByBase = {};
    for (const [fn, bytes] of Object.entries(files)) {
      if (/\.(png|jpg|jpeg|webp|gif)$/i.test(fn)) {
        const fl = fn.toLowerCase();
        const mime = fl.endsWith('.gif') ? 'image/gif' : (fl.endsWith('.webp') ? 'image/webp' : (/\.jpe?g$/i.test(fl) ? 'image/jpeg' : 'image/png'));
        const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
        texByBase[baseNameOf(fn)] = url;
      }
    }

    // Switch base rig EXACTLY using baseUnitIdx (from sw3_8105_catalog.h), falling back to name
    const rawIdx = cfg.baseUnitIdx !== undefined ? cfg.baseUnitIdx : manifest.base_unit_idx;
    const resolved = resolveRigForMod(rawIdx, manifest.base_unit_name || cfg.customName || file.name);
    let matchedLabel = '';
    if (resolved && UNITS_BUNDLE[resolved[0]] && UNITS_BUNDLE[resolved[0]].skins[resolved[1]]) {
      state.rigKey = resolved[0];
      state.skin = resolved[1];
      matchedLabel = resolved[2] + (rawIdx !== undefined && rawIdx !== null ? ` (#${rawIdx})` : '');
      state.hiddenSlots = {};
      $('unitSelect').value = `${state.rigKey}:${state.skin}`;
      if (!curRig().bones.some(b => b.name === state.selectedBone)) {
        const preferred = ['pickaxe1', 'minerhead1', 'torso', 'body', 'root'];
        state.selectedBone = preferred.find(n => curRig().bones.some(b => b.name === n)) || curRig().bones[0].name;
      }
      fitCameraToRig();
    }

    // Build custom attachments array
    const atts = [];
    const rawAtts = Array.isArray(cfg.attachments) ? cfg.attachments : [];
    const validBones = new Set(curRig().bones.map(b => b.name));
    const activeSkinMap = curRig().skins[state.skin] || Object.values(curRig().skins)[0] || {};
    const activeSkinPaths = new Set(Object.values(activeSkinMap).map(x => baseNameOf(x.path || '').replace(/\.(png|jpg|jpeg|webp|gif)$/i, '')));
    for (const a of rawAtts) {
      if (a.enabled === false) continue;
      const bn = (a.boneName || '').trim();
      if (!bn || !validBones.has(bn)) continue; // skip unattached / mismatched bones so they don't pile at (0,0)
      const tpBase = baseNameOf(a.texturePath || a.displayName || '');
      const url = texByBase[tpBase] || texByBase[baseNameOf(a.displayName || '')] || null;
      let im = null, resolvedLabel = a.displayName || tpBase;
      if (url) {
        im = new Image();
        im.onload = () => scheduleRender();
        im.src = url;
      } else {
        const bi = resolveEquipTexture(a);
        if (bi) {
          // Keep all enabled layered/overlaid mod attachments visible (only skip exact zero-offset duplicate of the same slot on the same bone).
          im = bi.img;
          resolvedLabel = bi.key;
        }
      }
      if (!im) continue;
      atts.push({
        boneName: bn,
        img: im,
        label: resolvedLabel,
        ox: (Number(a.offsetX) || 0) * 100,
        oy: (Number(a.offsetY) || 0) * 100,
        rot: Number(a.rotation) || 0,
        sx: Number(a.scaleX) || 1,
        sy: Number(a.scaleY) || 1,
        alpha: a.alpha != null ? Number(a.alpha) : 1,
        flipH: !!a.flipH,
        flipV: !!a.flipV,
        zOrder: Number(a.zOrder) || 10,
        enabled: true,
        slotNameToReplace: a.slotNameToReplace || ''
      });
    }
    atts.sort((x, y) => x.zOrder - y.zOrder);

    // Apply hide flags from config.json
    if (cfg.hideShield) {
      for (const sl of curRig().slots) if (/shield/i.test(sl.name)) state.hiddenSlots[sl.name] = true;
    }
    if (cfg.hideHelm) {
      for (const sl of curRig().slots) if (/helm/i.test(sl.name)) state.hiddenSlots[sl.name] = true;
    }
    if (cfg.hideWeapon) {
      for (const sl of curRig().slots) if (/weapon|sword|spear|pickaxe|axe|bow|staff/i.test(sl.name)) state.hiddenSlots[sl.name] = true;
    }
    if (cfg.hideCape) {
      for (const sl of curRig().slots) if (/cape|cloak/i.test(sl.name)) state.hiddenSlots[sl.name] = true;
    }
    if (Array.isArray(cfg.hiddenSlots)) {
      for (const sn of cfg.hiddenSlots) state.hiddenSlots[sn] = true;
    }
    for (const a of atts) {
      if (a.slotNameToReplace) {
        const targetL = a.slotNameToReplace.toLowerCase();
        for (const sl of curRig().slots) {
          if (sl.name.toLowerCase() === targetL) state.hiddenSlots[sl.name] = true;
        }
      }
    }

    loadedMod = {
      name: manifest.mod_name || cfg.customName || file.name.replace(/\.(swsmod|swmod|zip)$/i, ''),
      baseUnitName: matchedLabel || manifest.base_unit_name || '',
      globalScale: 1.0,
      attachments: atts
    };
    if ($('rngModScale')) { $('rngModScale').value = 1; $('inpModScale').value = '1.00'; }
    state.showMod = true;
    $('chkShowMod').checked = true;
    renderModUI();
    renderSlotToggles();
    syncAllUI();
    scheduleRender();
    toast(`Loaded ${loadedMod.name}` + (matchedLabel ? ` → ${matchedLabel}` : '') + ` (${atts.length} tex)`);
  } catch (err) {
    toast('Failed to load .swsmod: ' + err.message);
  }
}

$('btnImportMod').onclick = () => $('fileImportMod').click();
$('btnImportModPanel').onclick = () => $('fileImportMod').click();
$('fileImportMod').onchange = e => {
  const f = e.target.files[0];
  if (f) importSwsModFile(f);
  e.target.value = '';
};
$('btnClearMod').onclick = () => {
  loadedMod = null;
  state.hiddenSlots = {};
  renderModUI();
  renderSlotToggles();
  scheduleRender();
  toast('Removed custom .swsmod');
};
$('chkShowMod').onchange = e => { state.showMod = e.target.checked; scheduleRender(); };
bindRangeNum('rngModScale', 'inpModScale', v => {
  if (loadedMod) loadedMod.globalScale = Math.max(0.1, Math.min(5.0, v));
  scheduleRender();
});

// =========================================================================
// Reset App to Original Default State (with clean confirmation modal)
// =========================================================================
function openResetModal() { $('resetModal').classList.add('open'); }
function closeResetModal() { $('resetModal').classList.remove('open'); }
$('btnResetApp').onclick = openResetModal;
$('btnResetAppTop').onclick = openResetModal;
$('btnCancelReset').onclick = closeResetModal;
$('btnCloseResetX').onclick = closeResetModal;
$('resetModal').addEventListener('click', e => { if (e.target === $('resetModal')) closeResetModal(); });

$('btnConfirmReset').onclick = () => {
  try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
  loadedMod = null;
  state.rigKey = 'jugg';
  state.skin = 'Classic';
  state.hiddenSlots = {};
  state.selectedBone = 'pickaxe1';
  state.time = 0;
  state.playing = false;
  state.flipX = false;
  state.showMesh = true;
  state.showBones = true;
  state.showLabels = false;
  state.showMod = true;
  state.onion = true;
  state.soilMask = false;
  state.tplFilter = 'all';
  state.tlZoom = 1;
  state.tlScroll = 0;
  state.snapStep = 0.01;
  state.stretchOnDur = false;
  state.boneLayer = 'main';
  state.rotSpeed = 0.4;
  state.tool = 'rotate';
  state.loop = true;
  state.clips = {};
  if (typeof buildDefaultClips === 'function') buildDefaultClips();
  else state.clips = { 'Jugg-Attack1': makeSlashClip() };
  state.activeClip = Object.keys(state.clips)[0];
  $('unitSelect').value = 'jugg:Classic';
  $('chkMesh').checked = true;
  $('chkBones').checked = true;
  $('chkLabels').checked = false;
  $('chkFlipX').checked = false;
  $('chkShowMod').checked = true;
  $('chkLoop').checked = true;
  if ($('chkStretchOnDur')) $('chkStretchOnDur').checked = false;
  $('btnOnion').classList.add('active');
  if ($('btnSoilMask')) $('btnSoilMask').classList.remove('active');
  setBoneLayer('main');
  setRotSpeed(0.4, 'Smooth');
  setTool('rotate');
  fitCameraToRig();
  renderModUI();
  renderSlotToggles();
  renderClipList();
  syncAllUI();
  scheduleSizeUpdate();
  closeResetModal();
  toast('Studio reset to default state!');
};

loadLocal();
ready = true;
resizeCanvases();
const _texInp = $('texSearchInput');
if (_texInp) _texInp.oninput = e => renderTexBrowser(e.target.value);
renderTexBrowser('');
renderModUI();
fitCameraToRig();
syncAllUI();
scheduleSizeUpdate();
requestAnimationFrame(tick);
})();
