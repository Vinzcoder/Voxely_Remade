/* ============================================================
   Voxely animation clips — shared by the game client and Studio.
   • A CLIP is plain JSON (easy to edit, share in the Toolbox, embed in a game):
       { "name":"wave", "loop":false, "len":2.4, "fade":0.15, "ease":"smooth"|"linear", "speed":1, "move":false,
         "tracks": { "armR": { "rz": [[time_s, degrees], ...] }, "root": { "py": [[0,0],[0.3,0.1]] } } }
     joints: root (whole body: rx lean, ry twist, rz roll, py bob in world units), head, armL, armR, legL, legR
     channels: rx / ry / rz in DEGREES (same axes as the R6 body-part rotations: rx < 0 = limb forward,
               arm rz opens the arm outwards), py in world units. A clip only overrides the joints it contains.
   • RIGS apply the resulting pose to a body: R6 (the default blocky character) or a loaded humanoid avatar
     (glTF skeleton retargeted by bone name — see game/vxavatar.js).
   Exposes window.VXANIM.
   ============================================================ */
window.VXANIM = (() => {
  'use strict';
  const D2R = Math.PI / 180, JN = ['root', 'head', 'armL', 'armR', 'legL', 'legR'], CHN = ['rx', 'ry', 'rz', 'py'];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, u, smooth) => { u = clamp(u, 0, 1); if (smooth) u = u * u * (3 - 2 * u); return a + (b - a) * u; };

  /* ---------- clip data: validate untrusted JSON -> clean clip (or null) ---------- */
  const slug = s => String(s == null ? '' : s).trim().toLowerCase().replace(/[^\w\- ]/g, '').replace(/\s+/g, '-').slice(0, 32);
  function normClip(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = slug(raw.name); if (!name) return null;
    const T = raw.tracks && typeof raw.tracks === 'object' ? raw.tracks : null; if (!T) return null;
    const tracks = {}; let maxT = 0, nk = 0;
    for (const j of JN) {
      const tj = T[j]; if (!tj || typeof tj !== 'object') continue;
      for (const c of CHN) {
        const arr = tj[c]; if (!Array.isArray(arr)) continue;
        const keys = [];
        for (const k of arr.slice(0, 256)) {
          if (!Array.isArray(k)) continue;
          const t = +k[0], v = +k[1];
          if (!Number.isFinite(t) || !Number.isFinite(v) || t < 0 || t > 60) continue;
          keys.push([t, c === 'py' ? clamp(v, -3, 3) : clamp(v, -720, 720)]);
          if (++nk > 600) break;
        }
        if (!keys.length) continue;
        keys.sort((a, b) => a[0] - b[0]); maxT = Math.max(maxT, keys[keys.length - 1][0]);
        (tracks[j] = tracks[j] || {})[c] = keys;
      }
    }
    if (!Object.keys(tracks).length) return null;
    return { name, loop: !!raw.loop, len: clamp(+raw.len > 0 ? +raw.len : maxT || 1, 0.1, 60), fade: clamp(+raw.fade || 0.15, 0.02, 1.5),
      speed: clamp(+raw.speed || 1, 0.1, 4), ease: raw.ease === 'linear' ? 'linear' : 'smooth', move: !!raw.move, tracks };
  }
  const clipJSON = c => ({ name: c.name, loop: c.loop, len: c.len, fade: c.fade, speed: c.speed, ease: c.ease, move: c.move, tracks: c.tracks });

  function sampleKeys(keys, t, loop, len, smooth) {
    const n = keys.length; if (n === 1) return keys[0][1];
    if (loop) {                                    // periodic: the last key blends back into the first one
      t = ((t % len) + len) % len;
      const a = keys[n - 1], b = keys[0], span = Math.max(1e-6, b[0] + len - a[0]);
      if (t < b[0]) return lerp(a[1], b[1], (t + len - a[0]) / span, smooth);
      if (t >= a[0]) return lerp(a[1], b[1], (t - a[0]) / span, smooth);
    } else { if (t <= keys[0][0]) return keys[0][1]; if (t >= keys[n - 1][0]) return keys[n - 1][1]; }
    let i = 0; while (i < n - 2 && keys[i + 1][0] <= t) i++;
    const a = keys[i], b = keys[i + 1];
    return lerp(a[1], b[1], (t - a[0]) / Math.max(1e-6, b[0] - a[0]), smooth);
  }

  /* ---------- built-in clips (generated from formulas; dense keys, linear) ---------- */
  function gen(name, len, n, loop, fn, extra) {
    const tracks = {};
    for (let i = 0; i <= n; i++) {
      const t = len * i / n, o = fn(t);
      for (const j in o) for (const c in o[j]) { const tj = (tracks[j] = tracks[j] || {}); (tj[c] = tj[c] || []).push([+t.toFixed(4), +o[j][c].toFixed(3)]); }
    }
    if (loop) for (const j in tracks) for (const c in tracks[j]) tracks[j][c].pop();   // last key == first key: drop it so the loop is seamless
    return normClip(Object.assign({ name, loop, len, ease: 'linear', tracks }, extra));
  }
  const deg = r => r / D2R;
  const BUILTIN = [
    gen('wave', 2.4, 48, false, e => ({ armR: { rz: deg(2.75 + Math.sin(e * 9) * 0.3) } })),
    gen('dance', Math.PI / 2, 48, true, e => { const w = Math.sin(e * 8); return { armL: { rz: deg(-(1.9 + w * 0.8)) }, armR: { rz: deg(1.9 - w * 0.8) }, legL: { rx: deg(w * 0.4) }, legR: { rx: deg(-w * 0.4) }, root: { py: Math.abs(w) * 0.1, ry: deg(Math.sin(e * 4) * 0.6) } }; }),
    gen('cheer', 0.8, 24, true, e => { const w = Math.sin(e * Math.PI * 2 / 0.8); return { armL: { rz: deg(-(2.6 - w * 0.2)), rx: -8 }, armR: { rz: deg(2.6 + w * 0.2), rx: -8 }, root: { py: Math.abs(w) * 0.12 }, legL: { rx: 8 * w }, legR: { rx: -8 * w } }; }),
    gen('clap', 0.4, 16, true, e => { const w = (Math.sin(e * Math.PI * 2 / 0.4) + 1) / 2; return { armL: { rx: -80, rz: -(10 + 30 * (1 - w)) * -1 }, armR: { rx: -80, rz: (10 + 30 * (1 - w)) * -1 }, head: { rx: 6 } }; }),
    gen('laugh', Math.PI / 5, 24, true, e => ({ head: { rx: deg(-0.25 + 0.18 * Math.sin(e * 20)) }, root: { rx: -7, py: Math.abs(Math.sin(e * 10)) * 0.03 } })),
    normClip({ name: 'point', loop: false, len: 2, fade: 0.2, ease: 'smooth', tracks: { armR: { rx: [[0, 0], [0.3, -88], [1.7, -88], [2, 0]], rz: [[0, 0], [0.3, 4], [1.7, 4], [2, 0]] }, head: { ry: [[0, 0], [0.3, -10], [1.7, -10], [2, 0]] } } })
  ].filter(Boolean);
  BUILTIN.forEach(c => { c.builtin = true; });

  const library = new Map();                       // name -> clip   (built-in + imported + game clips)
  BUILTIN.forEach(c => library.set(c.name, c));
  function addClip(raw, source) {
    const c = normClip(raw); if (!c) return null;
    const old = library.get(c.name); if (old && old.builtin) c.name = (c.name + '-custom').slice(0, 32);   // never overwrite a built-in
    if (source) c.source = source;
    library.set(c.name, c); return c;
  }
  const removeClip = name => { const c = library.get(name); if (c && !c.builtin) { library.delete(name); return true; } return false; };
  const getClip = name => library.get(slug(name)) || null;
  const listClips = () => [...library.values()];

  /* ---------- per-character controller: two layers (0 = state override like "walk", 1 = emote) ---------- */
  const layer = () => ({ clip: null, t: 0, w: 0, dir: 0, age: 0 });
  const makeAn = () => ({ L: [layer(), layer()], over: {} });   // over: { idle|walk|jump|fall|climb : clip }
  function play(an, clip, li) {
    const l = an.L[li || 1]; if (!clip) return;
    l.clip = clip; l.t = 0; l.age = 0; l.dir = 1; if (l.w < 0) l.w = 0;
  }
  const stop = (an, li) => { const l = an.L[li == null ? 1 : li]; if (l.clip) l.dir = -1; };
  const busy = an => an.L[1].clip !== null && an.L[1].dir > 0;
  function update(an, dt) {
    for (const l of an.L) {
      if (!l.clip) continue;
      l.age += dt; l.t += dt * l.clip.speed;
      if (!l.clip.loop && l.t >= l.clip.len && l.dir > 0) l.dir = -1;
      if (l.clip.loop && !l.clip.move && l.age > 30 && l.dir > 0) l.dir = -1;      // looping emotes end by themselves after 30 s
      l.w = clamp(l.w + l.dir * dt / l.clip.fade, 0, 1);
      if (l.dir < 0 && l.w <= 0) { l.clip = null; l.dir = 0; l.w = 0; }
    }
  }
  function applyTo(an, J) {                        // blend active clips into the pose J (radians / world units)
    for (const l of an.L) {
      if (!l.clip || l.w <= 0) continue;
      const w = l.w * l.w * (3 - 2 * l.w), sm = l.clip.ease === 'smooth', tr = l.clip.tracks;
      for (const j in tr) {
        const Jj = J[j]; if (!Jj) continue;
        for (const c in tr[j]) {
          const v = sampleKeys(tr[j][c], l.t, l.clip.loop, l.clip.len, sm), val = c === 'py' ? v : v * D2R, cur = Jj[c] || 0;
          Jj[c] = cur + (val - cur) * w;
        }
      }
    }
  }
  function poseAt(clip, t) {                      // the full pose of a clip at time t (radians / world units); used by the Studio animation editor
    const J = { root: { rx: 0, ry: 0, rz: 0, py: 0 }, head: { rx: 0, ry: 0, rz: 0 }, armL: { rx: 0, ry: 0, rz: 0 }, armR: { rx: 0, ry: 0, rz: 0 }, legL: { rx: 0, ry: 0, rz: 0 }, legR: { rx: 0, ry: 0, rz: 0 } };
    for (const j in clip.tracks) for (const c in clip.tracks[j]) { const v = sampleKeys(clip.tracks[j][c], t, clip.loop, clip.len, clip.ease === 'smooth'); J[j][c] = c === 'py' ? v : v * D2R; }
    return J;
  }
  const touches = (an, j, c) => an.L.some(l => l.clip && l.w > 0 && l.clip.tracks[j] && l.clip.tracks[j][c]);

  /* ---------- rig 1: the blocky R6 character ---------- */
  function r6Rig(ch) {
    const parts = [['armL', ch.armL], ['armR', ch.armR], ['legL', ch.legL], ['legR', ch.legR], ['head', ch.head]];
    return {
      kind: 'r6',
      apply(J) {
        for (const [k, m] of parts) { if (!m) continue; const j = J[k]; m.rotation.x = j.rx || 0; m.rotation.y = j.ry || 0; m.rotation.z = j.rz || 0; }
      }
    };
  }

  /* ---------- rig 2: humanoid skeleton / rigid body-part hierarchy (glTF avatar) ----------
     Each joint rotation is a rotation about the AVATAR's own axes (x = sideways, y = up, z = forward), exactly like the R6
     parts, applied on top of the rest pose:   local' = local · Wp · Rc · D · Wp⁻¹
       Wp = parent's rest rotation (relative to the avatar wrapper), Rc = rest correction that swings a T-pose arm down to
       "arms at the sides" (R6 convention), D = the clip / procedural rotation.  Works for any bone orientation. */
  const orth = (B, m) => {
    const a = m.m, r = [0, 1, 2].map(i => { const x = a[i * 4], y = a[i * 4 + 1], z = a[i * 4 + 2], l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; });
    return B.Matrix.FromValues(r[0][0], r[0][1], r[0][2], 0, r[1][0], r[1][1], r[1][2], 0, r[2][0], r[2][1], r[2][2], 0, 0, 0, 0, 1);
  };
  function boneRig(B, wrapper, map) {
    wrapper.computeWorldMatrix(true);
    const wInv = B.Matrix.Invert(wrapper.getWorldMatrix());
    const rel = n => n.computeWorldMatrix(true).multiply(wInv);
    const ent = {}, down = new B.Vector3(0, -1, 0);
    for (const k of ['head', 'armL', 'armR', 'legL', 'legR']) {
      const n = map[k]; if (!n) continue;
      if (!n.rotationQuaternion) n.rotationQuaternion = B.Quaternion.FromEulerVector(n.rotation);
      const L = n.rotationQuaternion.toRotationMatrix(new B.Matrix()), Wp = n.parent && n.parent !== wrapper ? orth(B, rel(n.parent)) : B.Matrix.Identity();
      let Rc = B.Matrix.Identity();
      if (k !== 'head') {                          // rest correction: limb direction (joint -> next joint) swung to straight down
        const kid = (n.getChildTransformNodes ? n.getChildTransformNodes(true) : []).find(c => B.Vector3.TransformCoordinates(c.absolutePosition, wInv).subtract(B.Vector3.TransformCoordinates(n.absolutePosition, wInv)).length() > 1e-4) || null;
        if (kid) {
          const d = B.Vector3.TransformCoordinates(kid.absolutePosition, wInv).subtract(B.Vector3.TransformCoordinates(n.absolutePosition, wInv)).normalize();
          const ang = Math.acos(clamp(B.Vector3.Dot(d, down), -1, 1)), ax = B.Vector3.Cross(d, down);
          if (ang > 0.05 && ax.length() > 1e-5) {
            ax.normalize();
            let M = B.Matrix.RotationAxis(ax, ang);
            if (B.Vector3.TransformNormal(d, M).subtract(down).length() > 0.05) M = B.Matrix.RotationAxis(ax, -ang);   // pick the handedness that really lands on "down"
            Rc = M;
          }
        }
      }
      ent[k] = { node: n, A: L.multiply(Wp), Rc, Winv: B.Matrix.Invert(Wp), q: n.rotationQuaternion.clone() };
    }
    return {
      kind: 'bones', joints: Object.keys(ent),
      apply(J) {
        for (const k in ent) {          // (whole-body bob / lean / twist is applied by the caller on the character body)
          const e = ent[k], j = J[k]; if (!j) continue;
          const D = B.Matrix.RotationYawPitchRoll(j.ry || 0, j.rx || 0, j.rz || 0);
          B.Quaternion.FromRotationMatrixToRef(e.A.multiply(e.Rc).multiply(D).multiply(e.Winv), e.node.rotationQuaternion);
        }
      },
      reset() { for (const k in ent) ent[k].node.rotationQuaternion.copyFrom(ent[k].q); }
    };
  }

  /* ---------- humanoid bone detection by name (Mixamo, VRoid / VRM, Rigify, Unity, 3ds Max Biped, Roblox R15 ...) ---------- */
  function sideOf(orig) {
    const o = String(orig);
    if (/left/i.test(o)) return 'L'; if (/right/i.test(o)) return 'R';
    if (/(^|[\s._\-:|])l($|[\s._\-:|])/i.test(o) || /[a-z0-9]L$/.test(o) || /^L[A-Z]/.test(o)) return 'L';
    if (/(^|[\s._\-:|])r($|[\s._\-:|])/i.test(o) || /[a-z0-9]R$/.test(o) || /^R[A-Z]/.test(o)) return 'R';
    return '';
  }
  function mapHumanoid(nodes) {                    // nodes: array of TransformNode / Mesh  ->  { head, armL, armR, legL, legR }
    const depth = n => { let d = 0; for (let p = n.parent; p; p = p.parent) d++; return d; };
    const cand = { head: [], armL: [], armR: [], legL: [], legR: [], legGenL: [], legGenR: [] };
    for (const n of nodes) {
      const orig = n.name || '', s = orig.toLowerCase().replace(/^.*[:|]/, '').replace(/[^a-z0-9]/g, '');
      if (!s) continue;
      const side = sideOf(orig.replace(/^.*[:|]/, ''));
      if (/head$/.test(s) && !/(top|end|nub|tip)/.test(s) && !side) cand.head.push(n);
      else if (side && !/(forearm|lowerarm|elbow|hand|shoulder|clavicle|finger|thumb|index|twist)/.test(s) && (/(upperarm|uparm)/.test(s) || /^(left|right|l|r|jbip[lr]|bip01[lr])?arm[lr]?$/.test(s))) cand['arm' + side].push(n);
      else if (side && !/(lowerleg|calf|shin|foot|toe|ankle|knee|twist)/.test(s)) {
        if (/(upperleg|upleg|thigh)/.test(s)) cand['leg' + side].push(n); else if (/^(left|right|l|r|jbip[lr]|bip01[lr])?leg[lr]?$/.test(s)) cand['legGen' + side].push(n);
      }
    }
    const first = a => a.sort((x, y) => depth(x) - depth(y))[0] || null;
    return { head: first(cand.head), armL: first(cand.armL), armR: first(cand.armR), legL: first(cand.legL) || first(cand.legGenL), legR: first(cand.legR) || first(cand.legGenR) };
  }

  /* ---------- pick an embedded glTF animation for a state by its name ---------- */
  const STATE_RX = { idle: /idle|stand|breath|rest/i, walk: /walk(?!.*back)|jog/i, run: /run|sprint/i, jump: /jump|leap/i, fall: /fall|air|glide/i, climb: /climb|ladder/i };
  const pickByName = (names, state) => names.find(n => STATE_RX[state].test(n)) || null;

  return { normClip, clipJSON, sampleKeys, library, addClip, removeClip, getClip, listClips, slug, makeAn, play, stop, busy, update, applyTo, poseAt, touches, r6Rig, boneRig, mapHumanoid, pickByName, JN, CHN, D2R };
})();
