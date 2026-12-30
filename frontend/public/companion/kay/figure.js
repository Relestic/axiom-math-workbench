/**
 * Coopanion API 2 figure module for Kay (Ceobe / 小刻).
 * Reuses `kit.createBody` for physics, roaming, dragging, particles, blinking, and gaze,
 * while rendering Kay's layered SVG rig with all 25 expressions, 18 built-in motions,
 * 7 signature motions, random cat/pup ear twitching, dynamic eye tracking, and sitting pose.
 */

const NS = 'http://www.w3.org/2000/svg';
const ACCENT = '#f4a836';
const INK = '#421921';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const smooth = (a, b, x) => {
  const k = clamp((x - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
const ease01 = (t) => {
  const k = clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
};
const rot = (deg, cx, cy) => `rotate(${deg.toFixed(2)} ${cx} ${cy})`;
const tr = (x, y) => `translate(${x.toFixed(2)} ${y.toFixed(2)})`;
const f1 = (v) => v.toFixed(1);

function spring(k, c, lim = Infinity) {
  return {
    x: 0,
    v: 0,
    step(target, dt) {
      if (!Number.isFinite(target) || !Number.isFinite(dt)) return this.x;
      this.v += ((target - this.x) * k - this.v * c) * dt;
      this.x += this.v * dt;
      if (Math.abs(this.x) > lim) {
        this.x = Math.sign(this.x) * lim;
        this.v = 0;
      }
      return this.x;
    },
  };
}

function svgEl(parent, tag, attrs = {}) {
  const el = parent.ownerDocument.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  parent.append(el);
  return el;
}

// Custom words beyond KIT_EXPRESSIONS / KIT_MOTIONS
const CUSTOM_WORDS = {
  // 6 retained Kay signature expressions
  sniff: { expression: { like: 'neutral', seconds: 2.4 } },
  plead: { expression: { like: 'sad', seconds: 2.8 } },
  hungry: { expression: { like: 'excited', seconds: 2.8 } },
  bite: { expression: { like: 'surprised', seconds: 1.6 } },
  gulp: { expression: { like: 'happy', seconds: 1.6 } },
  'dizzy-face': { expression: { like: 'dizzy', seconds: 3.0 } },
  // 7 Kay signature motions
  'wag-happy': { motion: { seconds: 3.0, face: 'happy', sound: 'wag' } },
  'tilt-curious': { motion: { seconds: 3.0, face: 'confused', sound: 'hmm' } },
  'sniff-around': { motion: { seconds: 3.0, face: 'sniff', sound: 'sniff-sfx' } },
  'act-plead': { motion: { seconds: 3.0, face: 'plead', sound: 'shy' } },
  'hop-joy': { motion: { seconds: 3.0, face: 'happy' } },
  'eat-honey': { motion: { seconds: 6.4 } },
  'eat-mushroom': { motion: { seconds: 6.4 } },
};

// Gestures handled directly inside figure.draw
const FIGURE_GESTURES = [
  'nod', 'shake', 'wave', 'bow', 'shiver', 'flap',
  'wag-happy', 'tilt-curious', 'sniff-around', 'act-plead', 'hop-joy', 'eat-honey', 'eat-mushroom',
];

// Map kit internal face names to our 25 finalized expression asset IDs
const FACE_ALIAS = {
  sleep: 'sniff',
  dragged: 'flustered',
  content: 'neutral',
  waking: 'neutral',
  squeeze: 'gulp',
  listening: 'neutral',
  run: 'excited',
  bowing: 'sniff',
  'dizzy-face': 'dizzy',
};

// Faces that use dynamic gaze-tracking sclera/iris/lashes when eyes are open
const DYNAMIC_GAZE_FACES = new Set(['neutral', 'confused', 'listening', 'content', 'waking']);

// Head tilt (deg, + leans toward facing/right) and ear pose (+ droops down, - perks up)
const HEAD_TILT = {
  shy: 6,
  thinking: 3,
  smug: -3,
  pout: -4,
  confused: 8,
  worried: 4,
  cry: 4,
  plead: 4,
  sleepy: 5,
};

const EAR_POSE = {
  sad: 14,
  cry: 16,
  worried: 9,
  scared: 16,
  shy: 6,
  sleepy: 14,
  sleep: 15,
  plead: 10,
  dizzy: 12,
  'dizzy-face': 12,
  surprised: -8,
  excited: -7,
  hungry: -6,
  happy: -4,
  listening: -9,
  angry: 6,
};

// Dog-tail emotional posture table:
// Around tail pivot (905, 1570), +deg (clockwise in SVG) lifts the tail UP off the ground,
// while -deg lowers it down. Dogs express emotion primarily with tail height, wag speed & sweep!
const TAIL_STATE = {
  neutral:   { base: 14, amp: 8,  freq: 2.8 },
  happy:     { base: 26, amp: 20, freq: 14.0 },
  love:      { base: 28, amp: 22, freq: 15.5 },
  excited:   { base: 28, amp: 20, freq: 16.0 },
  hungry:    { base: 25, amp: 18, freq: 13.0 },
  wink:      { base: 20, amp: 13, freq: 7.5 },
  smug:      { base: 20, amp: 11, freq: 5.0 },
  confused:  { base: 18, amp: 9,  freq: 4.0 },
  thinking:  { base: 16, amp: 5,  freq: 2.2 },
  listening: { base: 23, amp: 5,  freq: 10.0 },
  sniff:     { base: 24, amp: 5,  freq: 13.0 },
  plead:     { base: 15, amp: 17, freq: 6.5 },
  shy:       { base: 12, amp: 10, freq: 5.5 },
  pout:      { base: 16, amp: 12, freq: 7.0 },
  determined:{ base: 20, amp: 4,  freq: 3.0 },
  angry:     { base: 24, amp: 11, freq: 16.0 },
  surprised: { base: 26, amp: 6,  freq: 14.0 },
  flustered: { base: 10, amp: 14, freq: 18.0 },
  worried:   { base: 4,  amp: 6,  freq: 4.0 },
  sad:       { base: -4, amp: 4,  freq: 2.0 },
  cry:       { base: -6, amp: 5,  freq: 5.0 },
  scared:    { base: -8, amp: 7,  freq: 20.0 },
  sleepy:    { base: 2,  amp: 3,  freq: 1.5 },
  sleep:     { base: 0,  amp: 2,  freq: 1.2 },
  dizzy:     { base: -2, amp: 8,  freq: 4.5 },
  'dizzy-face':{ base: -2, amp: 8,  freq: 4.5 },
  bite:      { base: 26, amp: 16, freq: 12.0 },
  gulp:      { base: 22, amp: 14, freq: 10.0 },
  dragged:   { base: -6, amp: 10, freq: 18.0 },
};

function drawMarks(fc, t, facing, marks) {
  let s = '';
  const upright = (x, y) => `translate(${f1(x)} ${f1(y)}) scale(${facing < 0 ? -1 : 1} 1)`;
  if (fc.orbit) {
    for (let i = 0; i < 3; i++) {
      const a = t * 3.4 + i * 2.094;
      const sn = Math.sin(a);
      s += `<path fill="#ffd23f" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round" opacity="${sn < 0 ? 0.55 : 1}" transform="translate(${f1(marks.orbit[0] + marks.orbitR[0] * Math.cos(a))} ${f1(marks.orbit[1] + marks.orbitR[1] * sn)}) scale(${sn < 0 ? 0.72 : 1})" d="M0 -7L2 -2L7 -2L3 1L4.5 6.5L0 3.3L-4.5 6.5L-3 1L-7 -2L-2 -2Z"/>`;
    }
  }
  if (fc.listen) {
    for (let i = 0; i < 3; i++) {
      const p = (t * 0.9 + i / 3) % 1;
      const r = 34 - 22 * p;
      const [cx, cy] = marks.listen;
      s += `<path fill="none" stroke="${ACCENT}" stroke-width="4.5" stroke-linecap="round" opacity="${f1(Math.sin(Math.PI * p))}" d="M${f1(cx + r * Math.cos(-0.55))} ${f1(cy + r * Math.sin(-0.55))}A${f1(r)} ${f1(r)} 0 0 1 ${f1(cx + r * Math.cos(0.55))} ${f1(cy + r * Math.sin(0.55))}"/>`;
    }
  }
  if (fc.think) {
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.8 + i / 3) % 1;
      s += `<circle fill="#fff7e6" stroke="${ACCENT}" stroke-width="2.8" cx="${f1(marks.think[0] + 10 * i)}" cy="${f1(marks.think[1] - 18 * i - 6 * k)}" r="${4 + 2.8 * i}" opacity="${f1(0.4 + 0.6 * Math.sin(Math.PI * k))}"/>`;
    }
  }
  if (fc.bang) {
    s += `<g transform="${upright(...marks.sign)}"><path fill="none" stroke="${INK}" stroke-width="7.5" stroke-linecap="round" d="M0 -16V3"/><circle fill="${INK}" cx="0" cy="14" r="4.2"/></g>`;
  }
  if (fc.question) {
    s += `<g transform="${upright(...marks.sign)} scale(${f1(1 + 0.06 * Math.sin(t * 3))})"><path fill="none" stroke="${INK}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round" d="M-8 -9Q-8 -19 0 -19Q9 -19 9 -11Q9 -4 0 -1V4"/><circle fill="${INK}" cx="0" cy="14" r="4.2"/></g>`;
  }
  return s;
}

// Weighted autonomous idle-ambient pool (NO walk/run — movement stays strictly under Coopanion's roam setting!)
// Tuned for a lively yet non-intrusive desktop puppy: cute & playful cues weigh higher, rare comedy cues stay low.
const AMBIENT_POOL = [
  // Signature puppy charm (high weight)
  { id: 'wag-happy',    w: 16, sitOk: true  },
  { id: 'tilt-curious', w: 14, sitOk: true  },
  { id: 'sniff-around', w: 13, sitOk: true  },
  { id: 'eat-honey',    w: 12, sitOk: true  },
  { id: 'act-plead',    w: 10, sitOk: false },
  // Lively playful motions (moderate weight so it never distracts work)
  { id: 'hop-joy',      w: 7,  sitOk: false },
  { id: 'wave',         w: 6,  sitOk: false },
  { id: 'look',         w: 5,  sitOk: true  },
  { id: 'nod',          w: 4,  sitOk: true  },
  // Cute & cheeky expressions
  { id: 'happy',        w: 6,  sitOk: true  },
  { id: 'wink',         w: 5,  sitOk: true  },
  { id: 'excited',      w: 5,  sitOk: true  },
  { id: 'smug',         w: 3,  sitOk: true  },
  { id: 'pout',         w: 3,  sitOk: true  },
  { id: 'love',         w: 3,  sitOk: true  },
  { id: 'sleepy',       w: 3,  sitOk: true  },
  { id: 'thinking',     w: 3,  sitOk: true  },
  { id: 'shy',          w: 2,  sitOk: true  },
  // Rare funny easter egg!
  { id: 'eat-mushroom', w: 4,  sitOk: true  },
];

function pickWeightedAmbient(isSitting, lastId) {
  const candidates = AMBIENT_POOL.filter((item) => (!isSitting || item.sitOk) && item.id !== lastId);
  const total = candidates.reduce((acc, it) => acc + it.w, 0);
  if (total <= 0) return null;
  let r = Math.random() * total;
  for (const item of candidates) {
    r -= item.w;
    if (r <= 0) return item.id;
  }
  return candidates[candidates.length - 1].id;
}

export async function createKayBody(_base, { model, kit, host, asset, loadImage }) {
  const FOOT = model.foot; // [1050, 2070]
  const SCALE = model.scale; // 0.122
  const toLogo = (x, y) => [128 + (x - FOOT[0]) * SCALE, 256 + (y - FOOT[1]) * SCALE];
  const P = model.pivots;
  const [FX, FY, FW, FH] = model.faceBox;

  // Preload all body parts, foods, and 25 expression layers
  const partHrefs = {};
  const loadTasks = [];
  for (const name of Object.keys(model.parts)) {
    const href = String(asset(`tex/parts/${name}.png`));
    partHrefs[name] = href;
    loadTasks.push(loadImage(href));
  }
  // Full seated body texture (replaces standing torso/arms/legs cleanly while keeping head & tail live!)
  let sitBodyHref = null;
  if (model.sitBody) {
    sitBodyHref = String(asset(`tex/parts/${model.sitBody.file}`));
    loadTasks.push(loadImage(sitBodyHref));
  }
  const foodHrefs = {};
  for (const key of Object.keys(model.foods)) {
    const href = String(asset(`tex/foods/${key}.png`));
    foodHrefs[key] = href;
    loadTasks.push(loadImage(href));
  }
  const faceHrefs = {};
  for (const eid of model.expressions) {
    faceHrefs[eid] = {};
    for (const layer of ['brows', 'eyes', 'mouth']) {
      const href = String(asset(`tex/faces/${eid}-${layer}.png`));
      faceHrefs[eid][layer] = href;
      loadTasks.push(loadImage(href));
    }
  }
  await Promise.all(loadTasks);

  const SIT_DROP = model.sitBody?.drop ?? 129;
  const marks = {
    orbit: toLogo(1060, 240),
    orbitR: [320 * SCALE, 56 * SCALE],
    listen: toLogo(1560, 620),
    think: toLogo(1540, 390),
    sign: toLogo(1560, 270),
  };

  // Springs & animation state (includes cat/pup random ear twitch & dog-tail burst wag!)
  const st = {
    lastT: null,
    ears: 0,
    run: 0,
    swing: 0,
    sickAlpha: 0,
    tailBase: 14,
    tailAmp: 8,
    tailFreq: 2.8,
    tailPhase: 0,
    tailBurstAt: 4.0 + Math.random() * 4.0,
    tailBurstUntil: -1,
    root: {},
    // Cat/pup random ear twitch state
    twitchAt: 2.2 + Math.random() * 2.5,
    twitchT: -10,
    twitchMode: 0, // 0 = left ear, 1 = right ear, 2 = both ears
    twitchDur: 0.26,
    twitchAmp: 10,
    talkBrowAt: -10,
    talkedAt: -10,
    cueGesture: null,
    cueStage: -1,
    lastGk: 1,
    hopIdx: -1,
    // Latest observed frame status for the decoupled idle-ambient scheduler
    curMode: 'idle',
    curFace: 'neutral',
    hasGesture: false,
  };
  let isSystemThinking = false;

  const springs = {
    head: spring(72, 10, 18),
    hair: spring(52, 6.5, 9),
    tuft: spring(85, 5.5, 22),
    earL: spring(90, 6.5, 24),
    earR: spring(90, 6.5, 24),
    tail: spring(95, 7.5, 52),
    armL: spring(65, 9.5, 115),
    armR: spring(65, 9.5, 95),
  };

  let uid = 0;
  let drawing = null;

  function mount(pet) {
    const idPrefix = 'kay-' + ++uid;
    const rig = svgEl(pet, 'g', { 'data-kay-rig': '1' });
    const defs = svgEl(rig, 'defs');

    // Sick face tint gradient (applied strictly inside Face alpha mask, never baked into face layers)
    const sickGrad = svgEl(defs, 'linearGradient', { id: `${idPrefix}-sick-g`, x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
    svgEl(sickGrad, 'stop', { offset: '0%', 'stop-color': '#7888d4', 'stop-opacity': '0.72' });
    svgEl(sickGrad, 'stop', { offset: '55%', 'stop-color': '#858fd6', 'stop-opacity': '0.32' });
    svgEl(sickGrad, 'stop', { offset: '82%', 'stop-color': '#858fd6', 'stop-opacity': '0' });

    const [faceX, faceY, faceW, faceH] = model.parts.Face;
    const faceMask = svgEl(defs, 'mask', { id: `${idPrefix}-face-m`, maskUnits: 'userSpaceOnUse', x: faceX, y: faceY, width: faceW, height: faceH });
    faceMask.style.maskType = 'alpha';
    svgEl(faceMask, 'image', { x: faceX, y: faceY, width: faceW, height: faceH, href: partHrefs.Face });

    // Sclera alpha masks for dynamic eye gaze tracking (prevents iris from ever bleeding outside sclera)
    const eyeMasks = {};
    for (const side of ['L', 'R']) {
      const [sx, sy, sw, sh] = model.parts[`Sclera_${side}`];
      const m = svgEl(defs, 'mask', { id: `${idPrefix}-sclera-${side}`, maskUnits: 'userSpaceOnUse', x: sx - 20, y: sy - 20, width: sw + 40, height: sh + 40 });
      m.style.maskType = 'alpha';
      svgEl(m, 'image', { x: sx, y: sy, width: sw, height: sh, href: partHrefs[`Sclera_${side}`] });
      eyeMasks[side] = m;
    }

    function img(parent, name, extra = {}) {
      const [x, y, width, height] = model.parts[name];
      return svgEl(parent, 'image', { x, y, width, height, href: partHrefs[name], 'data-part': name, ...extra });
    }

    // 1. Back layers (tail, back hair, far/right arm behind torso & translucent coat, back translucent coat)
    const tail = img(rig, 'Tail');
    const hairBack = img(rig, 'Hair_Back');

    const armR = svgEl(rig, 'g', { 'data-group': 'armR' });
    img(armR, 'UpperArm_R');
    img(armR, 'Glove_R');
    img(armR, 'Sleeve_R');

    const prismBackL = img(rig, 'Prism_Back_L');

    // 2. Standing legs: far leg (Leg_R) MUST be drawn behind near leg (Leg_L)!
    const legR = svgEl(rig, 'g', { 'data-group': 'legR' });
    img(legR, 'Leg_R');
    img(legR, 'Boot_R');

    const legL = svgEl(rig, 'g', { 'data-group': 'legL' });
    img(legL, 'Leg_L');
    img(legL, 'Boot_L');

    const shorts = img(rig, 'Shorts');

    // 3. Upper body & front translucent coat (coat stays nearly still, Strap_L presses top-left of Prism_L)
    const upperG = svgEl(rig, 'g', { 'data-group': 'upper' });
    img(upperG, 'Neck');
    img(upperG, 'Armhole');
    img(upperG, 'Top');
    img(upperG, 'Belt');

    const prismL = img(upperG, 'Prism_L');
    const prismR = img(upperG, 'Prism_R');

    const armL = svgEl(upperG, 'g', { 'data-group': 'armL' });
    img(armL, 'UpperArm_L');
    img(armL, 'Sleeve_Lining_L');
    img(armL, 'Glove_L');
    img(armL, 'Sleeve_L');

    img(upperG, 'Strap_L');
    img(upperG, 'Collar');

    // Full sitting body sprite (drawn over standing body during sit/sleep crossfade, strictly behind Head)
    let sitBody = null;
    if (sitBodyHref && model.sitBody) {
      const [sx, sy, sw, sh] = model.sitBody.rect;
      sitBody = svgEl(rig, 'image', { x: sx, y: sy, width: sw, height: sh, href: sitBodyHref, opacity: '0', 'data-part': 'Sit_Body' });
    }

    // 4. Head group (ears -> face -> sick tint -> eyes/mouth -> fringe -> tuft -> brows -> clips)
    const headG = svgEl(rig, 'g', { 'data-group': 'head' });
    const earL = img(headG, 'Ear_L');
    const earR = img(headG, 'Ear_R');
    img(headG, 'Face');

    const sickRect = svgEl(headG, 'rect', {
      x: faceX, y: faceY, width: faceW, height: faceH,
      fill: `url(#${idPrefix}-sick-g)`,
      mask: `url(#${idPrefix}-face-m)`,
      opacity: '0',
    });

    // Dynamic open-eye group (sclera + gaze-shifted iris clipped in sclera mask + lashes)
    const dynEyesG = svgEl(headG, 'g', { 'data-group': 'dynEyes' });
    const dynSides = {};
    for (const side of ['L', 'R']) {
      const g = svgEl(dynEyesG, 'g');
      img(g, `Sclera_${side}`);
      const irisWrap = svgEl(g, 'g', { mask: `url(#${idPrefix}-sclera-${side})` });
      const irisEl = img(irisWrap, `Iris_${side}`);
      const lashEl = img(g, `Lashes_${side}`);
      dynSides[side] = { g, irisEl, lashEl };
    }

    // Static expression eyes & mouth layers (under Fringe)
    const eyesImg = svgEl(headG, 'image', { x: FX, y: FY, width: FW, height: FH, href: faceHrefs.neutral.eyes, visibility: 'hidden' });
    const mouthImg = svgEl(headG, 'image', { x: FX, y: FY, width: FW, height: FH, href: faceHrefs.neutral.mouth });

    // Hair fringe & springy ahoge tuft
    img(headG, 'Fringe');
    const tuft = img(headG, 'Tuft');

    // Brows strictly ABOVE Fringe
    const browsImg = svgEl(headG, 'image', { x: FX, y: FY, width: FW, height: FH, href: faceHrefs.neutral.brows });

    // Hair clips
    img(headG, 'Clip_L');
    img(headG, 'Clip_R');

    // Floating food prop for eat_honey / eat_mushroom
    const foodImg = svgEl(headG, 'image', { x: 0, y: 0, width: 260, height: 260, href: foodHrefs.honey, visibility: 'hidden' });

    // Overhead status / emotion marks in logo space
    const fx = svgEl(headG, 'g', {
      transform: `translate(${FOOT[0]} ${FOOT[1]}) scale(${(1 / SCALE).toFixed(4)}) translate(-128 -256)`,
    });

    drawing = {
      pet, rig, tail, hairBack, armR, prismBackL, legL, legR, shorts, sitBody,
      upperG, prismL, prismR, armL, headG, earL, earR, sickRect,
      dynEyesG, dynSides, eyesImg, mouthImg, tuft, browsImg, foodImg, fx,
      fxWas: '', lastEyesHref: '', lastMouthHref: '', lastBrowsHref: '', lastFoodKey: '',
    };
  }

  function setHref(el, cacheKey, href) {
    if (drawing[cacheKey] === href) return;
    drawing[cacheKey] = href;
    el.setAttribute('href', href);
  }

  const [ex0, ey0] = toLogo(210, 35);
  const [ex1] = toLogo(1580, 0);
  const [gLx, gLy] = toLogo(980, 915);
  const [gRx, gRy] = toLogo(1330, 915);
  const chinY = toLogo(0, 1140)[1];

  const figure = {
    get colors() { return { z: ACCENT }; },
    extent: [ex0, ey0, ex1, 256],
    hits: [
      [...toLogo(1060, 740), 470 * SCALE],
      [...toLogo(1060, 1460), 340 * SCALE],
      [...toLogo(1060, 1920), 230 * SCALE],
    ],
    anchors: {
      gaze: [(gLx + gRx) / 2, (gLy + gRy) / 2],
      tear: [gLx + 35 * SCALE, gLy + 85 * SCALE],
      tears: [[gLx, chinY], [gRx, chinY]],
      z: toLogo(1480, 340),
      hearts: [toLogo(740, 0)[0], toLogo(1340, 0)[0], toLogo(0, 960)[1]],
      bubble: [toLogo(1060, 0)[0], toLogo(0, 180)[1]],
    },
    gestures: FIGURE_GESTURES,
    groupTilt(mode, tilt, lean) {
      if (['air', 'drag', 'land', 'crouch', 'dance'].includes(mode)) return tilt + lean;
      return mode === 'run' ? lean * 0.65 : lean * 0.22;
    },

    draw(pet, fc, frame) {
      if (drawing?.pet !== pet) mount(pet);
      const { t, sit, look, mode, swing, gesture } = frame;
      const dt = st.lastT == null ? 1 / 60 : clamp(t - st.lastT, 0, 0.05);
      st.lastT = t;

      const held = mode === 'drag';
      const active = mode === 'walk' || mode === 'run';
      const gKind = gesture?.kind || null;
      const gk = gesture?.k ?? 0;

      // Record current live state for the decoupled ambient idle scheduler
      st.curMode = mode;
      st.curFace = frame.face || 'neutral';
      st.hasGesture = !!gKind;

      // Reset gesture sound cue trackers ONLY when gesture changes or restarts (never every frame while gk < 0.02!)
      if (gKind !== st.cueGesture || gk < st.lastGk) {
        st.cueGesture = gKind;
        st.cueStage = -1;
        st.hopIdx = -1;
      }
      st.lastGk = gKind ? gk : 1;

      // Ensure built-in wave also gets a cheerful greeting sound cue!
      if (gKind === 'wave' && st.cueStage < 0) {
        st.cueStage = 0;
        host.sound?.('wink', 'move');
      }

      // Determine active expression ID (eat-honey / eat-mushroom: "poof!" pop-in -> quick glance -> instant chomp!)
      let rawFace = frame.face || 'neutral';
      // While the AI is in background thinking state (status bubble '...'), keep Kay's normal lively face
      // instead of locking into the static upward-gazing thinking expression!
      if (rawFace === 'thinking' && isSystemThinking && !gKind) rawFace = 'neutral';
      let foodState = null;
      let eatChompLean = 0;
      if (gKind === 'eat-honey' || gKind === 'eat-mushroom') {
        const elapsed = gk * 6.4;
        const isHoney = gKind === 'eat-honey';
        if (elapsed < 0.06 || elapsed > 6.20) rawFace = 'neutral';
        else if (elapsed < 0.92) rawFace = 'hungry';
        else if (elapsed < 1.38) rawFace = 'bite';
        else if (elapsed < 1.88) rawFace = 'gulp';
        else rawFace = isHoney ? 'happy' : 'dizzy';

        // Trigger perfectly-timed eat sound effects!
        if (st.cueStage < 0 && elapsed >= 0.01) { st.cueStage = 0; host.sound?.('poof', 'move'); }
        if (st.cueStage < 1 && elapsed >= 0.92) { st.cueStage = 1; host.sound?.('chomp', 'move'); }
        if (st.cueStage < 2 && elapsed >= 1.38) { st.cueStage = 2; host.sound?.('gulp-sfx', 'move'); }
        if (st.cueStage < 3 && elapsed >= 1.88) {
          st.cueStage = 3;
          host.sound?.(isHoney ? 'wag' : 'dizzy-sfx', isHoney ? 'move' : 'face');
        }

        if (elapsed < 1.38) {
          // 0.00-0.20s: "POOF!" snappy elastic pop-in right near Kay's mouth!
          const pop = clamp(elapsed / 0.20, 0, 1);
          const popScale = pop < 0.65
            ? ease01(pop / 0.65) * 1.24
            : 1.24 - 0.24 * ease01((pop - 0.65) / 0.35);

          // 0.20-0.92s: hovers eagerly while Kay stares hungrily at it (0.72s)
          // 0.92-1.38s: chomp straight into mouth (0.46s)
          const chomp = elapsed > 0.92 ? ease01((elapsed - 0.92) / 0.46) : 0;
          const fx = 1525 - 325 * chomp;
          const fy = 975 + 45 * chomp - Math.sin(elapsed * 12) * 10 * (1 - chomp);
          const fScale = popScale * (1 - chomp * 0.96);
          const fRot = (pop < 1 ? (1 - pop) * -18 : Math.sin(elapsed * 9) * 6) + chomp * 24;
          foodState = { key: isHoney ? 'honey' : 'mushroom', x: fx, y: fy, scale: fScale, rot: fRot };
        }
        // Subtle eager head lunge forward during the chomp
        if (elapsed >= 0.90 && elapsed < 1.42) {
          eatChompLean = Math.sin(((elapsed - 0.90) / 0.52) * Math.PI) * 6.5;
        }
      } else if (gKind === 'wag-happy' || gKind === 'hop-joy') {
        rawFace = (gk < 0.05 || gk > 0.94) ? 'neutral' : 'happy';
      } else if (gKind === 'tilt-curious') {
        rawFace = (gk < 0.05 || gk > 0.94) ? 'neutral' : 'confused';
      } else if (gKind === 'sniff-around') {
        rawFace = (gk < 0.05 || gk > 0.94) ? 'neutral' : 'sniff';
      } else if (gKind === 'act-plead') {
        rawFace = (gk < 0.05 || gk > 0.94) ? 'neutral' : 'plead';
      }

      const exprId = FACE_ALIAS[rawFace] || (faceHrefs[rawFace] ? rawFace : 'neutral');
      const isDizzySick = rawFace === 'dizzy' || rawFace === 'dizzy-face';

      // Gesture envelopes
      const pulse = kit.envelope(gk, 0.18, 0.79);
      const wave = gKind === 'wave' ? pulse : 0;
      const bow = gKind === 'bow' ? pulse : 0;
      const flap = gKind === 'flap' ? kit.envelope(gk, 0.05, 0.75) : 0;
      const shiverK = gKind === 'shiver' ? kit.envelope(gk, 0.08, 0.85) : 0;
      const nod = gKind === 'nod' ? 9 * Math.sin(gk * Math.PI * 2) ** 2 * (1 - gk) : 0;
      const shake = gKind === 'shake' ? 6 * Math.sin(gk * 21) * pulse : 0;

      // 7 Kay signature motion parameters
      const sigEnv = gKind ? kit.envelope(gk, 0.12, 0.86) : 0;
      const sigTime = gk * (gKind === 'eat-honey' || gKind === 'eat-mushroom' ? 6.4 : 3.0);
      const isWagHappy = gKind === 'wag-happy' || (gKind === 'eat-honey' && sigTime > 1.88);
      const isTiltCurious = gKind === 'tilt-curious';
      const isSniff = gKind === 'sniff-around';
      const isPlead = gKind === 'act-plead';
      const isHopJoy = gKind === 'hop-joy';

      const sniffPulse = isSniff ? (1 - Math.cos(4 * Math.PI * clamp((sigTime - 0.4) / 1.6, 0, 1))) / 2 : 0;

      // Silky C1-continuous 3-bounce hop_joy (single smooth ground squash -> instant parabolic launch -> zero double-crouch stutter!)
      let hopHeight = 0;
      let hopSqX = 1;
      let hopSqY = 1;
      if (isHopJoy) {
        const hops = 3;
        const curHop = Math.floor(gk * hops);
        const p = (gk * hops) % 1;
        if (p >= 0.20 && st.hopIdx < curHop) {
          st.hopIdx = curHop;
          host.sound?.('jump', 'move');
        }
        if (p < 0.20) {
          // Single continuous touch-and-rebound squash (0 -> max -> 0, seamless into launch!)
          const sq = Math.sin((p / 0.20) * Math.PI);
          hopSqX = 1 + 0.09 * sq;
          hopSqY = 1 - 0.11 * sq;
        } else {
          // Pure gravity parabola: fast launch, hang at peak, brisk drop straight into next squash
          const u = (p - 0.20) / 0.80;
          hopHeight = 4 * u * (1 - u);
          // Stretch rises smoothly on launch & peaks softly mid-air, returning to 1.0 right at touchdown
          const airStretch = Math.sin(Math.PI * u) * 0.075;
          hopSqX = 1 - airStretch * 0.65;
          hopSqY = 1 + airStretch;
        }
      }

      const wagWiggle = 0; // Keep body steady during wag_happy; focus energy on huge tail wag!
      const pleadSway = isPlead ? Math.sin(2.4 * Math.PI * sigTime) * sigEnv : 0;
      // Keep lower body & feet gently grounded (tiny 1.2° shift, zero seam break) while upper body does the cute big sway!
      const pleadLean = pleadSway * 1.2;

      const breath = Math.sin(t * 2.1);
      const down = sit * SIT_DROP + (active ? clamp(frame.low || 0, -5, 7) * 3.0 : 0) - hopHeight * 215 - 6 * breath * (1 - sit);

      // Head tilt & secondary motion
      const vel = (key, x) => {
        const was = st.root[key] ?? x;
        st.root[key] = x;
        return (x - was) / Math.max(dt, 1e-3);
      };
      const sway = clamp((swing || 0) / 26, -1.6, 1.6);

      // Keep desktop gaze natural: when the cursor is high up on the screen, don't crane Kay's neck back!
      const lookTiltY = clamp((look[1] || 0) * 0.10, -1.8, 2.2);
      let targetHeadTilt =
        (look[0] || 0) * 0.36 +
        lookTiltY +
        Math.sin(t * 1.5) * 0.8 +
        (HEAD_TILT[rawFace] || 0) +
        (mode === 'sleep' ? 8 : 0) +
        (isDizzySick ? 6 * Math.sin(t * 7.5) : 0) +
        (held ? (swing || 0) * 0.22 : 0);

      if (isTiltCurious) targetHeadTilt = 10 * sigEnv;
      if (isSniff) targetHeadTilt = -3.5 * sniffPulse;
      if (isPlead) targetHeadTilt = 5.5 * pleadSway;
      if (mode === 'run') targetHeadTilt += 4;
      else if (mode === 'walk') targetHeadTilt += 1.5;

      const headTilt = springs.head.step(targetHeadTilt, dt);
      const headAngle = headTilt + nod + shake + bow * 10 + wave * 4 + shiverK * 2 * Math.sin(t * 42) + eatChompLean;
      const headY = -18 * sniffPulse + (exprId === 'gulp' ? 14 : 0);

      const rootAngle = (frame.groupRot || 0) * (frame.facing || 1) + headAngle + bow * 18 + pleadLean;
      const tiltVel = vel('tilt', rootAngle);
      const hairLag = springs.hair.step(sway * 1.8 - tiltVel * 0.008 + (active ? -1.4 : 0) - (mode === 'run' ? 2.2 : 0), dt);
      const tuftLag = springs.tuft.step(-tiltVel * 0.07 - sway * 6, dt) + Math.sin(t * 2.4) * 3.2 + (active ? 4.5 * Math.sin(t * 9) : 0);

      // ---------- Cat / Pup Random Ear Twitch + Emotion Ear Pose ----------
      st.ears = lerp(st.ears, (EAR_POSE[rawFace] || 0) + (held ? 10 : 0), ease(6, dt));
      if (t > st.twitchAt && mode !== 'sleep') {
        // Schedule next random ear twitch every 2.4 ~ 6.4 seconds
        st.twitchAt = t + 2.4 + Math.random() * 4.0;
        st.twitchT = t;
        const r = Math.random();
        st.twitchMode = r < 0.42 ? 0 : r < 0.84 ? 1 : 2; // 0: Ear_L, 1: Ear_R, 2: both
        st.twitchDur = 0.22 + Math.random() * 0.10;
        st.twitchAmp = 8.5 + Math.random() * 4.5;
      }
      const twElapsed = t - st.twitchT;
      let randTwitchL = 0;
      let randTwitchR = 0;
      if (twElapsed >= 0 && twElapsed < st.twitchDur) {
        const p = twElapsed / st.twitchDur;
        // Crisp double-flick cat ear twitch envelope
        const flick = Math.sin(Math.PI * p) * (0.75 + 0.35 * Math.sin(3 * Math.PI * p)) * st.twitchAmp;
        if (st.twitchMode === 0 || st.twitchMode === 2) randTwitchL = flick;
        if (st.twitchMode === 1 || st.twitchMode === 2) randTwitchR = flick;
      }

      let earExtraL = randTwitchL;
      let earExtraR = randTwitchR;
      if (isWagHappy) {
        const q = 10 * Math.sin(18 * t) * sigEnv;
        earExtraL += q;
        earExtraR += q;
      } else if (isTiltCurious) {
        earExtraL += 11 * Math.sin(16 * sigTime) * Math.sin(Math.PI * gk) ** 2;
      } else if (isSniff) {
        earExtraL -= 9 * sigEnv;
        earExtraR -= 9 * sigEnv;
      } else if (isHopJoy) {
        // Puppy ears bounce with jump acceleration
        const earJump = (hopHeight > 0.2 ? 9 * hopHeight : -7 * (1 - hopSqY) * 8);
        earExtraL += earJump;
        earExtraR += earJump;
      } else if (active) {
        const stepBounce = Math.abs(Math.sin(t * (mode === 'run' ? 14 : 7.5))) * (mode === 'run' ? 6 : 3);
        earExtraL += stepBounce;
        earExtraR += stepBounce;
      }

      const earLagL = springs.earL.step((-tiltVel * 0.045 - sway * 5.5) * 0.55, dt);
      const earLagR = springs.earR.step((-tiltVel * 0.045 - sway * 5.5) * 0.5, dt);
      // Ear_L rotates counter-clockwise (-) to droop outward/down, Ear_R rotates clockwise (+) to droop
      const earAngL = clamp(earLagL - (st.ears + earExtraL), -24, 18);
      const earAngR = clamp(earLagR + (st.ears + earExtraR), -18, 24);

      // ---------- Expressive Dog-Tail System (lifted off floor, emotion-driven height/sweep/speed) ----------
      let tState = TAIL_STATE[rawFace] || TAIL_STATE.neutral;
      let tBase = tState.base;
      let tAmp = tState.amp;
      let tFreq = tState.freq;

      // Occasional spontaneous happy puppy tail burst during idle
      if (mode === 'idle' && rawFace === 'neutral' && !gKind) {
        if (t > st.tailBurstAt) {
          st.tailBurstUntil = t + 0.9 + Math.random() * 0.6;
          st.tailBurstAt = st.tailBurstUntil + 4.5 + Math.random() * 5.0;
        }
        if (t < st.tailBurstUntil) {
          tBase = 23;
          tAmp = 18;
          tFreq = 15;
        }
      }

      // Motion overrides for vivid dog personality
      if (isWagHappy) {
        // Huge, unmistakable vertical puppy tail sweep (+4° to +58°)!
        tBase = 31;
        tAmp = 27 * Math.max(0.45, sigEnv);
        tFreq = 19.0;
      } else if (isHopJoy) {
        tBase = 30;
        tAmp = 20;
        tFreq = 16.0;
      } else if (isPlead) {
        tBase = 18;
        tAmp = 18 * Math.max(0.35, sigEnv);
        tFreq = 7.5;
      } else if (mode === 'dance' || gKind === 'wave' || gKind === 'flap') {
        tBase = 28;
        tAmp = 22;
        tFreq = 15.0;
      } else if (mode === 'run') {
        tBase = 24;
        tAmp = 16;
        tFreq = 15.0;
      } else if (mode === 'walk') {
        tBase = 20;
        tAmp = 14;
        tFreq = 9.0;
      } else if (held) {
        tBase = -4;
        tAmp = 10;
        tFreq = 18.0;
      } else if (sit > 0.5 && mode !== 'sleep') {
        tBase = Math.max(tBase, 16);
      }

      st.tailBase = lerp(st.tailBase, tBase, ease(10, dt));
      st.tailAmp = lerp(st.tailAmp, tAmp, ease(10, dt));
      st.tailFreq = lerp(st.tailFreq, tFreq, ease(9, dt));
      st.tailPhase += st.tailFreq * dt;

      // Keep inertia spring ONLY for body sway; apply active wag DIRECTLY so high-frequency sweeps are never attenuated!
      const tailInertia = springs.tail.step(sway * 10, dt);
      const tailWave = Math.sin(st.tailPhase) * st.tailAmp + Math.sin(st.tailPhase * 2 + 0.35) * (st.tailAmp * 0.12);
      // Tail swings cleanly up and down in [-8°, +62°] without dragging on the floor
      const tailAng = clamp(st.tailBase + tailWave + tailInertia, -8, 62);
      const tailVel = Math.cos(st.tailPhase) * st.tailAmp * 0.003;
      const tailSx = clamp(1 + Math.abs(tailVel) * 0.8, 0.94, 1.14);
      const tailSy = clamp(1 - Math.abs(tailVel) * 0.45, 0.90, 1.06);

      // ---------- Arms (safe angles preserving armpit/sleeve/glove continuity) ----------
      st.run = lerp(st.run, mode === 'run' ? 1 : 0, ease(6, dt));
      let aL = 0;
      let aR = 0;
      if (mode === 'air') { aL = 24; aR = -22; }
      if (held) {
        aL = 32 + 12 * Math.sin(t * 13);
        aR = -28 - 10 * Math.sin(t * 13 + 1.2);
      }
      if (sit > 0.5 && !active) {
        aL = lerp(aL, -6, sit);
        aR = lerp(aR, 6, sit);
      }
      if (rawFace === 'happy' || rawFace === 'love') { aL += 9 + 4 * Math.sin(t * 8); aR -= 7 + 3 * Math.sin(t * 8); }
      if (rawFace === 'angry') { aL += 10 + 2 * Math.sin(t * 28); aR -= 10 + 2 * Math.sin(t * 28); }
      if (rawFace === 'excited' || rawFace === 'hungry') { aL += 12; aR -= 10; }
      if (mode === 'dance') {
        const b = Math.sin((frame.modeT || 0) * Math.PI * 2 * 1.1);
        aL = 10 + 18 * Math.max(0, b);
        aR = -8 - 16 * Math.max(0, -b);
      }
      if (st.run > 0.01) { aL = lerp(aL, 20, st.run); aR = lerp(aR, -18, st.run); }
      if (shiverK > 0) { aL = lerp(aL, -8, shiverK); aR = lerp(aR, 8, shiverK); }
      if (isHopJoy) { aL += 24 * hopHeight; aR -= 24 * hopHeight; }
      if (isWagHappy) { aL += 8; aR -= 8; }
      if (isPlead) {
        aL += (-6 + 7 * pleadSway) * sigEnv;
        aR += (6 + 7 * pleadSway) * sigEnv;
      }

      const legA = (frame.legs || kit.STAND).map((l) => -Math.atan2(l[2] - l[0], Math.max(4, l[3] - l[1])) * 180 / Math.PI);
      st.swing = lerp(st.swing, active ? 1 : 0, ease(8, dt));
      const gait = st.swing * (1 - st.run) * (1 - wave) * (1 - shiverK) * 0.45;

      const waveLift = smooth(0, 0.35, wave);
      const armAngL = clamp(
        springs.armL.step(lerp(aL, 52, waveLift), dt) - legA[0] * gait +
        shiverK * 1.6 * Math.sin(t * 47) + flap * 14 * Math.sin(t * 24) + 12 * Math.sin(gk * 28) * wave - bow * 8,
        -22,
        66
      );
      const armAngR = clamp(
        springs.armR.step(aR, dt) - legA[1] * gait -
        shiverK * 1.4 * Math.sin(t * 43 + 1) - flap * 14 * Math.sin(t * 24 + 1) + bow * 8,
        -45,
        24
      );

      // ---------- Apply Rig Transforms ----------
      const plop = Math.sin(Math.PI * smooth(0.3, 0.8, sit));
      const sxTotal = (1 + 0.04 * plop) * hopSqX;
      const syTotal = (1 - 0.05 * plop) * hopSqY;
      const squash = `translate(${FOOT[0]} ${FOOT[1]}) scale(${sxTotal.toFixed(4)} ${syTotal.toFixed(4)}) translate(${-FOOT[0]} ${-FOOT[1]})`;
      drawing.rig.setAttribute('transform', `translate(128 256) scale(${SCALE}) translate(${-FOOT[0]} ${-FOOT[1]}) ${squash}`);

      const bodyLean = pleadLean + wagWiggle;
      const bodyXform = `${tr(0, down)} ${rot(bodyLean, FOOT[0], FOOT[1])}`;
      // Main cute sway happens smoothly from the waist up so legs stay steady & seamless!
      const upperXform = `${bodyXform} ${rot(bow * 18 + pleadSway * 5.8, ...P.waist)}`;

      drawing.tail.setAttribute(
        'transform',
        `${bodyXform} ${rot(tailAng, ...P.tail)} translate(${P.tail[0]} ${P.tail[1]}) scale(${tailSx.toFixed(3)} ${tailSy.toFixed(3)}) translate(${-P.tail[0]} ${-P.tail[1]})`
      );
      drawing.hairBack.setAttribute('transform', `${upperXform} ${rot(headAngle, ...P.head)} ${tr(0, headY)} ${rot(hairLag + Math.sin(t * 2.1) * 0.6, ...P.hairBack)}`);
      drawing.armR.setAttribute('transform', `${upperXform} ${rot(armAngR, ...P.armR)}`);
      // Translucent back coat stays stable with torso
      drawing.prismBackL.setAttribute('transform', upperXform);

      // Standing body vs Full Seated Body crossfade (keeps head & tail live in both poses!)
      const seated = drawing.sitBody ? smooth(0.42, 0.56, sit) : 0;
      const standing = 1 - seated;

      drawing.armR.setAttribute('opacity', standing.toFixed(3));
      drawing.prismBackL.setAttribute('opacity', standing.toFixed(3));
      drawing.shorts.setAttribute('opacity', standing.toFixed(3));
      drawing.shorts.setAttribute('transform', bodyXform);
      drawing.upperG.setAttribute('opacity', standing.toFixed(3));
      if (drawing.sitBody) {
        drawing.sitBody.setAttribute('opacity', seated.toFixed(3));
        // Lock sitBody neck strictly to head/upperG vertical motion (down - SIT_DROP) during stand/sit transitions
        // so the neck NEVER stretches apart for even a single frame!
        const sitOffsetY = down - SIT_DROP + (1 - seated) * 0 - 3 * breath * seated;
        drawing.sitBody.setAttribute('transform', tr(0, sitOffsetY));
      }

      const legGroups = [drawing.legL, drawing.legR];
      const legPivots = [P.legL, P.legR];
      legGroups.forEach((lg, i) => {
        lg.setAttribute('opacity', standing.toFixed(3));
        const [lx, ly, fx, fy] = (frame.legs || kit.STAND)[i];
        let a = clamp(-Math.atan2(fx - lx, Math.max(24, fy - ly)) * 180 / Math.PI, -22, 22);
        let lift = clamp((fy - kit.STAND[i][3]) * 3.8, -75, 22);
        // Cute puppy kicking legs when picked up by scruff!
        if (held) {
          a = (i === 0 ? 1 : -1) * 14 * Math.sin(t * 15) + (i === 0 ? 6 : -6);
          lift = -18 + (i === 0 ? 1 : -1) * 14 * Math.cos(t * 15);
        } else if (isHopJoy && hopHeight > 0.05) {
          // Tuck legs slightly upward mid-jump for extra bouncy energy!
          a += (i === 0 ? 10 : -10) * hopHeight;
          lift -= 14 * hopHeight;
        }
        const give = clamp(1 - sit * 0.42, 0.58, 1);
        const sole = FOOT[1];
        if (isPlead) {
          // Legs stay gently grounded with only the tiny 1.2° body shift — zero shorts/thigh separation!
          lg.setAttribute(
            'transform',
            `${bodyXform} translate(0 ${sole}) scale(1 ${give.toFixed(4)}) translate(0 ${-sole})`
          );
        } else {
          lg.setAttribute(
            'transform',
            `${tr(0, lift - hopHeight * 215)} ${rot(a, ...legPivots[i])} translate(0 ${sole}) scale(1 ${give.toFixed(4)}) translate(0 ${-sole})`
          );
        }
      });

      drawing.upperG.setAttribute('transform', upperXform);
      drawing.armL.setAttribute('transform', rot(armAngL, ...P.armL));
      // Translucent front coat panels remain virtually still (only subtle breathing micro-sway)
      drawing.prismL.setAttribute('transform', rot(sway * 0.6, 880, 1220));
      drawing.prismR.setAttribute('transform', rot(sway * 0.6, 1280, 1220));

      // Head & ears & ahoge
      drawing.headG.setAttribute('transform', `${upperXform} ${rot(headAngle, ...P.head)} ${tr(0, headY)}`);
      drawing.earL.setAttribute('transform', rot(earAngL, ...P.earL));
      drawing.earR.setAttribute('transform', rot(earAngR, ...P.earR));
      drawing.tuft.setAttribute('transform', rot(tuftLag, ...P.tuft));

      // Sick blue-purple face tint (strictly on Face layer)
      st.sickAlpha = lerp(st.sickAlpha, isDizzySick ? 1 : 0, ease(7, dt));
      drawing.sickRect.setAttribute('opacity', st.sickAlpha.toFixed(3));

      // ---------- Dynamic Gaze Tracking, Blinking, Brows & Talking Mouth ----------
      const shut = clamp(Math.max(frame.blink || 0, frame.eyeClose || 0), 0, 1);
      const useDynEyes = DYNAMIC_GAZE_FACES.has(rawFace) && shut < 0.55;

      if (useDynEyes) {
        drawing.dynEyesG.setAttribute('visibility', 'visible');
        drawing.eyesImg.setAttribute('visibility', 'hidden');
        const lx = clamp(look[0] || 0, -6, 6);
        const ly = clamp(look[1] || 0, -5, 5);
        const sy = clamp(1 - shut * 0.9, 0.12, 1);
        for (const side of ['L', 'R']) {
          const cfg = model.eyes[side];
          const [minX, maxX, minY, maxY] = cfg.room;
          const dx = clamp(lx * (side === 'L' ? 4.8 : 3.0), minX, maxX);
          // Soften upward eye travel (cap at -9px) so Kay never looks like she's staring at the ceiling while you work above her
          const dy = clamp(ly * 2.4, Math.max(minY, -9), Math.min(maxY, 14));
          const [cx, cy] = cfg.center;
          drawing.dynSides[side].irisEl.setAttribute('transform', tr(dx, dy));
          drawing.dynSides[side].g.setAttribute(
            'transform',
            `translate(${cx} ${cy}) scale(1 ${sy.toFixed(3)}) translate(${-cx} ${-cy})`
          );
        }
      } else {
        drawing.dynEyesG.setAttribute('visibility', 'hidden');
        drawing.eyesImg.setAttribute('visibility', 'visible');
        const eyeExpr = shut >= 0.55 && DYNAMIC_GAZE_FACES.has(rawFace) ? 'sniff' : exprId;
        setHref(drawing.eyesImg, 'lastEyesHref', faceHrefs[eyeExpr].eyes);

        // Subtle animated micro-motion for special faces (squeeze shake, heart pulse, dizzy wobble)
        let eScale = 1;
        let eDx = 0;
        if (exprId === 'flustered') eDx = 3.5 * Math.sin(t * 28);
        else if (exprId === 'love') eScale = 1 + 0.025 * Math.sin(t * 9);
        const ex = FX + FW / 2;
        const ey = FY + 315;
        drawing.eyesImg.setAttribute(
          'transform',
          `translate(${(ex + eDx).toFixed(1)} ${ey}) scale(${eScale.toFixed(3)}) translate(${-ex} ${-ey})`
        );
      }

      // Brows (subtle bounce while talking)
      if ((frame.talk || 0) > 0.2) {
        if (t - st.talkedAt > 0.8 || (t - st.talkBrowAt > 2.4 && Math.random() < dt * 0.45)) st.talkBrowAt = t;
        st.talkedAt = t;
      }
      const bft = (t - st.talkBrowAt) / 0.45;
      const browLift = bft >= 0 && bft < 1 && rawFace !== 'angry' && rawFace !== 'sleep' ? -10 * Math.sin(Math.PI * bft) ** 2 : 0;
      setHref(drawing.browsImg, 'lastBrowsHref', faceHrefs[exprId].brows);
      drawing.browsImg.setAttribute('transform', tr(0, browLift + (shut > 0.5 ? 4 : 0)));

      // Mouth (talking lip-sync overrides static mouth gently with lively open/close)
      const talkLevel = (frame.talk || 0) * (0.45 + 0.55 * Math.abs(Math.sin(t * 17)));
      if (talkLevel > 0.14 && !foodState) {
        const talkMouth = talkLevel > 0.52 ? 'happy' : 'excited';
        setHref(drawing.mouthImg, 'lastMouthHref', faceHrefs[talkMouth].mouth);
        const mx = FX + 446;
        const my = FY + 439;
        const msx = 0.86 + 0.18 * talkLevel;
        const msy = 0.42 + 0.68 * talkLevel;
        drawing.mouthImg.setAttribute('transform', `translate(${mx} ${my}) scale(${msx.toFixed(3)} ${msy.toFixed(3)}) translate(${-mx} ${-my})`);
      } else {
        setHref(drawing.mouthImg, 'lastMouthHref', faceHrefs[exprId].mouth);
        drawing.mouthImg.setAttribute('transform', '');
      }

      // Floating food prop (eat_honey / eat_mushroom)
      if (foodState && foodState.scale > 0.01) {
        const [fw, fh] = model.foods[foodState.key];
        const sz = 260;
        const rw = (fw / Math.max(fw, fh)) * sz;
        const rh = (fh / Math.max(fw, fh)) * sz;
        if (drawing.lastFoodKey !== foodState.key) {
          drawing.lastFoodKey = foodState.key;
          drawing.foodImg.setAttribute('href', foodHrefs[foodState.key]);
        }
        drawing.foodImg.setAttribute('visibility', 'visible');
        drawing.foodImg.setAttribute('width', rw.toFixed(1));
        drawing.foodImg.setAttribute('height', rh.toFixed(1));
        drawing.foodImg.setAttribute(
          'transform',
          `translate(${foodState.x.toFixed(1)} ${foodState.y.toFixed(1)}) rotate(${foodState.rot.toFixed(1)}) scale(${foodState.scale.toFixed(3)}) translate(${(-rw / 2).toFixed(1)} ${(-rh / 2).toFixed(1)})`
        );
      } else {
        drawing.foodImg.setAttribute('visibility', 'hidden');
      }

      // Overhead marks (orbit stars for dizzy, sound waves for listening, thought bubbles, !, ?)
      const mHtml = drawMarks(fc, t, frame.facing || 1, marks);
      if (mHtml !== drawing.fxWas) {
        drawing.fx.innerHTML = mHtml;
        drawing.fxWas = mHtml;
      }
    },
  };

  const body = kit.createBody(host, { figure, words: CUSTOM_WORDS });

  // ---------- Decoupled Idle Ambient Scheduler (separate from Coopanion's roam/walking setting!) ----------
  // Even if roaming/walking is turned OFF so Kay doesn't wander across the screen,
  // she gently makes cute on-the-spot puppy moments every 90~180s without disturbing work.
  const nextAmbientDelay = () => 90 + Math.random() * 90;
  const ambient = {
    enabled: true,
    quiet: false, // true when dialogOpen / still / listening (NOT paused during background thinking!)
    timer: nextAmbientDelay(),
    lastId: '',
  };
  let quietFlags = { dialogOpen: false, still: false, listening: false };
  const updateQuiet = () => {
    ambient.quiet = quietFlags.dialogOpen || quietFlags.still || quietFlags.listening;
  };
  const origStep = body.step.bind(body);
  const origSet = body.set.bind(body);
  const origDo = body.do.bind(body);
  const origPointer = body.pointer.bind(body);

  body.set = (s = {}) => {
    if (typeof s.dialogOpen === 'boolean') quietFlags.dialogOpen = s.dialogOpen;
    if (typeof s.still === 'boolean') quietFlags.still = s.still;
    if (typeof s.listening === 'boolean') quietFlags.listening = s.listening;
    if (typeof s.thinking === 'boolean') isSystemThinking = s.thinking;
    if (typeof s.ambient === 'boolean') ambient.enabled = s.ambient;
    updateQuiet();
    return origSet(s);
  };

  body.do = (word) => {
    // Manual command resets the ambient countdown so it never collides with user actions
    ambient.timer = Math.max(ambient.timer, nextAmbientDelay());
    return origDo(word);
  };

  body.pointer = (type, p) => {
    if (type === 'down') ambient.timer = Math.max(ambient.timer, nextAmbientDelay());
    return origPointer(type, p);
  };

  body.step = (dt, draw = true) => {
    if (ambient.enabled && !ambient.quiet && dt > 0 && dt < 0.25) {
      // Only trigger when Kay is calmly standing idle or sitting awake with no active gesture/expression
      const calmPose = st.curMode === 'idle' || st.curMode === 'sit';
      const busyExpr = st.hasGesture || (st.curFace !== 'neutral' && st.curFace !== 'content' && !(st.curFace === 'thinking' && isSystemThinking));
      if (calmPose && !busyExpr) {
        ambient.timer -= dt;
        if (ambient.timer <= 0) {
          const pick = pickWeightedAmbient(st.curMode === 'sit', ambient.lastId);
          ambient.timer = nextAmbientDelay();
          if (pick) {
            ambient.lastId = pick;
            origDo(pick);
            // Built-in pout & thinking have no default FACE_TONES in kit/body.js; give them cute cues!
            if (pick === 'pout') host.sound?.('poke', 'face');
            else if (pick === 'thinking') host.sound?.('hmm', 'face');
          }
        }
      }
    }
    origStep(dt, draw);
  };

  return body;
}
