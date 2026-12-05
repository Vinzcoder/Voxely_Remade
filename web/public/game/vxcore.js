/* ============================================================
   Voxely core — shared by the game client (game/index.html) and
   Studio (studio/index.html) so both always behave identically:
   same stud look, same graphics pipeline, same StarterGui engine.
   Loaded as a plain <script>; exposes window.VX.
   ============================================================ */
window.VX = (() => {
  'use strict';

  /* ---------- block look: procedural studs (no image file), UVs follow the real part size ---------- */
  function studTexture(scene) {
    const S = 128, t = new BABYLON.DynamicTexture('studTex', { width: S, height: S }, scene, true, BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
    t.wrapU = t.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE; t.hasAlpha = false;
    const g = t.getContext(), side = S * 0.5, x0 = (S - side) / 2, x1 = x0 + side, bv = S * 0.07;   // square stud, centred in a 1x1 cell
    const poly = (fill, pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = fill; g.fill(); };
    g.fillStyle = '#ececec'; g.fillRect(0, 0, S, S);                                             // flat surface
    g.strokeStyle = 'rgba(0,0,0,0.10)'; g.lineWidth = 2; g.strokeRect(1, 1, S - 2, S - 2);       // faint seam: one cell = one stud
    g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x0 + 4, x0 + 5, side, side);                    // drop shadow
    g.fillStyle = '#c4c4c4'; g.fillRect(x0, x0, side, side);                                     // stud body
    poly('#ffffff', [[x0, x0], [x1, x0], [x1 - bv, x0 + bv], [x0 + bv, x0 + bv]]);              // lit top edge
    poly('#f5f5f5', [[x0, x0], [x0 + bv, x0 + bv], [x0 + bv, x1 - bv], [x0, x1]]);               // lit left edge
    poly('#a9a9a9', [[x1, x0], [x1, x1], [x1 - bv, x1 - bv], [x1 - bv, x0 + bv]]);               // shaded right edge
    poly('#9a9a9a', [[x0, x1], [x1, x1], [x1 - bv, x1 - bv], [x0 + bv, x1 - bv]]);               // shaded bottom edge
    const gr = g.createLinearGradient(x0 + bv, x0 + bv, x1 - bv, x1 - bv); gr.addColorStop(0, '#fafafa'); gr.addColorStop(1, '#dcdcdc');
    g.fillStyle = gr; g.fillRect(x0 + bv, x0 + bv, side - bv * 2, side - bv * 2);                // top face of the stud
    t.update();
    return t;
  }

  function makeBlockMats(scene, studTex) {
    const blockMats = new Map(); // one material per colour, shared by every part (no per-part material / texture clones)
    const c3 = h => BABYLON.Color3.FromHexString(h);
    function blockMat(hex) {
      hex = /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : '#a3a3a3';
      let m = blockMats.get(hex);
      if (!m && blockMats.size >= 256) { // safety net: scripts that animate colours can't create unlimited materials (>256 colours snap to a 512-colour palette)
        const q = v => (parseInt(v, 16) >> 5) * 36; hex = '#' + [1, 3, 5].map(i => q(hex.substr(i, 2)).toString(16).padStart(2, '0')).join(''); m = blockMats.get(hex);
      }
      if (!m) {
        m = new BABYLON.StandardMaterial('block-' + hex, scene);
        m.diffuseTexture = studTex; m.diffuseColor = c3(hex); m.specularColor = BABYLON.Color3.Black();
        blockMats.set(hex, m);
      }
      return m;
    }
    return blockMat;
  }

  /* box UVs in "studs": every face is mapped from its real world size, so nothing is stretched when a part is scaled */
  function fitUV(m, w, h, d) {
    let s = m._uvSrc;
    if (!s) {
      const P = m.getVerticesData(BABYLON.VertexBuffer.PositionKind), N = m.getVerticesData(BABYLON.VertexBuffer.NormalKind);
      if (!P || !N) return;
      s = m._uvSrc = { P: Array.from(P), N: Array.from(N), uv: new Float32Array(P.length / 3 * 2) };
    }
    const { P, N, uv } = s;
    for (let i = 0, n = P.length / 3; i < n; i++) {
      const x = P[i * 3] * w, y = P[i * 3 + 1] * h, z = P[i * 3 + 2] * d, nx = Math.abs(N[i * 3]), ny = Math.abs(N[i * 3 + 1]);
      if (ny > 0.5) { uv[i * 2] = x; uv[i * 2 + 1] = z; } else if (nx > 0.5) { uv[i * 2] = z; uv[i * 2 + 1] = y; } else { uv[i * 2] = x; uv[i * 2 + 1] = y; }
    }
    m.updateVerticesData(BABYLON.VertexBuffer.UVKind, uv);
  }

  /* ---------- graphics quality: LOW / MEDIUM / MAX (one shared pipeline) ---------- */
  const GFX = {
    low:    { label: 'LOW',    short: 'LOW', res: 0.7, shadow: 0,    aa: 0, aniso: 1,  note: '70% resolution, no shadows or anti-aliasing. Lightest.' },
    medium: { label: 'MEDIUM', short: 'MED', res: 1,   shadow: 1024, aa: 1, aniso: 4,  note: 'Full resolution, soft shadows, FXAA anti-aliasing.' },
    max:    { label: 'MAX',    short: 'MAX', res: Math.max(1.25, Math.min(window.devicePixelRatio || 1, 2)), shadow: 2048, aa: 2, aniso: 16, note: 'Sharp resolution, HD shadows, 4x MSAA anti-aliasing. Heaviest.' }
  };

  function makeGfx(opts) {
    const { scene, engine, sun, cam, studTex } = opts;
    let onGfx = opts.onGfx || (() => {});
    let level = 'medium', shadowGen = null, aaPipe = null, sunKey = '';
    const SUN_DIR = sun.direction.clone().normalize();
    const shadowList = () => (shadowGen && shadowGen.getShadowMap() ? shadowGen.getShadowMap().renderList : null);
    function shade(m, cast, recv) { // flag a mesh as shadow caster / receiver (works before and after shadows are switched on)
      m._cast = !!cast; m._recv = !!recv;
      if (shadowGen) {
        const list = shadowGen.getShadowMap().renderList, i = list.indexOf(m);
        if (cast && i < 0) list.push(m); else if (!cast && i >= 0) list.splice(i, 1);
      }
      m.receiveShadows = !!(recv && shadowGen);
      return m;
    }
    function unshade(m) { // take a mesh out of the shadow pass (call before disposing it, otherwise the list keeps a dead reference)
      const list = shadowList(), i = list ? list.indexOf(m) : -1; if (i >= 0) list.splice(i, 1); m._cast = m._recv = false;
    }
    function setShadows(size) {
      if (shadowGen) { try { shadowGen.dispose(); } catch (e) {} shadowGen = null; }
      sunKey = '';
      if (size) {
        try {
          const sg = new BABYLON.ShadowGenerator(size, sun);
          sg.usePercentageCloserFiltering = true;
          sg.filteringQuality = size > 1024 ? BABYLON.ShadowGenerator.QUALITY_HIGH : BABYLON.ShadowGenerator.QUALITY_MEDIUM;
          sg.bias = 0.0008; sg.normalBias = 0.02; sg.setDarkness(0.4);
          sun.autoCalcShadowZBounds = false; sun.shadowFrustumSize = size > 1024 ? 100 : 80; sun.shadowMinZ = 1; sun.shadowMaxZ = 220;
          shadowGen = sg;
        } catch (e) { console.warn('Shadows unavailable:', e); shadowGen = null; }
      }
      const list = shadowList();
      scene.meshes.forEach(m => { if (list && m._cast && list.indexOf(m) < 0) list.push(m); m.receiveShadows = !!(shadowGen && m._recv); });
    }
    function followSun(x, y, z) { // keep the (fixed-size) shadow box centred on the player / editor view
      if (!shadowGen) return;
      const sx = Math.round(x), sy = Math.round(y), sz = Math.round(z), key = sx + ',' + sy + ',' + sz;
      if (key === sunKey) return; sunKey = key;
      sun.position = new BABYLON.Vector3(sx - SUN_DIR.x * 90, sy - SUN_DIR.y * 90, sz - SUN_DIR.z * 90);
    }
    function setAA(mode) { // 0 none, 1 FXAA, 2 MSAA 4x (falls back to FXAA without WebGL2)
      if (!mode) { if (aaPipe) { try { aaPipe.dispose(); } catch (e) {} aaPipe = null; } return; }
      try {
        if (!aaPipe) aaPipe = new BABYLON.DefaultRenderingPipeline('gfx', false, scene, [cam]);
        const msaa = mode === 2 && engine.webGLVersion >= 2;
        aaPipe.samples = msaa ? 4 : 1; aaPipe.fxaaEnabled = !msaa;
      } catch (e) { console.warn('Anti-aliasing unavailable:', e); aaPipe = null; }
    }
    function applyGfx(lv) {
      if (!GFX[lv]) lv = 'medium';
      level = lv; const c = GFX[lv];
      try { localStorage.setItem('voxely_gfx', lv); } catch (e) {}
      engine.setHardwareScalingLevel(1 / c.res); engine.resize();
      if (studTex) studTex.anisotropicFilteringLevel = Math.min(c.aniso, engine.getCaps().maxAnisotropy || 1);
      setShadows(c.shadow); setAA(c.aa);
      try { onGfx(lv); } catch (e) { console.warn('onGfx handler failed:', e); }
    }
    function savedGfx() { let v = null; try { v = new URLSearchParams(location.search).get('gfx') || localStorage.getItem('voxely_gfx'); } catch (e) {} return GFX[v] ? v : null; }
    return {
      GFX,
      get level() { return level; },
      get onGfx() { return onGfx; }, set onGfx(f) { onGfx = f || (() => {}); },
      shade, unshade, setShadows, setAA, followSun, applyGfx, savedGfx, shadowList
    };
  }

  /* ---------- StarterGui data + rendering (identical in Studio and in the game) ---------- */
  const GMARK = '//VXGUI:', GHEX = /^#[0-9a-f]{6}$/i, GIMGOK = /^(?:data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+\/=]+|https:\/\/[^\s"'<>]+)$/;
  const GFONT = { Sans: '"Source Sans 3","Segoe UI",Arial,sans-serif', Bold: '"Source Sans 3","Segoe UI",Arial,sans-serif', Code: 'Consolas,"JetBrains Mono",Menlo,monospace', Serif: 'Georgia,"Times New Roman",serif', Fun: '"Comic Sans MS","Segoe Print",cursive' };
  const GBASE = { n: '', px: [0, 0], py: [0, 0], sx: [0, 200], sy: [0, 120], ax: 0, ay: 0, rot: 0, bg: '#1f2937', bt: 0, bd: 0, bc: '#ffffff', cr: 8, vis: 1, z: 1, clip: 0 };
  const GTXT = { txt: '', tc: '#ffffff', ts: 20, f: 'Sans', ta: 'center', tya: 'center', tw: 1, tsc: 0 };
  const GCLS = {
    ScreenGui: { n: 'ScreenGui', en: 1 },
    Frame: { ...GBASE, n: 'Frame' },
    TextLabel: { ...GBASE, ...GTXT, n: 'TextLabel', sx: [0, 220], sy: [0, 50], bg: '#000000', bt: 0.45, txt: 'Label' },
    TextButton: { ...GBASE, ...GTXT, n: 'TextButton', sx: [0, 180], sy: [0, 52], bg: '#2f8bff', txt: 'Button', ts: 22 },
    ImageLabel: { ...GBASE, n: 'ImageLabel', sx: [0, 120], sy: [0, 120], bt: 1, cr: 0, img: '', st: 'Stretch' }
  };
  const GENUM = { f: Object.keys(GFONT), ta: ['left', 'center', 'right'], tya: ['top', 'center', 'bottom'], st: ['Stretch', 'Fit', 'Crop'] };
  const GBOOL = new Set(['vis', 'clip', 'tw', 'tsc', 'en']), GCOL = new Set(['bg', 'bc', 'tc']);
  const GR = { bt: [0, 1], ts: [1, 200], z: [-100, 1000], bd: [0, 50], cr: [0, 1000], rot: [-3600, 3600], ax: [-4, 4], ay: [-4, 4] };
  let gk = 0;
  function gnum(v, d, k, i) {
    if (v == null) return d; v = +v; if (!Number.isFinite(v)) return d;
    const lim = GR[k] || (i === 0 ? [-100, 100] : [-1e5, 1e5]); return Math.min(lim[1], Math.max(lim[0], v));
  }
  function gstr(k, v, d) {
    if (typeof v !== 'string') return d;
    if (GCOL.has(k)) return GHEX.test(v) ? v.toLowerCase() : d;
    if (GENUM[k]) return GENUM[k].includes(v) ? v : d;
    if (k === 'img') return v === '' || (v.length <= 600000 && GIMGOK.test(v)) ? v : d;
    return v.slice(0, k === 'txt' ? 200 : 40);
  }
  function gfield(k, d, v) {
    if (Array.isArray(d)) return [0, 1].map(i => gnum(Array.isArray(v) ? v[i] : undefined, d[i], k, i));
    if (GBOOL.has(k)) return v == null ? d : (+v ? 1 : 0);
    if (typeof d === 'number') return gnum(v, d, k);
    return gstr(k, v, d);
  }
  function gnorm(r, depth, cnt) {   // untrusted data -> clean node (unknown keys dropped, values clamped)
    cnt = cnt || { n: 0 };
    if (!r || typeof r !== 'object' || cnt.n++ >= 300 || depth > 8) return null;
    const cls = Object.prototype.hasOwnProperty.call(GCLS, r.cls) ? r.cls : null;
    if (!cls || (cls === 'ScreenGui') !== (depth === 0)) return null;
    const n = { cls, _k: 'g' + (++gk) };
    for (const k in GCLS[cls]) n[k] = gfield(k, GCLS[cls][k], r[k]);
    n.ch = [];
    if (Array.isArray(r.ch)) for (const c of r.ch.slice(0, 200)) { const x = gnorm(c, depth + 1, cnt); if (x) n.ch.push(x); }
    return n;
  }
  function guiMake(n, design) {
    const isBtn = n.cls === 'TextButton', el = document.createElement(isBtn && !design ? 'button' : 'div');
    el.style.cssText = n.cls === 'ScreenGui' ? 'position:absolute;inset:0;pointer-events:none;overflow:hidden;' : 'position:absolute;box-sizing:border-box;margin:0;padding:0;pointer-events:none;';
    n._el = el;
    if (n.cls === 'TextLabel' || isBtn) { n._t = document.createElement('span'); n._t.style.cssText = 'display:block;max-width:100%;pointer-events:none;line-height:1.15;'; el.append(n._t); }
    if (n.cls === 'ImageLabel') { n._im = document.createElement('img'); n._im.draggable = false; n._im.alt = ''; n._im.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;'; el.append(n._im); }
    if (design) { if (n._k) el.dataset.gk = n._k; if (n.cls !== 'ScreenGui') { el.style.pointerEvents = 'auto'; el.style.cursor = 'move'; } }
    else if (isBtn) { el.className = 'vxb'; el.type = 'button'; el.style.pointerEvents = 'auto'; el.style.cursor = 'pointer'; el.style.touchAction = 'manipulation'; el.addEventListener('mousedown', e => e.preventDefault()); }
    guiApply(el, n);
    n.ch.forEach(c => el.append(guiMake(c, design)));
    return el;
  }
  function guiApply(el, n) {
    const s = el.style, design = !!el.dataset.gk;
    if (n.cls === 'ScreenGui') { s.display = n.en || design ? '' : 'none'; s.opacity = design && !n.en ? '.3' : ''; return; }
    const u = a => `calc(${a[0] * 100}% + ${a[1]}px)`;
    s.left = u(n.px); s.top = u(n.py); s.width = u(n.sx); s.height = u(n.sy);
    s.transform = `translate(${-n.ax * 100}%,${-n.ay * 100}%) rotate(${n.rot}deg)`;
    s.zIndex = n.z; s.display = n.vis || design ? (n._t ? 'flex' : 'block') : 'none'; s.opacity = design && !n.vis ? '.3' : '';
    s.background = `rgba(${parseInt(n.bg.slice(1, 3), 16)},${parseInt(n.bg.slice(3, 5), 16)},${parseInt(n.bg.slice(5, 7), 16)},${1 - n.bt})`;
    s.border = n.bd > 0 ? `${n.bd}px solid ${n.bc}` : '0'; s.borderRadius = n.cr + 'px';
    s.overflow = n.clip || n._t || n._im ? 'hidden' : 'visible';
    if (n._t) {
      const t = n._t;
      s.padding = '0 6px'; s.alignItems = n.tya === 'top' ? 'flex-start' : n.tya === 'bottom' ? 'flex-end' : 'center';
      s.justifyContent = n.ta === 'left' ? 'flex-start' : n.ta === 'right' ? 'flex-end' : 'center';
      s.color = n.tc; s.fontFamily = GFONT[n.f]; s.fontWeight = n.f === 'Bold' ? '800' : '400'; s.containerType = n.tsc ? 'size' : '';
      if (t.textContent !== n.txt) t.textContent = n.txt;
      t.style.fontSize = n.tsc ? '70cqh' : n.ts + 'px'; t.style.textAlign = n.ta; t.style.whiteSpace = n.tw ? 'pre-wrap' : 'pre'; t.style.wordBreak = n.tw ? 'break-word' : 'normal';
    }
    if (n._im) {
      const im = n._im;
      if (n.img) { if (n._imSrc !== n.img) { n._imSrc = n.img; im.src = n.img; } im.style.display = ''; } else { n._imSrc = ''; im.removeAttribute('src'); im.style.display = 'none'; }
      im.style.objectFit = n.st === 'Fit' ? 'contain' : n.st === 'Crop' ? 'cover' : 'fill';
    }
  }

  /* ---------- chat filter (kata kasar -> tanda bintang; dipakai oleh klien game) ---------- */
  const LEET = { 4: 'a', '@': 'a', 8: 'b', 3: 'e', 1: 'i', '!': 'i', 0: 'o', 5: 's', '$': 's', 7: 't', '+': 't' };
  const CENSOR_EXACT = ['asu', 'babi', 'bego', 'tai', 'cok', 'cuk', 'anjir', 'kntl', 'mmk', 'ass', 'arse', 'dick', 'cock', 'cum', 'tits', 'sex', 'damn', 'hell', 'penis', 'vagina', 'nudes', 'sange', 'horny', 'bugil', 'telanjang', 'rape'];
  const CENSOR_PARTS = ['fuck', 'shit', 'bitch', 'cunt', 'pussy', 'asshole', 'bastard', 'motherfuck', 'nigg', 'faggot', 'whore', 'slut', 'wanker', 'bollock', 'retard', 'dumbass', 'jackass', 'ngentot', 'ngentod', 'entot', 'ngewe', 'memek', 'mmek', 'kontol', 'kntol', 'pepek', 'peler', 'jancuk', 'jancok', 'bangsat', 'bajingan', 'goblok', 'tolol', 'kimak', 'ndasmu', 'bgst', 'anjing', 'anjg', 'ajg', 'bokep', 'itil', 'titit'];
  const reExact = new RegExp('^(?:' + CENSOR_EXACT.map(w => w.split('').join('+')).join('|') + ')$');
  const reParts = new RegExp(CENSOR_PARTS.map(w => w.split('').join('+')).join('|'));
  const normTok = w => w.toLowerCase().replace(/[4@831!05$7+]/g, c => LEET[c] || c).replace(/[^a-z]/g, '');
  function censorTok(w) {
    const n = normTok(w);
    return n && (reExact.test(n) || reParts.test(n)) ? '*'.repeat(w.length) : w;
  }
  function censorText(s) {   // kata terlarang -> tanda bintang; spasi, angka & emoji tetap utuh
    return String(s).split(/(\s+)/).map(tok => (tok && !/^\s+$/.test(tok) ? censorTok(tok) : tok)).join('');
  }

  return { studTexture, makeBlockMats, fitUV, GFX, makeGfx, GMARK, GHEX, GIMGOK, GFONT, GCLS, GENUM, GBOOL, GCOL, GR, gnum, gstr, gfield, gnorm, guiMake, guiApply, censorText };
})();
