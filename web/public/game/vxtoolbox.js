/* ============================================================
   Voxely Toolbox client — community items (models, scripts, animation clips, avatars) shared between players.
   • Items live on the game server (REST  /api/toolbox, see server-reference/toolbox.js).
   • If the server has no Toolbox yet (404 / 501) or is unreachable, everything still works LOCALLY: items are kept in the
     app-data folder (Electron) and the UI says so.  Nothing downloaded is trusted: every item is re-validated here.
   Exposes window.VXT.
   ============================================================ */
window.VXT = (() => {
  'use strict';
  const TYPES = ['model', 'script', 'animation', 'avatar'];
  const LIM = { parts: 1500, code: 60000, avatarBytes: 8 * 1024 * 1024, name: 60, desc: 300 };
  let cfg = { server: '', token: '' }, serverOK = null;   // serverOK: null = not tried yet, true / false after the first call
  const setup = (server, token) => { cfg = { server: String(server || '').replace(/\/+$/, ''), token: String(token || '') }; serverOK = null; };
  const bridge = () => (window.voxely && window.voxely.toolbox) || null;
  const num = (v, d, a, b) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d);
  const HEX = /^#[0-9a-f]{6}$/i;

  /* ---------- validation / cleaning (untrusted data in, clean data out) ---------- */
  function normPart(p) {
    if (!p || typeof p !== 'object') return null;
    return { n: String(p.n == null ? 'Part' : p.n).slice(0, 30), x: num(p.x, 0, -5000, 5000), y: num(p.y, 0, -500, 5000), z: num(p.z, 0, -5000, 5000),
      w: num(p.w, 1, 0.2, 2000), h: num(p.h, 1, 0.2, 500), d: num(p.d, 1, 0.2, 2000), c: HEX.test(p.c) ? p.c.toLowerCase() : '#a3a3a3', r: num(p.r, 0, -3600, 3600),
      t: num(p.t, 0, 0, 0.95), cc: p.cc === 0 || p.cc === false ? 0 : 1, l: p.l ? 1 : 0, k: p.k ? 1 : 0, sp: 0 };   // a shared model can never bring a spawn point along
  }
  function cleanData(type, d) {
    if (type === 'model') {
      const parts = (d && Array.isArray(d.parts) ? d.parts : []).slice(0, LIM.parts).map(normPart).filter(Boolean);
      const scripts = (d && Array.isArray(d.scripts) ? d.scripts : []).slice(0, 5).filter(s => s && typeof s.code === 'string' && !s.code.startsWith('//VX')).map(s => ({ name: String(s.name || 'Script').slice(0, 30), code: s.code.slice(0, LIM.code) }));
      return parts.length ? { parts, scripts } : null;
    }
    if (type === 'script') return d && typeof d.code === 'string' && d.code.length ? { name: String(d.name || 'Script').slice(0, 30), code: d.code.slice(0, LIM.code) } : null;
    if (type === 'animation') return window.VXANIM ? (VXANIM.normClip(d) ? VXANIM.clipJSON(VXANIM.normClip(d)) : null) : null;
    if (type === 'avatar') return d && typeof d.b64 === 'string' && /^[A-Za-z0-9+/=]+$/.test(d.b64) && d.b64.length < LIM.avatarBytes * 1.4 && /\.(glb|gltf|vrm)$/i.test(d.name || '') ? { name: String(d.name).slice(0, 80), b64: d.b64 } : null;
    return null;
  }
  const clean = (it, full) => {
    if (!it || typeof it !== 'object' || !TYPES.includes(it.type)) return null;
    const o = { id: String(it.id || '').replace(/[^\w-]/g, '').slice(0, 64), type: it.type, name: String(it.name || 'Untitled').slice(0, LIM.name), desc: String(it.desc || '').slice(0, LIM.desc),
      tags: (Array.isArray(it.tags) ? it.tags : []).slice(0, 5).map(t => String(t).slice(0, 20)), author: String(it.author || '').slice(0, 40), authorId: String(it.authorId || '').slice(0, 64),
      size: num(it.size, 0, 0, 1e9), likes: num(it.likes, 0, 0, 1e9), uses: num(it.uses, 0, 0, 1e9), createdAt: num(it.createdAt, 0, 0, 4e12), mine: !!it.mine, source: it.source === 'local' ? 'local' : 'server',
      thumb: typeof it.thumb === 'string' && /^(data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+|https:\/\/[^\s"'<>]+)$/.test(it.thumb) && it.thumb.length < 80000 ? it.thumb : '' };
    if (full) { o.data = cleanData(it.type, it.data); if (!o.data) return null; }
    return o.id ? o : null;
  };

  /* ---------- server ---------- */
  async function api(path, opts) {
    if (!cfg.server) throw new Error('no-server');
    const r = await fetch(cfg.server + '/api/toolbox' + path, Object.assign({ signal: AbortSignal.timeout(20000) }, opts, { headers: Object.assign({ Authorization: 'Bearer ' + cfg.token, 'Content-Type': 'application/json' }, opts && opts.headers) }));
    if (r.status === 404 || r.status === 501) { serverOK = false; throw new Error('no-toolbox'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'HTTP ' + r.status), { status: r.status });
    serverOK = true; return d;
  }
  const hasServer = () => !!cfg.server && serverOK !== false;

  /* ---------- local fallback ---------- */
  const lsGet = () => { try { return JSON.parse(localStorage.getItem('voxely_toolbox') || '[]'); } catch (e) { return []; } };
  const lsSet = a => { try { localStorage.setItem('voxely_toolbox', JSON.stringify(a)); return true; } catch (e) { return false; } };
  const localList = async () => { const b = bridge(); return (b ? await b.list().catch(() => []) : lsGet().map(i => ({ ...i, data: undefined }))) || []; };
  async function localGet(id) { const b = bridge(); if (b) return b.get(id); return lsGet().find(i => i.id === id) || null; }
  async function localPut(item) {
    const b = bridge();
    if (b) { const r = await b.put(item); if (!r || !r.ok) throw new Error((r && r.error) || 'gagal menyimpan'); return r.id; }
    const id = item.id || Math.random().toString(36).slice(2, 12), a = lsGet().filter(i => i.id !== id); a.unshift({ ...item, id }); if (!lsSet(a.slice(0, 100))) throw new Error('penyimpanan browser penuh'); return id;
  }

  /* ---------- public API ---------- */
  // scope: 'community' (everyone's, server) | 'mine' (my uploads on the server) | 'local' (this computer)
  async function list({ type = '', q = '', scope = 'community', sort = 'new', page = 1 } = {}) {
    if (scope !== 'local' && hasServer()) {
      try {
        const qs = new URLSearchParams({ ...(type ? { type } : {}), ...(q ? { q } : {}), ...(scope === 'mine' ? { mine: '1' } : {}), sort, page: String(page) });
        const d = await api('?' + qs);
        return { items: (d.items || []).map(i => clean({ ...i, source: 'server' }, false)).filter(Boolean), total: +d.total || 0, mode: 'server' };
      } catch (e) { if (e.message !== 'no-toolbox' && e.message !== 'no-server' && !/fetch|Abort|Timeout|network/i.test(e.message)) throw e; }
    }
    const all = (await localList()).map(i => clean({ ...i, source: 'local', mine: true }, false)).filter(Boolean);
    const ql = q.trim().toLowerCase(), items = all.filter(i => (!type || i.type === type) && (!ql || (i.name + ' ' + i.tags.join(' ')).toLowerCase().includes(ql)));
    return { items, total: items.length, mode: 'local', fallback: scope !== 'local' };
  }
  async function get(item) {                                // full item (with data), cleaned
    let raw = null;
    if (item.source === 'server') raw = await api('/' + encodeURIComponent(item.id)); else raw = await localGet(item.id);
    const c = clean({ ...raw, source: item.source }, true); if (!c) throw new Error('item rusak / tidak valid');
    return c;
  }
  async function upload(item, { local = false } = {}) {      // -> { where: 'server' | 'local', id }
    const type = item.type, data = cleanData(type, item.data); if (!data) throw new Error('data item tidak valid');
    const body = { type, name: String(item.name || '').trim().slice(0, LIM.name) || 'Untitled', desc: String(item.desc || '').slice(0, LIM.desc), tags: (item.tags || []).slice(0, 5), data, thumb: item.thumb || undefined };
    body.size = JSON.stringify(data).length;
    if (body.size > 14 * 1024 * 1024) throw new Error('item terlalu besar');
    if (!local && hasServer()) {
      try { const d = await api('', { method: 'POST', body: JSON.stringify(body) }); return { where: 'server', id: d.id }; }
      catch (e) { if (e.message !== 'no-toolbox' && !/fetch|Abort|Timeout|network/i.test(e.message)) throw e; }
    }
    return { where: 'local', id: await localPut({ ...body, author: item.author || '', createdAt: Date.now() }) };
  }
  async function remove(item) {
    if (item.source === 'server') { await api('/' + encodeURIComponent(item.id), { method: 'DELETE' }); return true; }
    const b = bridge(); if (b) return b.remove(item.id); return lsSet(lsGet().filter(i => i.id !== item.id));
  }
  const used = item => { if (item.source === 'server') api('/' + encodeURIComponent(item.id) + '/use', { method: 'POST', body: '{}' }).catch(() => {}); };   // popularity counter, best effort

  /* ---------- helpers to build items ---------- */
  function modelFromParts(parts) {                          // positions become relative: x/z to the middle, y to the lowest face
    const P = parts.map(normPart).filter(Boolean); if (!P.length) return null;
    const cx = (Math.min(...P.map(p => p.x - p.w / 2)) + Math.max(...P.map(p => p.x + p.w / 2))) / 2, cz = (Math.min(...P.map(p => p.z - p.d / 2)) + Math.max(...P.map(p => p.z + p.d / 2))) / 2, y0 = Math.min(...P.map(p => p.y - p.h / 2));
    const r3 = v => Math.round(v * 1000) / 1000;
    return { parts: P.map(p => ({ ...p, x: r3(p.x - cx), y: r3(p.y - y0), z: r3(p.z - cz) })) };
  }
  const fileToB64 = async file => { const u = new Uint8Array(await file.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const b64ToBytes = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

  return { TYPES, LIM, setup, list, get, upload, remove, used, hasServer, normPart, cleanData, modelFromParts, fileToB64, b64ToBytes, get serverState() { return serverOK; } };
})();
