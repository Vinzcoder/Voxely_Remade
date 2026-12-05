/* ============================================================
   Voxely Avatar Loader — load YOUR OWN character model and animate it.
   Accepts .glb / .gltf (self-contained) / .vrm.  The model is scaled to the game's character height, stood on the
   ground, and — when it has a humanoid skeleton (Mixamo, VRoid/VRM, Rigify, Unity, Biped …) — driven by the same
   animation clips as the blocky character (game/vxanim.js).  Models that ship their own animations (Idle / Walk /
   Run / Jump …) can use those instead.  Static models (no skeleton) still bob and lean.
   Needs BABYLON + BABYLON glTF loader (game/vendor/babylonjs.loaders.min.js) + VXANIM.   Exposes window.VXAV.
   ============================================================ */
window.VXAV = (() => {
  'use strict';
  const TARGET_H = 1.8;                                   // character height in world units (same as the R6 body / collision box)
  const MAX_BYTES = 25 * 1024 * 1024, EXT_OK = /\.(glb|gltf|vrm)$/i;
  const SET0 = { scale: 1, yaw: 0, useEmbedded: true };   // user adjustable
  const clampN = (v, a, b, d) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d);
  const cleanSettings = s => ({ scale: clampN(s && s.scale, 0.4, 3, 1), yaw: ((Math.round(clampN(s && s.yaw, -360, 360, 0) / 90) * 90) % 360 + 360) % 360, useEmbedded: !s || s.useEmbedded !== false });

  function fit(av) {                                      // scale to character height + put the feet at y = 0, centred
    const B = BABYLON, meshes = av.meshes.filter(m => m.getTotalVertices && m.getTotalVertices() > 0);
    av.wrapper.scaling.setAll(1); av.facing.position.setAll(0); av.facing.rotation.y = av.settings.yaw * Math.PI / 180;
    av.wrapper.computeWorldMatrix(true);
    let mn = new B.Vector3(1e9, 1e9, 1e9), mx = new B.Vector3(-1e9, -1e9, -1e9);
    for (const m of meshes) { m.computeWorldMatrix(true); const bb = m.getBoundingInfo().boundingBox; mn = B.Vector3.Minimize(mn, bb.minimumWorld); mx = B.Vector3.Maximize(mx, bb.maximumWorld); }
    const h = mx.y - mn.y; if (!(h > 1e-5)) throw new Error('model kosong / tidak punya geometri');
    av.baseScale = TARGET_H / h; av.height = TARGET_H;
    av.facing.position.set(-(mn.x + mx.x) / 2, -mn.y, -(mn.z + mx.z) / 2);   // wrapper scale is 1 here, so world units == model units
    av.wrapper.scaling.setAll(av.baseScale * av.settings.scale);
    av.wrapper.computeWorldMatrix(true);
  }
  function buildRig(av) {
    if (av.rig && av.rig.reset) av.rig.reset();
    av.rig = null;
    const map = av.map, found = ['armL', 'armR', 'legL', 'legR'].filter(k => map[k]).length;
    if (found >= 3) { try { av.rig = VXANIM.boneRig(BABYLON, av.wrapper, map); } catch (e) { console.warn('avatar rig failed:', e); av.rig = null; } }
    av.humanoid = !!av.rig;
  }

  async function load(scene, src, settings) {            // src = { name, bytes }  ->  avatar
    const B = BABYLON, name = String(src && src.name || 'avatar.glb');
    if (!EXT_OK.test(name)) throw new Error('format harus .glb, .gltf atau .vrm');
    const bytes = src.bytes instanceof Uint8Array ? src.bytes : new Uint8Array(src.bytes);
    if (!bytes.length || bytes.length > MAX_BYTES) throw new Error('ukuran file harus di bawah 25 MB');
    if (!B.SceneLoader || !B.SceneLoader.IsPluginForExtensionAvailable || !B.SceneLoader.IsPluginForExtensionAvailable('.glb')) throw new Error('glTF loader tidak tersedia');
    const ext = /\.gltf$/i.test(name) ? '.gltf' : '.glb', url = URL.createObjectURL(new Blob([bytes]));
    let res;
    try { res = await B.SceneLoader.ImportMeshAsync('', '', url, scene, null, ext); }
    catch (e) { throw new Error('gagal membaca model: ' + (e && e.message || e)); }
    finally { URL.revokeObjectURL(url); }
    res.animationGroups.forEach(g => g.stop());
    const wrapper = new B.TransformNode('avatar', scene), facing = new B.TransformNode('avatarFacing', scene); facing.parent = wrapper;
    const all = [...new Set([...res.meshes, ...res.transformNodes])];
    all.filter(n => !n.parent).forEach(n => { n.parent = facing; });
    res.meshes.forEach(m => { m.isPickable = false; if (m.skeleton) m.alwaysSelectAsActiveMesh = true; });
    const bones = [].concat(...res.skeletons.map(s => s.bones.map(b => b.getTransformNode && b.getTransformNode()).filter(Boolean)));
    const av = { name, wrapper, facing, meshes: res.meshes, nodes: [...new Set([...all, ...bones])], skeletons: res.skeletons, groups: res.animationGroups, settings: cleanSettings(settings), bytes, rig: null, humanoid: false, embedded: {}, curEmb: null, baseScale: 1, height: TARGET_H, map: {} };
    try { fit(av); } catch (e) { av.wrapper.dispose(false, true); throw e; }
    av.map = VXANIM.mapHumanoid(av.nodes); buildRig(av);
    const names = av.groups.map(g => g.name);
    ['idle', 'walk', 'run', 'jump', 'fall', 'climb'].forEach(s => { const n = VXANIM.pickByName(names, s); if (n) av.embedded[s] = av.groups.find(g => g.name === n); });
    av.groups.forEach(g => g.targetedAnimations.forEach(t => { t.animation.enableBlending = true; t.animation.blendingSpeed = 0.08; }));
    av.hasEmbedded = !!(av.embedded.idle || av.embedded.walk);
    return av;
  }
  function adjust(av, s) {                                // live changes from the sliders (size / turn 180°)
    const old = av.settings; av.settings = cleanSettings(Object.assign({}, old, s));
    if (av.settings.yaw !== old.yaw) { fit(av); buildRig(av); } else av.wrapper.scaling.setAll(av.baseScale * av.settings.scale);
    return av.settings;
  }
  function embState(av, st) {                             // st: 0 idle 1 walk 2 jump 3 fall 4 climb  ->  play the model's own animation if it has one
    if (!av.settings.useEmbedded || !av.hasEmbedded) { if (av.curEmb) { av.curEmb.stop(); av.curEmb = null; } return false; }
    const g = st === 1 ? (av.embedded.walk || av.embedded.run) : st === 2 ? (av.embedded.jump || av.embedded.fall) : st === 3 ? (av.embedded.fall || av.embedded.jump) : st === 4 ? (av.embedded.climb || av.embedded.idle) : av.embedded.idle;
    const use = g || av.embedded.idle || null;
    if (use !== av.curEmb) { if (av.curEmb) av.curEmb.stop(); av.curEmb = use; if (use) use.start(true, 1, use.from, use.to, false); }
    return !!use;
  }
  function dispose(av) { try { if (av.curEmb) av.curEmb.stop(); av.groups.forEach(g => g.dispose()); av.wrapper.dispose(false, true); } catch (e) { /* already gone */ } }

  /* put an avatar on a character made by makeChar (R6 body parts are hidden, the avatar takes over the pose) */
  function attach(ch, av, shade) {
    detach(ch);
    ch.r6 = ch.body.getChildMeshes();                     // the blocky parts (+ hat) — hidden, not deleted, so "reset avatar" can bring them back
    ch.r6.forEach(m => m.setEnabled(false));
    av.wrapper.parent = ch.body; av.wrapper.position.setAll(0);
    ch.avatar = av; ch.rig = av.rig || null;
    ch.tagY = av.height * av.settings.scale + 0.55; if (ch.tag) ch.tag.position.y = ch.tagY;
    av.meshes.forEach(m => { if (m.getTotalVertices && m.getTotalVertices() > 0) { shade && shade(m, true, false); } });
    if (ch.fx) ch.fx.body.push(...av.meshes.filter(m => m.getTotalVertices && m.getTotalVertices() > 0));
  }
  function detach(ch) {
    if (!ch.avatar) return;
    dispose(ch.avatar); ch.avatar = null; ch.rig = null;
    (ch.r6 || []).forEach(m => { if (!m.isDisposed()) m.setEnabled(true); }); ch.r6 = null;
    ch.tagY = ch.tagYBase || ch.tagY; if (ch.tag) ch.tag.position.y = ch.tagY;
  }

  /* ---------- the player's own avatar file (kept by the Electron main process) ---------- */
  const hasBridge = () => !!(window.voxely && window.voxely.avatar);
  async function loadOwn(scene) {
    if (!hasBridge()) return null;
    const r = await window.voxely.avatar.get().catch(() => null);
    if (!r || !r.bytes || !r.meta) return null;
    return load(scene, { name: r.meta.name, bytes: r.bytes }, r.meta.settings);
  }
  async function saveOwn(file) {                          // file: a File from <input type=file>
    if (!EXT_OK.test(file.name)) throw new Error('format harus .glb, .gltf atau .vrm');
    if (file.size > MAX_BYTES) throw new Error('ukuran file harus di bawah 25 MB');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (hasBridge()) { const r = await window.voxely.avatar.set(file.name, bytes, SET0); if (!r || !r.ok) throw new Error((r && r.error) || 'gagal menyimpan avatar'); }
    return { name: file.name, bytes };
  }
  const saveSettings = s => (hasBridge() ? window.voxely.avatar.settings(cleanSettings(s)) : Promise.resolve(false));
  const clearOwn = () => (hasBridge() ? window.voxely.avatar.clear() : Promise.resolve(false));

  return { load, adjust, embState, attach, detach, dispose, loadOwn, saveOwn, saveSettings, clearOwn, cleanSettings, TARGET_H, MAX_BYTES, EXT_OK, SET0, hasBridge };
})();
