'use strict';

// Rig-adaptive animation templates & Mod Slot Role definitions for SW3 Spine Studio v7+
// Works across ALL 11 real Stick War Saga rigs (Universal/Jugg, Giant, Zombie, Crawler, Ripptor, Meric, Bomber, Hell Fist, etc.)
window.SW3_PRESETS = (() => {
  const MOD_ROLES = [
    { id: 'attack',     label: 'Attack',   loop: false, defaultName: 'Jugg-Attack1',    hasHit: true },
    { id: 'spawn',      label: 'Spawn',    loop: false, defaultName: 'Deadclops-Spawn', hasHit: false },
    { id: 'walk',       label: 'Walk',     loop: true,  defaultName: 'Walk',            hasHit: false },
    { id: 'idle',       label: 'Idle',     loop: true,  defaultName: 'Stand',           hasHit: false },
    { id: 'death',      label: 'Death',    loop: false, defaultName: 'Death',           hasHit: false },
    { id: 'skill',      label: 'Skill',    loop: false, defaultName: 'Skill1',          hasHit: true },
    { id: 'relentless', label: 'Retreat',  loop: true,  defaultName: 'Relentless',      hasHit: false }
  ];

  // Pick the first matching bone name present in the active rig
  function pickBone(rigBones, candidates) {
    if (!Array.isArray(rigBones) || !rigBones.length) return null;
    const names = new Set(rigBones.map(b => b.name));
    for (const c of candidates) {
      if (names.has(c)) return c;
    }
    const lowerMap = rigBones.map(b => ({ orig: b.name, low: b.name.toLowerCase() }));
    for (const c of candidates) {
      const lc = c.toLowerCase();
      const hit = lowerMap.find(x => x.low.includes(lc));
      if (hit) return hit.orig;
    }
    return null;
  }

  function mapRigRoles(rigBones) {
    return {
      hip:       pickBone(rigBones, ['bone', 'hip', 'pelvis', 'body', 'torso', 'root']),
      torso:     pickBone(rigBones, ['minertorso1', 'torso', 'spine', 'body', 'chest', 'bone2']),
      chest:     pickBone(rigBones, ['bone3', 'chest', 'upper_torso', 'bone2']),
      head:      pickBone(rigBones, ['minerhead1', 'head', 'skull', 'helm']),
      armFront:  pickBone(rigBones, ['minerarm3', 'arm2upper', 'arm_r', 'arm3', 'frontarm']),
      foreFront: pickBone(rigBones, ['minerarm4', 'arm2lower', 'forearm_r', 'arm4']),
      weapon:    pickBone(rigBones, ['pickaxe1', 'weapon', 'sword', 'spear', 'club', 'hand_r']),
      armBack:   pickBone(rigBones, ['minerarm1', 'arm1upper', 'arm_l', 'arm1', 'backarm']),
      foreBack:  pickBone(rigBones, ['minerarm2', 'arm1lower', 'forearm_l', 'arm2']),
      shield:    pickBone(rigBones, ['Arrow1', 'shield', 'jugg/jugger-shield2', 'hand_l']),
      legFront:  pickBone(rigBones, ['minerleg2', 'leg1upper', 'thigh_r', 'leg2', 'leg1']),
      shinFront: pickBone(rigBones, ['minerleg1', 'leg1lower', 'shin_r', 'calf_r']),
      legBack:   pickBone(rigBones, ['minerleg4', 'leg2upper', 'thigh_l', 'leg4', 'leg3']),
      shinBack:  pickBone(rigBones, ['minerleg3', 'leg2lower', 'shin_l', 'calf_l']),
      cape:      pickBone(rigBones, ['bone5', 'cape', 'cloak', 'scarf', 'tail'])
    };
  }

  const rk = arr => arr.map(([time, value, curve]) => ({ time, value, curve: curve || 'easeInOut' }));
  const tk = arr => arr.map(([time, x, y, curve]) => ({ time, x, y, curve: curve || 'easeInOut' }));

  function assign(bonesObj, bName, track, keys) {
    if (!bName || !keys || !keys.length) return;
    if (!bonesObj[bName]) bonesObj[bName] = {};
    bonesObj[bName][track] = keys;
  }

  function makeFromSpec(rigBones, opts) {
    const r = mapRigRoles(rigBones);
    const bones = {};
    const scaleY = (rigBones && rigBones.some(b => /giant/i.test(b.name))) ? 1.35 : 1.0;
    const scalePos = keys => tk(keys.map(([t, x, y, c]) => [t, Math.round(x * scaleY), Math.round(y * scaleY), c]));
    opts.apply(r, bones, scalePos);
    return {
      duration: opts.duration,
      role: opts.role,
      loop: opts.loop,
      events: opts.events ? opts.events.map(e => ({ ...e })) : [],
      bones
    };
  }

  const TEMPLATES = [
    {
      id: 'emerge_rise',
      name: 'Emerge (Trồi lên)',
      tag: 'spawn',
      tagLabel: 'SPAWN',
      role: 'spawn',
      loop: false,
      suggestedClip: 'Deadclops-Spawn',
      soilAuto: true,
      desc: 'Rises from underground (y=-250 → 0), uncoils torso & raises arms',
      build: rigBones => makeFromSpec(rigBones, {
        duration: 1.5, role: 'spawn', loop: false, events: [],
        apply(r, b, sp) {
          assign(b, r.hip,       'translate', sp([[0, -8, -250, 'easeOut'], [0.44, -2, -142, 'easeInOut'], [0.88, 6, -38, 'easeOut'], [1.18, 2, 12, 'easeInOut'], [1.5, 0, 0, 'linear']]));
          assign(b, r.torso,     'rotate',    rk([[0, 40, 'easeOut'], [0.48, 30, 'easeInOut'], [0.96, -15, 'easeOut'], [1.28, 4, 'easeInOut'], [1.5, 0, 'linear']]));
          assign(b, r.chest,     'rotate',    rk([[0, 26, 'easeOut'], [0.55, 18, 'easeInOut'], [1.0, -18, 'easeOut'], [1.5, 0, 'linear']]));
          assign(b, r.head,      'rotate',    rk([[0, -34, 'easeOut'], [0.52, -20, 'easeInOut'], [0.96, 18, 'easeOut'], [1.5, 0, 'linear']]));
          assign(b, r.armFront,  'rotate',    rk([[0, 120, 'easeOut'], [0.48, 138, 'easeInOut'], [0.96, 48, 'snap'], [1.5, 0, 'linear']]));
          assign(b, r.foreFront, 'rotate',    rk([[0, 42, 'easeOut'], [0.5, 22, 'easeInOut'], [0.96, -24, 'easeOut'], [1.5, 0, 'linear']]));
          assign(b, r.weapon,    'rotate',    rk([[0, 32, 'easeOut'], [0.96, -26, 'easeOut'], [1.5, 0, 'linear']]));
          assign(b, r.armBack,   'rotate',    rk([[0, 108, 'easeOut'], [0.48, 124, 'easeInOut'], [0.96, -28, 'snap'], [1.5, 0, 'linear']]));
          assign(b, r.foreBack,  'rotate',    rk([[0, 28, 'easeOut'], [0.96, -16, 'easeOut'], [1.5, 0, 'linear']]));
          assign(b, r.legFront,  'rotate',    rk([[0, -32, 'easeOut'], [0.78, -14, 'easeOut'], [1.5, 0, 'linear']]));
          assign(b, r.legBack,   'rotate',    rk([[0, 22, 'easeOut'], [0.78, 10, 'easeOut'], [1.5, 0, 'linear']]));
          assign(b, r.cape,      'rotate',    rk([[0, -28, 'easeOut'], [0.85, 28, 'easeInOut'], [1.5, 0, 'linear']]));
        }
      })
    },
    {
      id: 'burrow_dive',
      name: 'Burrow Dive (Lặn xuống)',
      tag: 'spawn',
      tagLabel: 'SPAWN',
      role: 'spawn',
      loop: false,
      suggestedClip: 'Burrow-Down',
      soilAuto: true,
      desc: 'Crouches and sinks underground (y=0 → -250)',
      build: rigBones => makeFromSpec(rigBones, {
        duration: 1.05, role: 'spawn', loop: false, events: [],
        apply(r, b, sp) {
          assign(b, r.hip,      'translate', sp([[0, 0, 0, 'easeOut'], [0.22, -4, 18, 'easeIn'], [0.7, 0, -145, 'easeIn'], [1.05, 0, -250, 'linear']]));
          assign(b, r.torso,    'rotate',    rk([[0, 0, 'easeOut'], [0.25, -18, 'easeIn'], [0.75, 34, 'easeOut'], [1.05, 42, 'linear']]));
          assign(b, r.head,     'rotate',    rk([[0, 0, 'easeOut'], [0.3, -24, 'easeInOut'], [1.05, -38, 'linear']]));
          assign(b, r.armFront, 'rotate',    rk([[0, 0, 'easeOut'], [0.25, 92, 'easeIn'], [1.05, 132, 'linear']]));
          assign(b, r.armBack,  'rotate',    rk([[0, 0, 'easeOut'], [0.25, 86, 'easeIn'], [1.05, 122, 'linear']]));
          assign(b, r.legFront, 'rotate',    rk([[0, 0, 'easeOut'], [0.4, -36, 'easeInOut'], [1.05, -42, 'linear']]));
        }
      })
    },
    {
      id: 'heavy_slam',
      name: 'Heavy Slam',
      tag: 'combat',
      tagLabel: 'COMBAT',
      role: 'attack',
      loop: false,
      suggestedClip: 'Jugg-Attack1',
      desc: 'Overhead windup slam with Hit event at 0.55s',
      build: rigBones => makeFromSpec(rigBones, {
        duration: 1.0, role: 'attack', loop: false, events: [{ time: 0.55, name: 'Hit' }],
        apply(r, b, sp) {
          assign(b, r.hip,       'translate', sp([[0, 0, 0, 'easeOut'], [0.34, -20, 12, 'snap'], [0.55, 32, -18, 'easeInOut'], [1, 0, 0, 'linear']]));
          assign(b, r.torso,     'rotate',    rk([[0, 0, 'easeOut'], [0.34, 20, 'snap'], [0.55, -28, 'easeInOut'], [1, 0, 'linear']]));
          assign(b, r.chest,     'rotate',    rk([[0, 0, 'easeOut'], [0.34, 14, 'snap'], [0.55, -20, 'easeInOut'], [1, 0, 'linear']]));
          assign(b, r.armFront,  'rotate',    rk([[0, -20, 'easeOut'], [0.34, 125, 'snap'], [0.55, 10, 'easeInOut'], [1, -20, 'linear']]));
          assign(b, r.foreFront, 'rotate',    rk([[0, 15, 'easeOut'], [0.34, 40, 'snap'], [0.55, -18, 'easeInOut'], [1, 15, 'linear']]));
          assign(b, r.weapon,    'rotate',    rk([[0, -10, 'easeOut'], [0.34, 42, 'snap'], [0.55, -68, 'easeInOut'], [1, -10, 'linear']]));
          assign(b, r.armBack,   'rotate',    rk([[0, 0, 'easeOut'], [0.34, -26, 'snap'], [0.55, 22, 'easeInOut'], [1, 0, 'linear']]));
          assign(b, r.head,      'rotate',    rk([[0, 0, 'easeOut'], [0.34, -14, 'snap'], [0.55, 16, 'easeInOut'], [1, 0, 'linear']]));
          assign(b, r.legFront,  'rotate',    rk([[0, 8, 'easeOut'], [0.34, 20, 'snap'], [0.55, 28, 'easeInOut'], [1, 8, 'linear']]));
          assign(b, r.legBack,   'rotate',    rk([[0, -8, 'easeOut'], [0.34, -18, 'snap'], [0.55, -28, 'easeInOut'], [1, -8, 'linear']]));
        }
      })
    },
    {
      id: 'quick_slash',
      name: 'Quick Slash',
      tag: 'combat',
      tagLabel: 'COMBAT',
      role: 'attack',
      loop: false,
      suggestedClip: 'Swordwrath-Attack1',
      desc: 'Fast lunge diagonal sword cut (Hit at 0.24s)',
      build: rigBones => makeFromSpec(rigBones, {
        duration: 0.56, role: 'attack', loop: false, events: [{ time: 0.24, name: 'Hit' }],
        apply(r, b, sp) {
          assign(b, r.hip,       'translate', sp([[0, 0, 0, 'easeOut'], [0.14, -14, -6, 'snap'], [0.24, 30, -4, 'easeOut'], [0.56, 0, 0, 'linear']]));
          assign(b, r.torso,     'rotate',    rk([[0, 0, 'easeOut'], [0.14, 16, 'snap'], [0.24, -22, 'easeInOut'], [0.56, 0, 'linear']]));
          assign(b, r.armFront,  'rotate',    rk([[0, 0, 'easeOut'], [0.14, 96, 'snap'], [0.24, -46, 'easeInOut'], [0.56, 0, 'linear']]));
          assign(b, r.foreFront, 'rotate',    rk([[0, 0, 'easeOut'], [0.14, 32, 'snap'], [0.24, -28, 'easeInOut'], [0.56, 0, 'linear']]));
          assign(b, r.weapon,    'rotate',    rk([[0, 0, 'easeOut'], [0.14, 24, 'snap'], [0.24, -84, 'easeInOut'], [0.56, 0, 'linear']]));
          assign(b, r.legFront,  'rotate',    rk([[0, 0, 'easeOut'], [0.24, 28, 'easeInOut'], [0.56, 0, 'linear']]));
          assign(b, r.legBack,   'rotate',    rk([[0, 0, 'easeOut'], [0.24, -26, 'easeInOut'], [0.56, 0, 'linear']]));
        }
      })
    },
    {
      id: 'spear_thrust',
      name: 'Spear Thrust',
      tag: 'combat',
      tagLabel: 'COMBAT',
      role: 'attack',
      loop: false,
      suggestedClip: 'Spearton-Attack1',
      desc: 'Shield-braced lunge thrust forward (Hit at 0.30s)',
      build: rigBones => makeFromSpec(rigBones, {
        duration: 0.72, role: 'attack', loop: false, events: [{ time: 0.30, name: 'Hit' }],
        apply(r, b, sp) {
          assign(b, r.hip,       'translate', sp([[0, 0, 0, 'easeOut'], [0.18, -18, -8, 'snap'], [0.30, 32, -6, 'easeOut'], [0.72, 0, 0, 'linear']]));
          assign(b, r.torso,     'rotate',    rk([[0, 0, 'easeOut'], [0.18, 12, 'snap'], [0.30, -14, 'easeInOut'], [0.72, 0, 'linear']]));
          assign(b, r.armFront,  'rotate',    rk([[0, 0, 'easeOut'], [0.18, -12, 'snap'], [0.30, 84, 'easeOut'], [0.72, 0, 'linear']]));
          assign(b, r.foreFront, 'rotate',    rk([[0, 0, 'easeOut'], [0.18, 42, 'snap'], [0.30, -10, 'easeOut'], [0.72, 0, 'linear']]));
          assign(b, r.weapon,    'rotate',    rk([[0, 0, 'easeOut'], [0.30, -82, 'easeOut'], [0.72, 0, 'linear']]));
          assign(b, r.armBack,   'rotate',    rk([[0, 0, 'easeOut'], [0.30, 22, 'easeInOut'], [0.72, 0, 'linear']]));
          assign(b, r.shield,    'rotate',    rk([[0, 0, 'easeOut'], [0.30, -14, 'easeInOut'], [0.72, 0, 'linear']]));
        }
      })
    },
    {
      id: 'shield_bash',
      name: 'Shield Bash',
      tag: 'combat',
      tagLabel: 'COMBAT',
      role: 'attack',
      loop: false,
      suggestedClip: 'Jugg-Attack2',
      desc: 'Charging shoulder & shield slam forward (Hit at 0.42s)',
      build: rigBones => makeFromSpec(rigBones, {
        duration: 0.85, role: 'attack', loop: false, events: [{ time: 0.42, name: 'Hit' }],
        apply(r, b, sp) {
          assign(b, r.hip,      'translate', sp([[0, 0, 0, 'easeOut'], [0.22, -24, -6, 'snap'], [0.42, 48, 4, 'easeInOut'], [0.85, 0, 0, 'linear']]));
          assign(b, r.torso,    'rotate',    rk([[0, 0, 'easeOut'], [0.22, 14, 'snap'], [0.42, -18, 'easeInOut'], [0.85, 0, 'linear']]));
          assign(b, r.armBack,  'rotate',    rk([[0, 0, 'easeOut'], [0.22, 20, 'snap'], [0.42, -36, 'easeInOut'], [0.85, 0, 'linear']]));
          assign(b, r.armFront, 'rotate',    rk([[0, -10, 'easeOut'], [0.22, 32, 'snap'], [0.42, -18, 'easeInOut'], [0.85, -10, 'linear']]));
          assign(b, r.legFront, 'rotate',    rk([[0, 10, 'easeOut'], [0.22, 26, 'snap'], [0.42, 32, 'easeInOut'], [0.85, 10, 'linear']]));
          assign(b, r.legBack,  'rotate',    rk([[0, -10, 'easeOut'], [0.22, -24, 'snap'], [0.42, -32, 'easeInOut'], [0.85, -10, 'linear']]));
        }
      })
    },
    {
      id: 'bow_shoot',
      name: 'Bow Draw & Shot',
      tag: 'combat',
      tagLabel: 'COMBAT',
      role: 'attack',
      loop: false,
      suggestedClip: 'Archidon-Draw',
      desc: 'Raise bow, pull string, hold, release snap (Hit at 0.68s)',
      build: rigBones => makeFromSpec(rigBones, {
        duration: 1.0, role: 'attack', loop: false, events: [{ time: 0.68, name: 'Hit' }],
        apply(r, b) {
          assign(b, r.torso,     'rotate', rk([[0, 0, 'easeOut'], [0.28, 6, 'linear'], [0.64, 10, 'snap'], [0.72, -6, 'easeInOut'], [1.0, 0, 'linear']]));
          assign(b, r.armBack,   'rotate', rk([[0, 0, 'easeOut'], [0.28, 78, 'linear'], [0.64, 80, 'snap'], [0.74, 88, 'easeInOut'], [1.0, 0, 'linear']]));
          assign(b, r.foreBack,  'rotate', rk([[0, 0, 'easeOut'], [0.28, -14, 'linear'], [0.64, -14, 'linear'], [1.0, 0, 'linear']]));
          assign(b, r.armFront,  'rotate', rk([[0, 0, 'easeOut'], [0.28, 86, 'easeInOut'], [0.64, 118, 'snap'], [0.72, 58, 'easeInOut'], [1.0, 0, 'linear']]));
          assign(b, r.foreFront, 'rotate', rk([[0, 0, 'easeOut'], [0.28, 22, 'easeInOut'], [0.64, 72, 'snap'], [0.72, -12, 'easeInOut'], [1.0, 0, 'linear']]));
          assign(b, r.head,      'rotate', rk([[0, 0, 'easeOut'], [0.3, -8, 'linear'], [0.72, 6, 'easeInOut'], [1.0, 0, 'linear']]));
        }
      })
    },
    {
      id: 'leap_attack',
      name: 'Leap / Jump Strike',
      tag: 'combat',
      tagLabel: 'SKILL',
      role: 'skill',
      loop: false,
      suggestedClip: 'Skill1',
      desc: 'Crouch → soar (y=+165) → plunging smash (Hit at 0.86s)',
      build: rigBones => makeFromSpec(rigBones, {
        duration: 1.25, role: 'skill', loop: false, events: [{ time: 0.86, name: 'Hit' }],
        apply(r, b, sp) {
          assign(b, r.hip,      'translate', sp([[0, 0, 0, 'easeOut'], [0.22, -10, -48, 'easeOut'], [0.54, 16, 165, 'easeIn'], [0.86, 48, -22, 'easeOut'], [1.25, 0, 0, 'linear']]));
          assign(b, r.torso,    'rotate',    rk([[0, 0, 'easeOut'], [0.22, -24, 'easeOut'], [0.54, 24, 'snap'], [0.86, -34, 'easeInOut'], [1.25, 0, 'linear']]));
          assign(b, r.armFront, 'rotate',    rk([[0, 0, 'easeOut'], [0.22, -32, 'easeOut'], [0.54, 152, 'snap'], [0.86, 10, 'easeInOut'], [1.25, 0, 'linear']]));
          assign(b, r.weapon,   'rotate',    rk([[0, 0, 'easeOut'], [0.54, 48, 'snap'], [0.86, -78, 'easeInOut'], [1.25, 0, 'linear']]));
          assign(b, r.legFront, 'rotate',    rk([[0, 0, 'easeOut'], [0.22, -36, 'easeOut'], [0.54, 42, 'easeIn'], [0.86, 26, 'easeOut'], [1.25, 0, 'linear']]));
          assign(b, r.legBack,  'rotate',    rk([[0, 0, 'easeOut'], [0.22, 32, 'easeOut'], [0.54, -38, 'easeIn'], [0.86, -24, 'easeOut'], [1.25, 0, 'linear']]));
          assign(b, r.cape,     'rotate',    rk([[0, 0, 'easeOut'], [0.54, -46, 'easeIn'], [0.86, 42, 'easeOut'], [1.25, 0, 'linear']]));
        }
      })
    },
    {
      id: 'walk_cycle',
      name: 'Walk Cycle',
      tag: 'motion',
      tagLabel: 'LOOP',
      role: 'walk',
      loop: true,
      suggestedClip: 'Walk',
      desc: 'Smooth looping two-step march with hip bob & arm swing',
      build: rigBones => makeFromSpec(rigBones, {
        duration: 0.9, role: 'walk', loop: true, events: [],
        apply(r, b, sp) {
          assign(b, r.hip,       'translate', sp([[0, 0, 0, 'easeInOut'], [0.22, 0, 12, 'easeInOut'], [0.45, 0, -2, 'easeInOut'], [0.67, 0, 12, 'easeInOut'], [0.9, 0, 0, 'linear']]));
          assign(b, r.torso,     'rotate',    rk([[0, -8, 'easeInOut'], [0.45, -12, 'easeInOut'], [0.9, -8, 'linear']]));
          assign(b, r.legFront,  'rotate',    rk([[0, 28, 'easeInOut'], [0.45, -26, 'easeInOut'], [0.9, 28, 'linear']]));
          assign(b, r.shinFront, 'rotate',    rk([[0, -10, 'easeInOut'], [0.22, -28, 'easeInOut'], [0.45, -6, 'easeInOut'], [0.67, -20, 'easeInOut'], [0.9, -10, 'linear']]));
          assign(b, r.legBack,   'rotate',    rk([[0, -26, 'easeInOut'], [0.45, 28, 'easeInOut'], [0.9, -26, 'linear']]));
          assign(b, r.shinBack,  'rotate',    rk([[0, -6, 'easeInOut'], [0.22, -22, 'easeInOut'], [0.45, -10, 'easeInOut'], [0.67, -28, 'easeInOut'], [0.9, -6, 'linear']]));
          assign(b, r.armFront,  'rotate',    rk([[0, -16, 'easeInOut'], [0.45, 18, 'easeInOut'], [0.9, -16, 'linear']]));
          assign(b, r.armBack,   'rotate',    rk([[0, 10, 'easeInOut'], [0.45, -10, 'easeInOut'], [0.9, 10, 'linear']]));
        }
      })
    },
    {
      id: 'idle_breathe',
      name: 'Idle Breathe',
      tag: 'motion',
      tagLabel: 'LOOP',
      role: 'idle',
      loop: true,
      suggestedClip: 'Stand',
      desc: 'Subtle looping chest, shoulder, head, and cape breathing',
      build: rigBones => makeFromSpec(rigBones, {
        duration: 1.6, role: 'idle', loop: true, events: [],
        apply(r, b, sp) {
          assign(b, r.hip,      'translate', sp([[0, 0, 0, 'easeInOut'], [0.8, 0, -8, 'easeInOut'], [1.6, 0, 0, 'linear']]));
          assign(b, r.torso,    'rotate',    rk([[0, 0, 'easeInOut'], [0.8, -4, 'easeInOut'], [1.6, 0, 'linear']]));
          assign(b, r.armFront, 'rotate',    rk([[0, 0, 'easeInOut'], [0.8, 6, 'easeInOut'], [1.6, 0, 'linear']]));
          assign(b, r.head,     'rotate',    rk([[0, 0, 'easeInOut'], [0.8, 5, 'easeInOut'], [1.6, 0, 'linear']]));
          assign(b, r.cape,     'rotate',    rk([[0, 0, 'easeInOut'], [0.8, 12, 'easeInOut'], [1.6, 0, 'linear']]));
        }
      })
    },
    {
      id: 'hover_fly',
      name: 'Hover / Fly Idle',
      tag: 'motion',
      tagLabel: 'LOOP',
      role: 'idle',
      loop: true,
      suggestedClip: 'Fly-Idle',
      desc: 'Airborne floating sway (y=+85) with trailing legs & cape',
      build: rigBones => makeFromSpec(rigBones, {
        duration: 1.6, role: 'idle', loop: true, events: [],
        apply(r, b, sp) {
          assign(b, r.hip,       'translate', sp([[0, 0, 72, 'easeInOut'], [0.8, 0, 102, 'easeInOut'], [1.6, 0, 72, 'linear']]));
          assign(b, r.torso,     'rotate',    rk([[0, -14, 'easeInOut'], [0.8, -8, 'easeInOut'], [1.6, -14, 'linear']]));
          assign(b, r.legFront,  'rotate',    rk([[0, -24, 'easeInOut'], [0.8, -32, 'easeInOut'], [1.6, -24, 'linear']]));
          assign(b, r.shinFront, 'rotate',    rk([[0, -26, 'easeInOut'], [0.8, -14, 'easeInOut'], [1.6, -26, 'linear']]));
          assign(b, r.legBack,   'rotate',    rk([[0, -12, 'easeInOut'], [0.8, -22, 'easeInOut'], [1.6, -12, 'linear']]));
          assign(b, r.armFront,  'rotate',    rk([[0, 18, 'easeInOut'], [0.8, 30, 'easeInOut'], [1.6, 18, 'linear']]));
          assign(b, r.armBack,   'rotate',    rk([[0, -22, 'easeInOut'], [0.8, -10, 'easeInOut'], [1.6, -22, 'linear']]));
          assign(b, r.cape,      'rotate',    rk([[0, 28, 'easeInOut'], [0.8, 46, 'easeInOut'], [1.6, 28, 'linear']]));
        }
      })
    },
    {
      id: 'boss_roar',
      name: 'Boss Roar / Summon',
      tag: 'spawn',
      tagLabel: 'SKILL',
      role: 'skill',
      loop: false,
      suggestedClip: 'Skill1',
      desc: 'Wide arms, chest thrown back, dramatic Phase 2 summon shout',
      build: rigBones => makeFromSpec(rigBones, {
        duration: 1.35, role: 'skill', loop: false, events: [{ time: 0.48, name: 'Hit' }],
        apply(r, b, sp) {
          assign(b, r.hip,      'translate', sp([[0, 0, 0, 'easeOut'], [0.22, -6, -28, 'easeOut'], [0.48, 0, 18, 'easeInOut'], [1.0, 0, 12, 'easeInOut'], [1.35, 0, 0, 'linear']]));
          assign(b, r.torso,    'rotate',    rk([[0, 0, 'easeOut'], [0.22, -16, 'snap'], [0.48, 22, 'easeInOut'], [1.0, 18, 'easeInOut'], [1.35, 0, 'linear']]));
          assign(b, r.head,     'rotate',    rk([[0, 0, 'easeOut'], [0.22, 16, 'snap'], [0.48, -32, 'easeInOut'], [1.0, -26, 'easeInOut'], [1.35, 0, 'linear']]));
          assign(b, r.armFront, 'rotate',    rk([[0, 0, 'easeOut'], [0.48, 122, 'easeInOut'], [1.0, 114, 'easeInOut'], [1.35, 0, 'linear']]));
          assign(b, r.armBack,  'rotate',    rk([[0, 0, 'easeOut'], [0.48, -110, 'easeInOut'], [1.0, -104, 'easeInOut'], [1.35, 0, 'linear']]));
          assign(b, r.cape,     'rotate',    rk([[0, 0, 'easeOut'], [0.48, 42, 'easeInOut'], [1.35, 0, 'linear']]));
        }
      })
    },
    {
      id: 'death_collapse',
      name: 'Death Collapse',
      tag: 'reaction',
      tagLabel: 'DEATH',
      role: 'death',
      loop: false,
      suggestedClip: 'Death',
      desc: 'Knockback stagger, knees buckle, final collapse (no loop)',
      build: rigBones => makeFromSpec(rigBones, {
        duration: 1.15, role: 'death', loop: false, events: [],
        apply(r, b, sp) {
          assign(b, r.hip,      'translate', sp([[0, 0, 0, 'easeOut'], [0.25, -24, -12, 'easeIn'], [0.68, -68, -135, 'snap'], [0.85, -82, -158, 'easeOut'], [1.15, -86, -162, 'linear']]));
          assign(b, r.torso,    'rotate',    rk([[0, 0, 'easeOut'], [0.25, 22, 'easeIn'], [0.68, 86, 'easeOut'], [1.15, 92, 'linear']]));
          assign(b, r.head,     'rotate',    rk([[0, 0, 'easeOut'], [0.25, -26, 'easeIn'], [0.82, 18, 'easeOut'], [1.15, 14, 'linear']]));
          assign(b, r.armFront, 'rotate',    rk([[0, 0, 'easeOut'], [0.25, 65, 'easeIn'], [0.85, 132, 'easeOut'], [1.15, 138, 'linear']]));
          assign(b, r.armBack,  'rotate',    rk([[0, 0, 'easeOut'], [0.25, -48, 'easeIn'], [0.85, -92, 'easeOut'], [1.15, -96, 'linear']]));
          assign(b, r.legFront, 'rotate',    rk([[0, 0, 'easeOut'], [0.35, 42, 'easeIn'], [0.85, 76, 'easeOut'], [1.15, 82, 'linear']]));
          assign(b, r.legBack,  'rotate',    rk([[0, 0, 'easeOut'], [0.35, 24, 'easeIn'], [0.85, 68, 'easeOut'], [1.15, 74, 'linear']]));
        }
      })
    },
    {
      id: 'hit_stagger',
      name: 'Hit React / Retreat',
      tag: 'reaction',
      tagLabel: 'REACT',
      role: 'relentless',
      loop: false,
      suggestedClip: 'Hit-React',
      desc: 'Crisp impact recoil & recovery (great for Hurt / Retreat)',
      build: rigBones => makeFromSpec(rigBones, {
        duration: 0.48, role: 'relentless', loop: false, events: [],
        apply(r, b, sp) {
          assign(b, r.hip,      'translate', sp([[0, 0, 0, 'snap'], [0.12, -26, -8, 'easeOut'], [0.48, 0, 0, 'linear']]));
          assign(b, r.torso,    'rotate',    rk([[0, 0, 'snap'], [0.12, 26, 'easeOut'], [0.48, 0, 'linear']]));
          assign(b, r.head,     'rotate',    rk([[0, 0, 'snap'], [0.12, -22, 'easeOut'], [0.48, 0, 'linear']]));
          assign(b, r.armFront, 'rotate',    rk([[0, 0, 'snap'], [0.12, 42, 'easeOut'], [0.48, 0, 'linear']]));
          assign(b, r.armBack,  'rotate',    rk([[0, 0, 'snap'], [0.12, -32, 'easeOut'], [0.48, 0, 'linear']]));
        }
      })
    }
  ];

  return { MOD_ROLES, TEMPLATES, mapRigRoles };
})();
