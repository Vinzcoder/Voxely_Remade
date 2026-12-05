window.VOXELY = window.VOXELY || {}; VOXELY.server = VOXELY.server || location.origin;
const S = VOXELY.server.replace(/\/$/, '');
const mobileGame = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
const sb = window.supabase && VOXELY.supabaseUrl ? supabase.createClient(VOXELY.supabaseUrl, VOXELY.supabaseKey, { auth: { flowType: 'pkce' } }) : null;
const $ = s => document.querySelector(s);
let games = [], session = JSON.parse(localStorage.getItem('voxely') || 'null'), idx = 0, timer = null, hist = [0, 0, 0, 0, 0, 0];
addEventListener('unhandledrejection', e => { if (e.reason && e.reason.message === 'login') e.preventDefault(); });
addEventListener('keydown', e => { if (e.key === 'Escape') $('#login').classList.remove('on'); });
const needLogin = () => { if (session) return false; toast('Please sign in first'); $('#login').classList.add('on'); return true; };

const art = (g, seed = 0) => {
  let b = ''; for (let i = 0; i < 8; i++) b += `<i style="left:${i*13-2}%;width:12%;height:${18+((i*37+seed*23+g.title.length*9)%50)}%"></i>`;
  return `<div class="art" style="--a:${g.art[0]};--b:${g.art[1]}">${g.thumb ? `<img src="${S}/api/thumb/${g.id}?v=${g.thumb}" alt="">` : b}</div>`;
};
const E = s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const tags = g => g.tags.map(t => `<span class="tag">${E(t)}</span>`).join('');
const total = () => games.reduce((n, g) => n + g.online, 0);
let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => (t.style.display = 'none'), 2200); }
function soon() { toast('Coming soon'); }
function verifiedBadge(u) { return Number(u?.followers || 0) >= 1000 ? '<svg class="verified" viewBox="0 0 24 24" aria-label="Verified"><title>Verified creator · 1,000+ followers</title><path fill="#1463ff" d="M12 1l3 2.2 3.7-.2 1.2 3.5 3.1 2-1.1 3.5 1.1 3.5-3.1 2-1.2 3.5-3.7-.2L12 23l-3-2.2-3.7.2-1.2-3.5-3.1-2 1.1-3.5L1 8.5l3.1-2 1.2-3.5L9 3.2z"/><path d="M8 12.3l2.7 2.7L16 9.7" fill="none" stroke="#fff" stroke-width="2.2"/></svg>' : ''; }
function adminBadge(u) { return (u?.admin || String(u?.name || '').toLowerCase() === 'zerks') ? '<svg class="abadge" viewBox="0 0 24 24" aria-label="Admin"><title>Voxely Admin</title><path fill="#f5b301" d="M12 1.7l8.3 3.3v6.1c0 5.2-3.5 9.5-8.3 11.2C7.2 20.6 3.7 16.3 3.7 11.1V5L12 1.7z"/><path d="M8.3 11.7l2.5 2.5 4.9-5" fill="none" stroke="#101828" stroke-width="2.4"/></svg>' : ''; }
function avatar(u, n) {
  const st = `width:${n}px;height:${n}px;flex:none`;
  return u.av ? `<img class="av" style="${st}" src="${S}/api/avatar/${u.uid}?v=${u.av}" alt="">` : `<span class="av" style="${st};background:${u.color}"></span>`;
}
function pickImage(w, h, cb, maxB) { // choose a file, crop to w x h, return a small JPEG data URL
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp';
  inp.onchange = () => {
    const f = inp.files[0]; if (!f) return;
    const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const k = Math.max(w / img.width, h / img.height), dw = img.width * k, dh = img.height * k;
      c.getContext('2d').drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      URL.revokeObjectURL(url); let q = 0.85, d = c.toDataURL('image/jpeg', q); while (d.length * 0.75 > (maxB || 55000) && q > 0.3) { q -= 0.1; d = c.toDataURL('image/jpeg', q); } cb(d);
    };
    img.onerror = () => alert('That file is not a valid image');
    img.src = url;
  };
  inp.click();
}

async function guestLogin() {
  const r = await fetch(S + '/api/guest', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name: $('#nick').value }) });
  const d = await r.json().catch(() => ({}));
  // BAN SYSTEM: a banned account gets the full-screen ban message instead of the site
  if (r.status === 403 && d.banned) return showBanScreen(d);
  if (!r.ok) return ($('#loginErr').textContent = d.error || 'Login failed'); $('#loginErr').textContent = ''; session = d; localStorage.setItem('voxely', JSON.stringify(session));
  $('#login').classList.remove('on'); renderMe(); if (sb) sb.auth.signOut().catch(() => {}); loadGames().catch(() => {}).then(route); syncOutfit(); pollNotifs();
}
// ---------- Ban System (frontend) ----------
function showBanScreen(d) {
  $('#banReasonTxt').textContent = d.reason || 'Rule violation';
  $('#banTimeTxt').textContent = d.time || 'Permanent';
  $('#login').classList.remove('on');
  $('#banScreen').classList.add('on');
}
let banTargetUid = null, banTargetName = '';
function adminBanUser(uid) {
  const u = (ADM?.users || []).find(x => x.uid === uid); if (!u) return;
  banTargetUid = uid; banTargetName = u.name;
  $('#banTarget').textContent = u.name;
  $('#banReasonInput').value = ''; $('#banDurationSel').value = '1d'; $('#banErr').textContent = '';
  $('#banModal').classList.add('on');
}
async function confirmBan() {
  const reason = $('#banReasonInput').value.trim();
  if (!reason) return ($('#banErr').textContent = 'Reason is required');
  const r = await rq('POST', `/api/admin/user/${banTargetUid}/ban`, { reason, duration: $('#banDurationSel').value });
  if (!r.ok) return ($('#banErr').textContent = r.data.error || 'Failed to ban user');
  $('#banModal').classList.remove('on');
  toast('"' + banTargetName + '" has been banned');
  adminPage();
}
async function adminUnbanUser(uid) {
  const u = (ADM?.users || []).find(x => x.uid === uid); if (!u) return;
  if (!confirm('Unban "' + u.name + '"? They will be able to log in again.')) return;
  const r = await rq('POST', `/api/admin/user/${uid}/unban`, {});
  if (!r.ok) return toast(r.data.error || 'Failed to unban user');
  toast('"' + u.name + '" has been unbanned');
  adminPage();
}
function logout(manual) { localStorage.removeItem('voxely'); session = null; renderMe(); if (manual && sb) sb.auth.signOut(); $('#login').classList.add('on'); loadGames().catch(() => {}).then(route); }
function renderMe() {
  dmEnsure();
  if (!session) { $('#me').innerHTML = '<button class="btn sm" onclick="document.getElementById(\'login\').classList.add(\'on\')">Sign in</button>'; return; }
  $('#me').innerHTML = `<button onclick="event.stopPropagation();$('#menu').classList.toggle('on')">${avatar(session.user, 28)}${E(session.user.name)}${verifiedBadge(session.user)}${adminBadge(session.user)}<span class="bdg">${nCount || ''}</span> ▾</button>
    <div class="menu" id="menu"><div class="mh"><b>${E(session.user.name)}${adminBadge(session.user)}</b><small>${session.user.google ? 'Google account' : 'Guest account'}</small></div>
    ${session.user.admin || String(session.user.name || '').toLowerCase() === 'zerks' ? '<a href="#/admin" style="color:#f5b301;font-weight:700">⚙ Admin Panel</a>' : ''}<a href="#/profile">Profile &amp; Settings</a><a href="#/notifications">Notifications<span class="bdg">${nCount || ''}</span></a><a href="#/friends">Friends</a><a href="#/groups">My Groups</a><a href="#/dev">Developer Portal</a><a class="out" onclick="logout(true)">Logout</a></div>`;
}
document.addEventListener('click', () => $('#menu')?.classList.remove('on'));

async function loadGames() { games = await (await fetch(S + '/api/games', { headers: session ? { Authorization: 'Bearer ' + session.token } : {} })).json(); hist.push(total()); hist = hist.slice(-20); }
const spark = () => {
  const mx = Math.max(1, ...hist), pts = hist.map((v, i) => `${(i / (hist.length - 1)) * 150},${44 - (v / mx) * 40}`).join(' ');
  return `<svg viewBox="0 0 150 46"><polyline points="${pts}" fill="none" stroke="#22c55e" stroke-width="2"/></svg>`;
};

function drawCar() {
  const g = games[idx];
  $('#car').innerHTML = `<button class="arr" style="left:0" aria-label="Previous game" onclick="go(-1)">‹</button><button class="arr" style="right:0" aria-label="Next game" onclick="go(1)">›</button>
    <div class="l" onclick="location.hash='#/game/${g.id}'">${art(g)}</div>
    <div class="r"><span class="ftag">FEATURED</span><h2>${E(g.title)}${lbl(g)}</h2><div class="meta">${E(g.tagline)}</div>
    <div class="ctags">${tags(g)}</div><small style="color:var(--dim)">${g.online} players online${voteTag(g.id) && ' · ' + voteTag(g.id)}</small>
    <div class="shots">${(g.thumb ? [0] : [1, 2, 3]).map(n => art(g, n)).map(a => `<div>${a}</div>`).join('')}</div>
    <a class="btn see" href="#/game/${g.id}">View game</a></div>`;
  $('#dots').innerHTML = games.map((_, i) => `<b class="${i === idx ? 'on' : ''}" onclick="idx=${i};drawCar()"></b>`).join('');
}
function go(d) { idx = (idx + d + games.length) % games.length; drawCar(); }

function home() {
  const top = [...games].sort((a, b) => b.online - a.online)[0];
  $('#view').innerHTML = `<div id="frbar"></div><span class="label">FEATURED &amp; RECOMMENDED</span>
    <div class="cols"><div><div class="car" id="car"></div><div class="dots" id="dots"></div></div>
    <div class="side">
      <div class="card trend"><h4>TRENDING NOW</h4><a href="#/game/${top.id}">${art(top)}<div class="in"><b>${E(top.title)}${lbl(top)}</b><small>${top.online ? '<i class="on-dot"></i>' : ''}${top.online} online${voteTag(top.id) && ' · ' + voteTag(top.id)}</small></div></a></div>
      <div class="card act"><h4>COMMUNITY ACTIVITY</h4><div class="in">${spark()}<div class="n">${total()}<small>GAMERS ONLINE</small></div></div>
      <div class="foot"><span class="live"></span>${games.filter(g => g.online).length} games live right now</div></div>
    </div></div>
    <div id="fpl"></div><h3 class="sec">ALL GAMES</h3>
    <div class="grid">${games.map(g => `<a class="gc" href="#/game/${g.id}">${art(g)}<div class="in"><b>${E(g.title)}${lbl(g)}</b><small>${g.online ? '<i class="on-dot"></i>' : ''}${g.online} online · Free${voteTag(g.id) && ' · ' + voteTag(g.id)}</small></div></a>`).join('')}</div>`;
  idx = Math.min(idx, games.length - 1); drawCar(); if (session) loadFriendsHome();
  timer = setInterval(() => $('#car') && go(1), 6000);
}

function gamePage(id) {
  const g = games.find(x => x.id === id); if (!g) return (location.hash = '#/');
  const cl = g.changelog || [];
  $('#view').innerHTML = `<div class="crumb"><a href="#/">Games</a> &gt; ${E(g.title)}</div><div class="gtitle">${E(g.title)}${lbl(g)}</div><div id="gband"></div>
    <div class="gmain">${art(g)}<div class="fpop" id="fpop" style="display:none"></div><div class="card info"><div>${E(g.tagline)}</div><p style="color:var(--soft);margin-top:8px">${E(g.desc)}</p>
      <dl><dt>PLAYERS ONLINE</dt><dd>${g.online}</dd><dt>VISITS</dt><dd>${g.visits || 0}</dd><dt>TAGS</dt><dd>${tags(g)}</dd><dt>CREATED BY</dt><dd>${E(g.owner || 'Voxely')}</dd></dl></div></div>
    <div class="card buy"><h3>Play ${E(g.title)}</h3><div class="gvote" id="gvote"></div><div><span class="free">Free</span><button class="btn" onclick="play('${g.id}')">Play</button></div></div>
    <div class="card about"><b style="color:var(--strong)">About this game</b><br>${E(g.desc)}<br><br>Play right from your mobile browser, or use the Voxely Client on PC. <a onclick="download()">Download Voxely Client</a> is available for desktop.</div>
    ${cl.length ? `<div class="card pad" style="margin-top:18px"><h3 class="ft">CHANGELOG — updates from the developer</h3>${cl.map(e => `<div class="clrow"><b>${E(e.ver)}</b><div><span>${E(e.text)}</span><small>${dateStr(e.ts)}</small></div></div>`).join('')}</div>` : ''}
    <div id="gcustom"></div><div id="servers"></div><div id="reviews"></div>`;
  rvDraft = null; loadServers(id); loadReviews(id); loadFriendsPlayed(id); loadGameVote(id); loadGameCustom(id);
}

function download() {
  if (!VOXELY.download) return alert('Download link not set up yet (CLIENT_DOWNLOAD_URL in Vercel).');
  location.href = VOXELY.download;
}
function show(title, text, dl) {
  $('#lTitle').textContent = title; $('#lText').textContent = text;
  $('#lDl').style.display = dl ? 'block' : 'none'; $('#lWeb').style.display = dl ? 'block' : 'none'; $('#launch').classList.add('on');
}
async function play(id, room) {
  if (needLogin()) return;
  const ok = await fetch(S + '/api/me', { headers: { Authorization: 'Bearer ' + session.token } }).then(r => r.ok).catch(() => null);
  if (ok === false) return logout();
  if (ok === null) return toast('Cannot reach the Voxely server');
  const q = `game=${encodeURIComponent(id)}&room=${encodeURIComponent(room || '')}&token=${encodeURIComponent(session.token)}&server=${encodeURIComponent(S)}`;
  window.playInBrowser = () => (location.href = '/game/?' + q);
  if (mobileGame) { show('Launching Voxely…', 'The game runs right in your mobile browser.', false); return playInBrowser(); }
  show('Launching Voxely Client…', 'If your browser asks, choose "Open Voxely Client".', false);
  let left = false; const mark = () => (left = true);
  addEventListener('blur', mark, { once: true }); document.addEventListener('visibilitychange', mark, { once: true });
  location.href = 'voxely://play?' + q;
  setTimeout(() => {
    if (left || !document.hasFocus()) $('#launch').classList.remove('on');
    else show('Client not installed yet', 'Download and install the Voxely Client, then click Play again — or play right now in your browser.', true);
  }, 2500);
}

const THEMES = {
  'classic-2008': { n: "Classic 2008", d: "Default", l: 1, v: ["#e9edf4", "#ffffff", "#eef2f9", "#ffffff", "#f5f8fc", "#e6eefb", "#d4dce9", "#dde4f0", "#b4c1d6", "#3b6ab8", "#27508f", "#5886d0", "#1f4e9c", "#222222", "#6b7a90", "#3d4b61", "#111111", "#ffffff", "#fffbe0", "#fff3b0"] },
  'blue-dark': { n: "Dark Blue", d: "Default", l: 0, v: ["#04060b", "#0a0f1a", "#071127", "#050913", "#0d1524", "#101c33", "#0b1428", "#1b2a4a", "#15233f", "#1463ff", "#0a3fb8", "#3a82ff", "#6fa8ff", "#e6edf7", "#7d8aa3", "#b6c2d9", "#ffffff", "#ffffff", "#0f2a5c", "#0a1c3d"] },
  'red-dark': { n: "Dark Red", d: "", l: 0, v: ["#0b0507", "#150b0e", "#1a0d11", "#0f0709", "#190d10", "#251318", "#1f1014", "#3b1b22", "#2e161b", "#e23b4b", "#a8212f", "#ff5a68", "#ff8a95", "#f3e7e8", "#a58a8d", "#d6bfc2", "#ffffff", "#ffffff", "#4a1219", "#2b0a0e"] },
  'ayu-dark': { n: "Ayu Dark", d: "", l: 0, v: ["#0b0e14", "#11151c", "#0d1017", "#0a0d12", "#0e1218", "#171c26", "#161b24", "#232a36", "#232a36", "#ff8f40", "#cc6f26", "#ffa769", "#ffb454", "#bfbdb6", "#6c7380", "#a0a6b2", "#f0eee8", "#0b0e14", "#2a1d10", "#1a1209"] },
  'blue-light': { n: "Light Blue", d: "", l: 1, v: ["#eef3fb", "#ffffff", "#e6edf8", "#ffffff", "#f5f8fd", "#e8f0fc", "#dbe5f4", "#dfe7f4", "#cfd9ea", "#1463ff", "#0a3fb8", "#3a82ff", "#1352d6", "#172033", "#5c6b85", "#3a4863", "#0b1530", "#ffffff", "#dbe8ff", "#c5d9fb"] },
  'red-light': { n: "Light Red", d: "", l: 1, v: ["#faf2f2", "#ffffff", "#f6e6e7", "#ffffff", "#fcf6f6", "#f9e8e9", "#f0dcdd", "#f2dfe0", "#e7cfd1", "#d62839", "#a31d2c", "#ec4757", "#b3202f", "#2a1416", "#8a6468", "#5a3a3d", "#1f0c0e", "#ffffff", "#fbdfe2", "#f4c9ce"] },
  'ayu-light': { n: "Ayu Light", d: "", l: 1, v: ["#fafafa", "#ffffff", "#f1f1f2", "#ffffff", "#f7f7f8", "#fdeedd", "#e9e9ea", "#ececed", "#dcdddf", "#fa8d3e", "#d9701f", "#ffa45e", "#c4600f", "#3d4148", "#8a9199", "#5c6166", "#1e2227", "#1f1306", "#ffe9d3", "#fcd9b6"] }
};
const TK = ["--bg", "--panel", "--panel3", "--input", "--row2", "--hover", "--track", "--alt", "--line", "--blue", "--blue2", "--blue-hover", "--link", "--text", "--dim", "--soft", "--strong", "--on", "--notice1", "--notice2"];
function applyTheme(id) {
  const t = THEMES[id] || THEMES['classic-2008'], v = {}, r = document.documentElement;
  TK.forEach((k, i) => { v[k] = t.v[i]; r.style.setProperty(k, t.v[i]); });
  r.style.colorScheme = t.l ? 'light' : 'dark';
  localStorage.setItem('voxelyTheme', JSON.stringify({ id, l: t.l, v }));
}
/* ---------- profile skin — the customizable look every visitor of your profile sees ---------- */
const SKINS = [['#1463ff','Ocean'],['#00b8d9','Cyan'],['#22c55e','Slime'],['#e63946','Lava'],['#f5b301','Gold'],['#8b5cf6','Cosmic'],['#ec4899','Bubble'],['#111827','Shadow']];
const PATS = [['grid','Blueprint grid'],['dots','Halftone dots'],['stripes','Speed stripes'],['plain','Clean']];
let mySkin = { accent:'#1463ff', pattern:'grid', banner:null };
function skLoad(u) { // server copy wins; browser copy is the fallback
  let s = (u && u.skin) || null;
  if (!s) { try { s = JSON.parse(localStorage.getItem('voxelySkin')) || null; } catch (e) {} }
  mySkin = { accent:'#1463ff', pattern:'grid', banner:null, ...(s || {}) };
}
function skPaint() { // live-preview the profile banner on the Profile & Settings page
  const b = $('#pvBand'); if (!b) return;
  b.style.setProperty('--pac', mySkin.accent || '#1463ff');
  b.className = 'pband pat-' + (mySkin.pattern || 'plain');
  const im = b.querySelector('.pbimg');
  if (mySkin.banner) { if (im) im.src = mySkin.banner; else b.insertAdjacentHTML('afterbegin', `<img class="pbimg" src="${mySkin.banner}" alt="">`); }
  else if (im) im.remove();
  document.querySelectorAll('.skacc button[data-acc]').forEach(x => x.classList.toggle('on', x.dataset.acc.toLowerCase() === String(mySkin.accent).toLowerCase()));
  document.querySelectorAll('.patpick button[data-pat]').forEach(x => x.classList.toggle('on', x.dataset.pat === String(mySkin.pattern)));
}
function skSet(k, v) { mySkin[k] = v; skPaint(); }
function skBanner() { pickImage(900, 220, d => { mySkin.banner = d; skPaint(); toast('Banner ready — press Save profile look'); }, 90000); }
function skBannerRm() { mySkin.banner = null; skPaint(); }
async function saveSkin() {
  const skin = { accent: mySkin.accent, pattern: mySkin.pattern, banner: mySkin.banner || null };
  const r = await rq('POST', '/api/profile', { skin });
  localStorage.setItem('voxelySkin', JSON.stringify(skin));
  if (!r.ok) return toast(r.data.error || 'Could not save on the server — retry later');
  if (r.data && r.data.skin) mySkin = { ...mySkin, ...r.data.skin };
  session.user.skin = { accent: mySkin.accent, pattern: mySkin.pattern, banner: mySkin.banner || null };
  localStorage.setItem('voxely', JSON.stringify(session));
  toast('Profile look saved — everyone sees it now');
}
const themeGrid = cur => `<div class="thmgrid">${Object.entries(THEMES).map(([id, t]) => `<button class="thm ${id === cur ? 'on' : ''}" onclick="applyTheme('${id}');profilePage()"><span class="sw3">${[0, 1, 9, 13].map(i => `<i style="background:${t.v[i]}"></i>`).join('')}</span><b>${t.n}</b><small>${t.d || (t.l ? 'Light' : 'Dark')}</small></button>`).join('')}</div>`;

/* ---------- 3D avatar preview — the exact same R6 character model the game client uses ---------- */
const OUT0C = { skin: { head: '#e6eaf2', torso: '#e6eaf2', armL: '#e6eaf2', armR: '#e6eaf2', legL: '#e6eaf2', legR: '#e6eaf2' }, face: 'smile', hat: 'none', hatColor: '#e63946' };
const V3D = (() => {
  let loadP = null;
  const items = new Map(); // canvas -> { engine, scene, char, offA, offB, drag }
  const S = 0.34; // one "stud" — same scale as in-game
  function loadBabylon() {
    if (window.BABYLON) return Promise.resolve();
    if (!loadP) loadP = new Promise((res, rej) => {
      const add = (src, next) => { const s = document.createElement('script'); s.src = src; s.onload = next; s.onerror = next; document.head.appendChild(s); };
      add('/game/vendor/babylon.js', () => window.BABYLON ? res() // local vendor copy (same file the game client uses)
        : add('https://cdn.babylonjs.com/v9.33.0/babylon.js', () => window.BABYLON ? res() : (loadP = null, rej(new Error('babylon failed to load')))));
    });
    return loadP;
  }
  const c3 = h => BABYLON.Color3.FromHexString(h);
  function headMat(scene, color, face) { // cylinder head with the face painted at u 0.75 — same as in-game
    const W = 1024, H = 292, dt = new BABYLON.DynamicTexture('face', { width: W, height: H }, scene, true);
    const g = dt.getContext(); g.fillStyle = color; g.fillRect(0, 0, W, H); drawFace(g, face, W * 0.75, H / 2, H); dt.update();
    const m = new BABYLON.StandardMaterial('head', scene); m.diffuseTexture = dt; m.specularColor = BABYLON.Color3.Black();
    return m;
  }
  function addHat(scene, body, o, mat) { // ported 1:1 from the game client
    if (!o.hat || o.hat === 'none') return;
    const m = mat(o.hatColor || '#e63946'), T = 5.3; // head top, in studs
    const add = mesh => { mesh.parent = body; mesh.material = m; return mesh; };
    const cyl = (d, h, x, y, z, dTop) => { const c = add(BABYLON.MeshBuilder.CreateCylinder('hat', { diameter: d * S, diameterTop: dTop === undefined ? undefined : dTop * S, height: h * S, tessellation: 24 }, scene)); c.position.set(x * S, y * S, z * S); return c; };
    const bx = (w, h, d, x, y, z) => { const c = add(BABYLON.MeshBuilder.CreateBox('hat', { width: w * S, height: h * S, depth: d * S }, scene)); c.position.set(x * S, y * S, z * S); return c; };
    if (o.hat === 'cap') { cyl(1.6, 0.5, 0, T + 0.1, 0); bx(1.2, 0.1, 0.8, 0, T - 0.1, 0.95); }
    else if (o.hat === 'tophat') { cyl(2.1, 0.12, 0, T + 0.04, 0); cyl(1.35, 1.5, 0, T + 0.8, 0); }
    else if (o.hat === 'crown') { cyl(1.5, 0.45, 0, T + 0.18, 0); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; cyl(0.34, 0.45, Math.cos(a) * 0.6, T + 0.63, Math.sin(a) * 0.6, 0); } }
    else if (o.hat === 'headphones') { bx(1.85, 0.14, 0.3, 0, T + 0.1, 0); [-1, 1].forEach(s => { bx(0.14, 1.2, 0.3, s * 0.88, 4.75, 0); cyl(0.62, 0.32, s * 0.98, 4.65, 0).rotation.z = Math.PI / 2; }); }
    else if (o.hat === 'horns') { [-1, 1].forEach(s => { cyl(0.4, 0.9, s * 0.45, T + 0.35, 0, 0).rotation.z = -s * 0.45; }); }
  }
  function buildChar(scene, outfit) { // ported from the game client's makeChar() (name tag removed)
    const o = outfit || OUT0C, sk = o.skin || OUT0C.skin;
    const matCache = {};
    const mat = hex => matCache[hex] || (matCache[hex] = (() => { const m = new BABYLON.StandardMaterial('m', scene); m.diffuseColor = c3(hex); m.specularColor = BABYLON.Color3.Black(); return m; })());
    const root = new BABYLON.TransformNode('p', scene), body = new BABYLON.TransformNode('b', scene); body.parent = root;
    const box = (w, h, d, x, y, hex) => { const m = BABYLON.MeshBuilder.CreateBox('part', { width: w * S, height: h * S, depth: d * S }, scene); m.parent = body; m.position.set(x * S, y * S, 0); m.material = mat(hex); return m; };
    const legL = box(1, 2, 1, -0.5, 1, sk.legL), legR = box(1, 2, 1, 0.5, 1, sk.legR);
    const torso = box(2, 2, 1, 0, 3, sk.torso);
    if (o.tshirt) { const shirt = new BABYLON.StandardMaterial('shirt', scene); shirt.diffuseTexture = new BABYLON.Texture(o.tshirt, scene); shirt.useAlphaFromDiffuseTexture = true; shirt.specularColor = BABYLON.Color3.Black(); torso.material = shirt; }
    const armL = box(1, 2, 1, -1.5, 3, sk.armL), armR = box(1, 2, 1, 1.5, 3, sk.armR);
    [legL, legR, armL, armR].forEach(m => m.setPivotPoint(new BABYLON.Vector3(0, S, 0))); // rotate from hip / shoulder
    const head = BABYLON.MeshBuilder.CreateCylinder('head', { diameter: 1.45 * S, height: 1.3 * S, tessellation: 40,
      faceUV: [new BABYLON.Vector4(0, 0, 0.04, 0.04), new BABYLON.Vector4(0, 0, 1, 1), new BABYLON.Vector4(0, 0, 0.04, 0.04)] }, scene);
    head.parent = body; head.position.y = 4.65 * S; head.material = headMat(scene, sk.head, o.face || 'smile');
    addHat(scene, body, o, mat);
    return { root, body, legL, legR, torso, armL, armR, head, ph: Math.random() * 6 };
  }
  function groundBlob(scene) { // soft contact shadow so the character feels planted
    const dt = new BABYLON.DynamicTexture('sh', { width: 256, height: 256 }, scene, false); dt.hasAlpha = true;
    const g = dt.getContext(), gr = g.createRadialGradient(128, 128, 8, 128, 128, 120);
    gr.addColorStop(0, 'rgba(0,0,0,0.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256); dt.update();
    const pl = BABYLON.MeshBuilder.CreateGround('gb', { width: 5.6 * S, height: 5.6 * S }, scene);
    pl.position.y = 0.002;
    const m = new BABYLON.StandardMaterial('shm', scene);
    m.diffuseTexture = dt; m.useAlphaFromDiffuseTexture = true; m.disableLighting = true; m.emissiveColor = BABYLON.Color3.Black();
    pl.material = m;
    return pl;
  }
  function buildScene(canvas, outfit) { // engine + scene + camera + lights, same look as the client
    const engine = new BABYLON.Engine(canvas, true, { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true, powerPreference: 'low-power' }, true);
    const scene = new BABYLON.Scene(engine);
    scene.clearColor = new BABYLON.Color4(0, 0, 0, 0); // transparent — the page background shows through
    const hemi = new BABYLON.HemisphericLight('h', new BABYLON.Vector3(0.3, 1, 0.2), scene); hemi.intensity = 0.75; hemi.groundColor = new BABYLON.Color3(0.32, 0.32, 0.36);
    const sun = new BABYLON.DirectionalLight('d', new BABYLON.Vector3(-0.4, -1, -0.3), scene); sun.intensity = 0.45;
    const cam = new BABYLON.ArcRotateCamera('cam', Math.PI / 2, 1.32, 3, new BABYLON.Vector3(0, 2.55 * S, 0), scene);
    cam.minZ = 0.05; cam.fov = 0.85;
    groundBlob(scene);
    const char = buildChar(scene, outfit);
    return { engine, scene, cam, char };
  }
  function attachOrbit(canvas, it) { // light drag-to-orbit without hijacking scroll
    let px = 0, py = 0, on = false;
    canvas.style.cursor = 'grab';
    canvas.onpointerdown = e => { on = true; px = e.clientX; py = e.clientY; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; };
    canvas.onpointermove = e => { if (!on) return; it.offA -= (e.clientX - px) * 0.012; it.offB = Math.max(0.9, Math.min(1.5, it.offB + (e.clientY - py) * 0.006)); px = e.clientX; py = e.clientY; };
    const up = () => { on = false; canvas.style.cursor = 'grab'; };
    canvas.onpointerup = up; canvas.onpointercancel = up;
  }
  function start(canvas, outfit) { // full (re)build on a canvas
    stop(canvas);
    const it = { offA: 0, offB: 1.32 };
    try { Object.assign(it, buildScene(canvas, outfit)); }
    catch (e) { drawAvatar(canvas, outfit); return; } // no WebGL? keep the 2D fallback
    it.scene.registerBeforeRender(() => { // one animation observer per scene, reads it.char each frame
      const ch = it.char; if (!ch) return;
      const t = performance.now() / 1000;
      it.cam.alpha = Math.PI / 2 + it.offA + Math.sin(t * 0.55) * 0.42; // gentle turntable sway, face stays visible
      it.cam.beta = it.offB + Math.sin(t * 0.4) * 0.02;
      const s = Math.sin(ch.ph += it.scene.getEngine().getDeltaTime() / 1000 * 1.6);
      ch.armL.rotation.z = -0.1 - s * 0.03; ch.armR.rotation.z = 0.1 + s * 0.03; // idle pose, like in-game
      ch.armL.rotation.x = s * 0.05; ch.armR.rotation.x = -s * 0.05;
      ch.body.position.y = Math.abs(Math.sin(t * 1.1)) * 0.012; // subtle breathing
    });
    it.engine.runRenderLoop(() => { if (canvas.isConnected) it.scene.render(); else stop(canvas); });
    attachOrbit(canvas, it);
    items.set(canvas, it);
  }
  function rebuild(it, outfit) { // swap the outfit on a live preview without tearing down the scene
    it.char.root.dispose(false, true); // dispose meshes + materials + textures recursively
    it.char = buildChar(it.scene, outfit);
  }
  function stop(canvas) { // free the WebGL context of one canvas
    const it = items.get(canvas); if (!it) return;
    items.delete(canvas);
    try { it.engine.stopRenderLoop(); it.scene.dispose(); it.engine.dispose(); } catch (e) {}
  }
  function disposeAll() { [...items.keys()].forEach(stop); }
  async function render(canvas, outfit) {
    if (!canvas || !canvas.isConnected) return;
    try { await loadBabylon(); } catch (e) { drawAvatar(canvas, outfit); return; }
    if (!canvas.isConnected) return; // page changed while babylon was loading
    start(canvas, outfit);
  }
  async function refresh(canvas, outfit) { // fast path used by the avatar editor color pickers
    if (!canvas || !canvas.isConnected) return;
    if (!window.BABYLON) return render(canvas, outfit);
    const it = items.get(canvas);
    if (it) { try { rebuild(it, outfit); return; } catch (e) {} start(canvas, outfit); return; }
    return render(canvas, outfit);
  }
  return { render, refresh, stop, disposeAll };
})();

/* ---------- Avatar editor ---------- */
const AVP = ['head', 'torso', 'armL', 'armR', 'legL', 'legR'];
const AV_PARTS = [['all', 'All'], ['head', 'Head'], ['torso', 'Torso'], ['armL', 'Left arm'], ['armR', 'Right arm'], ['legL', 'Left leg'], ['legR', 'Right leg']];
const AV_FACES = [['smile', 'Smile'], ['cool', 'Cool'], ['wink', 'Wink'], ['surprised', 'Surprised'], ['sad', 'Sad'], ['angry', 'Angry']];
const AV_HATS = [['none', 'No hat'], ['cap', 'Cap'], ['tophat', 'Top hat'], ['crown', 'Crown'], ['headphones', 'Headphones'], ['horns', 'Horns']];
const AV_PAL = ['#f5cd2f', '#f2c14e', '#e6eaf2', '#ffffff', '#9ca3af', '#374151', '#111111', '#0d69ac', '#1463ff', '#06b6d4', '#a4bd47', '#22c55e', '#2e7d32', '#d62839', '#ef4444', '#f97316', '#ec4899', '#8b5cf6', '#8b5a2b', '#c68642', '#e0ac69', '#f1c27d', '#ffdbac', '#614335'];
const avBase = c => ({ skin: Object.fromEntries(AVP.map(k => [k, c])), face: 'smile', hat: 'none', hatColor: '#e63946' });
const AV_PRESETS = {
  Default: () => avBase('#e6eaf2'),
  Noob: () => ({ skin: { head: '#f5cd2f', torso: '#0d69ac', armL: '#f5cd2f', armR: '#f5cd2f', legL: '#a4bd47', legR: '#a4bd47' }, face: 'smile', hat: 'none', hatColor: '#e63946' }),
  Ninja: () => ({ ...avBase('#1f2530'), face: 'cool' }),
  Zombie: () => ({ skin: { head: '#7fb069', torso: '#5b7ea8', armL: '#7fb069', armR: '#7fb069', legL: '#4a5568', legR: '#4a5568' }, face: 'sad', hat: 'none', hatColor: '#e63946' }),
  Gold: () => ({ ...avBase('#f2c14e'), hat: 'crown', hatColor: '#ffd700' })
};
let outfit = (() => { try { const o = JSON.parse(localStorage.getItem('voxelyOutfit')); if (o && o.skin) return o; } catch (e) {} return avBase('#e6eaf2'); })();
let avTab = 'color', avPart = 'all', avTimer = null;

function drawFace(g, face, cx, cy, h) { // same drawing as the in-game head texture
  g.fillStyle = g.strokeStyle = '#111'; g.lineCap = 'round';
  const eye = (x, y, rx, ry) => { g.beginPath(); g.ellipse(cx + x * h, cy + y * h, rx * h, ry * h, 0, 0, Math.PI * 2); g.fill(); };
  const arc = (x, y, r, a, b, w) => { g.lineWidth = w * h; g.beginPath(); g.arc(cx + x * h, cy + y * h, r * h, a * Math.PI, b * Math.PI); g.stroke(); };
  const line = (x1, y1, x2, y2, w) => { g.lineWidth = w * h; g.beginPath(); g.moveTo(cx + x1 * h, cy + y1 * h); g.lineTo(cx + x2 * h, cy + y2 * h); g.stroke(); };
  if (face === 'cool') { g.fillRect(cx - 0.27 * h, cy - 0.15 * h, 0.54 * h, 0.11 * h); line(-0.27, -0.12, -0.34, -0.15, 0.03); line(0.27, -0.12, 0.34, -0.15, 0.03); arc(0, -0.055, 0.19, 0.17, 0.83, 0.031); }
  else if (face === 'wink') { eye(-0.137, -0.083, 0.031, 0.058); line(0.09, -0.08, 0.185, -0.08, 0.03); arc(0, -0.055, 0.19, 0.17, 0.83, 0.031); }
  else if (face === 'surprised') { eye(-0.137, -0.083, 0.04, 0.07); eye(0.137, -0.083, 0.04, 0.07); g.beginPath(); g.ellipse(cx, cy + 0.14 * h, 0.05 * h, 0.07 * h, 0, 0, Math.PI * 2); g.fill(); }
  else if (face === 'sad') { eye(-0.137, -0.083, 0.031, 0.058); eye(0.137, -0.083, 0.031, 0.058); arc(0, 0.24, 0.17, 1.17, 1.83, 0.031); }
  else if (face === 'angry') { eye(-0.137, -0.06, 0.028, 0.045); eye(0.137, -0.06, 0.028, 0.045); line(-0.21, -0.17, -0.07, -0.11, 0.035); line(0.07, -0.11, 0.21, -0.17, 0.035); arc(0, 0.2, 0.12, 1.2, 1.8, 0.03); }
  else { eye(-0.137, -0.083, 0.031, 0.058); eye(0.137, -0.083, 0.031, 0.058); arc(0, -0.055, 0.19, 0.17, 0.83, 0.031); }
}
function drawHat(g, hat, color, cx, ht) { // ht = y of the top of the head
  if (!hat || hat === 'none') return;
  g.fillStyle = color; g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 2;
  const R = (x, y, w, h) => { g.fillRect(x, y, w, h); g.strokeRect(x, y, w, h); };
  const P = pts => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke(); };
  if (hat === 'cap') { g.beginPath(); g.ellipse(cx, ht + 6, 35, 26, 0, Math.PI, 2 * Math.PI); g.fill(); g.stroke(); R(cx - 40, ht + 6, 80, 9); }
  else if (hat === 'tophat') { R(cx - 27, ht - 62, 54, 66); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(cx - 27, ht - 12, 54, 9); g.fillStyle = color; R(cx - 44, ht + 2, 88, 9); }
  else if (hat === 'crown') { R(cx - 33, ht - 20, 66, 22); for (let i = 0; i < 5; i++) { const x = cx - 33 + i * 16.5 + 8; P([[x - 9, ht - 20], [x, ht - 44], [x + 9, ht - 20]]); } }
  else if (hat === 'headphones') { g.lineWidth = 8; g.strokeStyle = color; g.beginPath(); g.arc(cx, ht + 28, 38, Math.PI, 2 * Math.PI); g.stroke(); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 2; R(cx - 48, ht + 20, 14, 30); R(cx + 34, ht + 20, 14, 30); }
  else if (hat === 'horns') { P([[cx - 34, ht + 8], [cx - 18, ht + 8], [cx - 40, ht - 32]]); P([[cx + 18, ht + 8], [cx + 34, ht + 8], [cx + 40, ht - 32]]); }
}
function drawAvatar(cv, o) { // front view, drawn on a 320x400 grid
  if (!cv) return; const g = cv.getContext('2d'), k = cv.width / 320;
  g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, 320, 400);
  const st = 44, cx = 160, gy = 372, s = o.skin;
  const rect = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 2; g.strokeRect(x, y, w, h); };
  rect(cx - st, gy - 2 * st, st, 2 * st, s.legL); rect(cx, gy - 2 * st, st, 2 * st, s.legR);
  rect(cx - st, gy - 4 * st, 2 * st, 2 * st, s.torso);
  rect(cx - 2 * st, gy - 4 * st, st, 2 * st, s.armL); rect(cx + st, gy - 4 * st, st, 2 * st, s.armR);
  if (o.tshirt) { const shirt = new Image(); shirt.onload = () => { g.save(); g.globalAlpha = .92; g.drawImage(shirt, cx - st + 3, gy - 4 * st + 3, 2 * st - 6, 2 * st - 6); g.restore(); }; shirt.src = o.tshirt; }
  const hw = 1.45 * st, hh = 1.3 * st, hy = gy - 4 * st - hh;
  g.fillStyle = s.head; g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 2; g.beginPath();
  if (g.roundRect) g.roundRect(cx - hw / 2, hy, hw, hh, 14); else g.rect(cx - hw / 2, hy, hw, hh);
  g.fill(); g.stroke();
  drawFace(g, o.face, cx, hy + hh / 2, hh); drawHat(g, o.hat, o.hatColor, cx, hy);
}
function pickTshirt() { const i=document.createElement('input'); i.type='file'; i.accept='image/png,image/jpeg,image/webp'; i.onchange=()=>{const f=i.files[0]; if(!f||f.size>120*1024)return alert('File must be 120 KB or smaller'); const r=new FileReader(); r.onload=()=>{outfit.tshirt=r.result; saveOutfit(); avatarPage();}; r.readAsDataURL(f);}; i.click(); }
function removeTshirt() { outfit.tshirt=null; saveOutfit(); avatarPage(); }
function saveOutfit() {
  localStorage.setItem('voxelyOutfit', JSON.stringify(outfit)); V3D.refresh($('#avc'), outfit);
  clearTimeout(avTimer);
  avTimer = setTimeout(() => { if (session) rq('POST', '/api/outfit', outfit).then(r => r.ok && toast('Avatar saved')).catch(() => {}); }, 700);
}
async function syncOutfit() { // local copy wins; otherwise pull the one saved on the server
  if (!session) return;
  const d = await gj('/api/outfit');
  if (d && d.outfit) { outfit = d.outfit; localStorage.setItem('voxelyOutfit', JSON.stringify(outfit)); return; }
  try {
    const saved = JSON.parse(localStorage.getItem('voxelyOutfit'));
    if (saved) await rq('POST', '/api/outfit', saved);
  } catch (e) {}
}
const swatches = (cur, fn) => `<div class="avpal">${AV_PAL.map(c => `<button class="swb ${c.toLowerCase() === String(cur).toLowerCase() ? 'on' : ''}" style="background:${c}" onclick="${fn}('${c}')"></button>`).join('')}<input type="color" value="${cur}" oninput="${fn}(this.value,true)"></div>`;
function avatarPage() {
  $('#view').innerHTML = `<span class="label">AVATAR</span><div class="avgrid">
    <div class="card pad avprev"><canvas id="avc" width="320" height="400"></canvas>
      <div class="acts" style="justify-content:center"><button class="btn sm alt" onclick="avRandom()">Randomize</button><button class="btn sm alt" onclick="avPreset('Default')">Reset</button></div>
      <label>Presets</label><div class="tpl" style="margin:6px 0 0">${Object.keys(AV_PRESETS).map(n => `<button class="vb" onclick="avPreset('${n}')">${n}</button>`).join('')}</div></div>
    <div class="card pad"><div class="avtabs">${[['color', 'Body color'], ['face', 'Face'], ['hat', 'Hat']].map(([k, n]) => `<button class="vb ${avTab === k ? 'on' : ''}" onclick="avTab='${k}';avatarPage()">${n}</button>`).join('')}</div>
      <div id="avbody"></div><div class="shirt-upload"><button class="btn sm alt" onclick="pickTshirt()">Upload T-shirt</button><button class="x" onclick="removeTshirt()">Remove T-shirt</button><small style="color:var(--dim)">PNG/JPG/WEBP, 120 KB max</small></div><div class="hint" style="margin-top:16px">Your avatar saves automatically and is used whenever you play. Other players see it when you join a server.</div></div></div>`;
  V3D.render($('#avc'), outfit); drawAvBody();
}
function drawAvBody() {
  const b = $('#avbody'); if (!b) return;
  if (avTab === 'color') {
    const cur = avPart === 'all' ? outfit.skin.head : outfit.skin[avPart];
    b.innerHTML = `<label>Body part</label><div class="tpl" style="margin:6px 0 14px">${AV_PARTS.map(([k, n]) => `<button class="vb ${avPart === k ? 'on' : ''}" onclick="avPart='${k}';drawAvBody()">${n}</button>`).join('')}</div><label>Color</label>${swatches(cur, 'avColor')}`;
  } else if (avTab === 'face') {
    b.innerHTML = `<div class="avtiles">${AV_FACES.map(([k, n]) => `<button class="tile ${outfit.face === k ? 'on' : ''}" onclick="avFace('${k}')"><canvas width="90" height="90" data-face="${k}"></canvas><small>${n}</small></button>`).join('')}</div>`;
    b.querySelectorAll('canvas').forEach(c => { const g = c.getContext('2d'); g.fillStyle = outfit.skin.head; g.fillRect(0, 0, 90, 90); drawFace(g, c.dataset.face, 45, 45, 75); });
  } else {
    b.innerHTML = `<div class="avtiles">${AV_HATS.map(([k, n]) => `<button class="tile ${outfit.hat === k ? 'on' : ''}" onclick="avHat('${k}')"><canvas width="90" height="90" data-hat="${k}"></canvas><small>${n}</small></button>`).join('')}</div>${outfit.hat !== 'none' ? `<label style="margin-top:14px">Hat color</label>${swatches(outfit.hatColor, 'avHatColor')}` : ''}`;
    b.querySelectorAll('canvas').forEach(c => {
      const g = c.getContext('2d'); g.fillStyle = outfit.skin.head; g.fillRect(45 - 18, 62, 36, 28);
      g.save(); g.scale(0.55, 0.55); drawHat(g, c.dataset.hat, outfit.hatColor, 45 / 0.55, 62 / 0.55); g.restore();
    });
  }
}
function avColor(c, keep) { if (avPart === 'all') AVP.forEach(k => (outfit.skin[k] = c)); else outfit.skin[avPart] = c; saveOutfit(); if (!keep) drawAvBody(); }
function avFace(k) { outfit.face = k; saveOutfit(); drawAvBody(); }
function avHat(k) { outfit.hat = k; saveOutfit(); drawAvBody(); }
function avHatColor(c, keep) { outfit.hatColor = c; saveOutfit(); if (!keep) drawAvBody(); }
function avPreset(n) { outfit = { ...AV_PRESETS[n](), tshirt: outfit.tshirt || null }; saveOutfit(); drawAvBody(); }

/* ---------- Free Marketplace ---------- */
const MARKET_ITEMS = [
  { id:'hat-cap-blue', name:'Skyline Cap', type:'hat', value:'cap', color:'#1463ff', desc:'A classic blue cap for everyday avatar looks.' },
  { id:'hat-crown-gold', name:'Starter Crown', type:'hat', value:'crown', color:'#ffd700', desc:'A free golden crown to stand out from the crowd.' },
  { id:'hat-headphones', name:'Pulse Headphones', type:'hat', value:'headphones', color:'#8b5cf6', desc:'Neon headphones for long play sessions.' },
  { id:'face-cool', name:'Cool Face', type:'face', value:'cool', color:'#06b6d4', desc:'A chill expression behind sunglasses.' },
  { id:'face-wink', name:'Wink Face', type:'face', value:'wink', color:'#ec4899', desc:'A playful winking expression.' },
  { id:'skin-ocean', name:'Ocean Suit', type:'skin', value:'#0d69ac', color:'#0d69ac', desc:'Ocean-blue body color for your character.' },
  { id:'skin-lime', name:'Lime Suit', type:'skin', value:'#a4bd47', color:'#a4bd47', desc:'A bright lime color for your avatar.' },
  { id:'bundle-noob', name:'Classic Noob Bundle', type:'preset', value:'Noob', color:'#f5cd2f', desc:'Starter bundle in yellow, blue, and green.' },
  { id:'bundle-ninja', name:'Midnight Ninja Bundle', type:'preset', value:'Ninja', color:'#1f2530', desc:'A dark bundle with a cool face.' }
];
let marketFilter = 'all';
function ownedMarket() { try { return new Set(JSON.parse(localStorage.getItem('voxelyMarketOwned') || '[]')); } catch (e) { return new Set(); } }
function saveMarketOwned(set) { localStorage.setItem('voxelyMarketOwned', JSON.stringify([...set])); }
function marketPreview(item) { // preview = the full 3D avatar wearing the item, same model as in-game
  setTimeout(() => {
    const c = document.getElementById('market-canvas-' + item.id); if (!c) return;
    let o2 = JSON.parse(JSON.stringify(outfit));
    if (item.type === 'hat') { o2.hat = item.value; o2.hatColor = item.color; }
    else if (item.type === 'face') o2.face = item.value;
    else if (item.type === 'skin') AVP.forEach(k => (o2.skin[k] = item.value));
    else if (item.type === 'preset') o2 = { ...AV_PRESETS[item.value](), tshirt: null };
    drawAvatar(c, o2);
  }, 0);
}
function buyMarket(id) {
  const item=MARKET_ITEMS.find(x=>x.id===id); if(!item) return;
  const owned=ownedMarket(); owned.add(id); saveMarketOwned(owned); equipMarket(item); toast(item.name + ' added to your collection'); marketplacePage();
}
function equipMarket(item) {
  if(item.type==='hat') { outfit.hat=item.value; outfit.hatColor=item.color; }
  if(item.type==='face') outfit.face=item.value;
  if(item.type==='skin') AVP.forEach(k => outfit.skin[k]=item.value);
  if(item.type==='preset') outfit={ ...AV_PRESETS[item.value](), tshirt: outfit.tshirt || null };
  saveOutfit();
}
function marketplacePage() {
  const owned=ownedMarket(), list=MARKET_ITEMS.filter(x=>marketFilter==='all'||x.type===marketFilter);
  $('#view').innerHTML=`<div class="market-head"><div><span class="label">VOXELY MARKETPLACE</span><h1 class="ftitle">Free items — pick your style.</h1><p>Every item here is free. Claim it once, then equip it on your avatar in games.</p></div><div class="market-filter">${[['all','All'],['hat','Hats'],['face','Faces'],['skin','Colors'],['preset','Bundles']].map(([k,n])=>`<button class="vb ${marketFilter===k?'on':''}" onclick="marketFilter='${k}';marketplacePage()">${n}</button>`).join('')}</div></div><div class="hint">Your collection: <b>${owned.size}</b> / ${MARKET_ITEMS.length} free items · your outfit is saved in this browser and synced when you sign in.</div><div class="market-grid">${list.map(item=>{const has=owned.has(item.id);return `<div class="market-card"><div class="market-art"><canvas id="market-canvas-${item.id}" width="320" height="400"></canvas></div><h3>${E(item.name)}</h3><p>${E(item.desc)}</p><div class="market-meta"><span>FREE</span><span class="${has?'owned':''}">${has?'✓ Owned':'Free'}</span></div><button class="btn ${has?'alt':''}" onclick="${has?`equipMarket(MARKET_ITEMS.find(x=>x.id==='${item.id}'));toast('Avatar updated')`:`buyMarket('${item.id}')`} ">${has?'Equip':'Claim'}</button></div>`}).join('')}</div>`;
  list.forEach(marketPreview);
}

function avRandom() {
  const r = a => a[Math.floor(Math.random() * a.length)];
  AVP.forEach(k => (outfit.skin[k] = r(AV_PAL))); outfit.face = r(AV_FACES)[0]; outfit.hat = r(AV_HATS)[0]; outfit.hatColor = r(AV_PAL);
  saveOutfit(); drawAvBody();
}

/* ---------- shared helpers ---------- */
let nCount = 0;
const AGO = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['min', 60]];
function ago(ts) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  for (const [u, n] of AGO) if (s >= n) { const v = Math.floor(s / n); return v + ' ' + u + (v > 1 ? 's' : '') + ' ago'; }
  return 'just now';
}
const dateStr = ts => new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
async function rq(method, path, body) {
  const r = await fetch(S + path, { method, headers: AH(), body: body === undefined ? undefined : JSON.stringify(body) });
  if (r.status === 401) { if (session) logout(); else $('#login').classList.add('on'); throw new Error('login'); }
  return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
}
const AH = () => session ? { Authorization: 'Bearer ' + session.token, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' };
const gj = async path => { try { const d = await rq('GET', path); return d.ok ? d.data : null; } catch (e) { return null; } };

/* ---------- release labels (beta / alpha / wip) ---------- */
const LBL = { beta: ['BETA', 'glabel beta'], alpha: ['ALPHA', 'glabel alpha'], wip: ['WIP', 'glabel wip'] };
const lbl = g => { const l = LBL[g?.status]; return l ? `<span class="${l[1]}">${l[0]}</span>` : ''; };

/* ---------- server list on the game page ---------- */
async function loadServers(id) {
  const el = $('#servers'); if (!el) return;
  const list = await gj('/api/games/' + id + '/servers');
  if (!el || !list) return;
  el.innerHTML = `<h3 class="sec">SERVERS <button class="btn sm alt" style="margin-left:12px" onclick="play('${id}','new')">＋ New server</button></h3><div class="ftable">${list.length ? '' : '<div class="empty">No active servers right now — press Play to start one.</div>'}${list.map(s => `<div class="srv"><div class="sinfo"><b>Server #${E(String(s.id).slice(0, 4))}</b><small>${s.players}/${s.max} players · created ${s.age < 60 ? 'just now' : Math.floor(s.age / 60) + ' minutes ago'}${s.names && s.names.length ? ' · ' + E(s.names.join(', ')) : ''}</small><div class="sbar"><i style="width:${Math.round(100 * s.players / s.max)}%"></i></div></div><button class="btn sm ${s.full ? 'alt' : ''}" ${s.full ? 'disabled' : `onclick="play('${id}','${s.id}')"`}>${s.full ? 'Full' : 'Join'}</button></div>`).join('')}</div>`;
}

/* ---------- reviews di game page ---------- */
let rvDraft = null, rvVote = true, rvSort = 'recent', rvGame = null;
function rvForm(m) {
  if (m && rvDraft === null) { rvDraft = m.text; rvVote = m.up; }
  return `<div class="rform"><b style="color:var(--strong)">Write a review</b>
    <div class="tg"><button class="vb ${rvVote ? 'on' : ''}" onclick="rvVote=true;loadReviews(rvGame)">👍 Recommend</button><button class="vb ${!rvVote ? 'on' : ''}" onclick="rvVote=false;loadReviews(rvGame)">👎 Not really</button></div>
    <textarea id="rvText" oninput="rvDraft=this.value" placeholder="Share your experience playing this game…">${E(rvDraft || '')}</textarea>
    <button class="btn sm" onclick="sendReview()">Post review</button> <small style="color:var(--dim)">One review per game — you can edit it anytime.</small></div>`;
}
function rvRow(r, gid) {
  return `<div class="rv"><div class="au">${avatar({ uid: r.uid, av: r.av, color: r.color }, 44)}<a href="#/user/${r.uid}" style="font-size:11px;color:var(--link);word-break:break-word">${E(r.name)}</a>${adminBadge(r)}</div>
    <div><div class="rvh"><b style="color:${r.up ? '#22c55e' : '#ff5c6c'}">${r.up ? '👍 Recommended' : '👎 Not recommended'}</b> <span>· ${ago(r.ts)}</span></div>
    <div class="rvr"><p>${E(r.text)}</p></div>
    <div class="rvf">${r.own
      ? `<button class="vb" onclick="delReview('${gid}')">Delete my review</button>`
      : `<button class="vb ${r.mine === 'yes' ? 'on' : ''}" onclick="voteReview('${gid}','${r.id}','yes')">👍 ${r.yes}</button><button class="vb ${r.mine === 'no' ? 'on' : ''}" onclick="voteReview('${gid}','${r.id}','no')">👎 ${r.no}</button><button class="flag" title="Report review" onclick="reportReview('${gid}','${r.id}')">⚑</button>`}</div></div></div>`;
}
async function loadReviews(id) {
  const el = $('#reviews'); if (!el) return;
  rvGame = id;
  const d = (sb && await reviewsSB(id).catch(() => null)) || await gj('/api/games/' + id + '/reviews?sort=' + (rvSort === 'helpful' ? 'helpful' : 'recent'));
  if (!el) return;
  if (!d) { el.innerHTML = ''; return; }
  const pct = d.total ? Math.round(100 * d.up / d.total) : 0;
  el.innerHTML = `<h3 class="sec">REVIEWS</h3>
    ${d.total ? `<div class="rec ${pct < 50 ? 'neg' : ''}"><svg class="ic" viewBox="0 0 24 24"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg><span><b>${pct}% positive</b><small>${d.total} reviews</small></span></div>` : ''}
    ${d.canReview ? rvForm(d.mine) : session ? '' : '<div class="hint">Sign in to write a review. <button class="btn sm" onclick="needLogin()">Sign in</button></div>'}
    <div class="sortbar">Sort: <button class="vb ${rvSort !== 'helpful' ? 'on' : ''}" onclick="rvSort='recent';loadReviews(rvGame)">Most recent</button><button class="vb ${rvSort === 'helpful' ? 'on' : ''}" onclick="rvSort='helpful';loadReviews(rvGame)">Most helpful</button></div>
    ${d.reviews.map(r => rvRow(r, id)).join('') || '<div class="empty">No reviews yet. Be the first!</div>'}`;
}
async function sendReview() {
  const text = ($('#rvText')?.value || '').trim();
  if (!text) return toast('Write something first');
  let r = { ok: true, status: 0, data: {} };
  try { r = await rq('POST', '/api/games/' + rvGame + '/reviews', { up: rvVote, text }); } catch (e) { if (e.message === 'login') return; }
  if (!r.ok && r.status !== 404) return toast(r.data.error || 'Failed to post review');
  if (sb) {
    const u = session.user;
    const { error } = await sb.from('game_reviews').upsert({ game_id: rvGame, uid: u.uid, name: u.name, av: u.av ? String(u.av) : null, color: u.color || null, up: rvVote, text: text.slice(0, 1000), ts: Date.now() }, { onConflict: 'game_id,uid' });
    if (error) return toast('Database sync failed: ' + error.message);
  }
  rvDraft = null; toast('Review saved'); loadReviews(rvGame);
}
async function delReview(gid) {
  if (!confirm('Delete your review?')) return; rvDraft = null;
  try { await rq('DELETE', '/api/games/' + gid + '/reviews'); } catch (e) { if (e.message === 'login') return; }
  if (sb) await sb.from('game_reviews').delete().match({ game_id: gid, uid: session.user.uid });
  toast('Review deleted'); loadReviews(gid);
}
async function voteReview(gid, rid, v) {
  if (needLogin()) return;
  if (sb) {
    const uid = session.user.uid, cur = ((await sb.from('review_votes').select('v').match({ review_id: rid, uid })).data || [])[0];
    const { error } = await (cur && cur.v === v ? sb.from('review_votes').delete().match({ review_id: rid, uid }) : sb.from('review_votes').upsert({ review_id: rid, game_id: gid, uid, v }, { onConflict: 'review_id,uid' }));
    if (error) return toast(error.message);
    return loadReviews(gid);
  }
  const r = await rq('POST', `/api/games/${gid}/reviews/${rid}/vote`, { v }); if (!r.ok) return toast(r.data.error || 'Vote failed'); loadReviews(gid);
}
async function reportReview(gid, rid) {
  if (needLogin()) return;
  if (sb) await sb.from('review_reports').upsert({ review_id: rid, uid: session.user.uid }, { onConflict: 'review_id,uid' });
  else await rq('POST', `/api/games/${gid}/reviews/${rid}/report`);
  toast('Review reported. Thank you!');
}

/* ---------- People ---------- */
let peopleQ = '', peopleCache = null;
async function peoplePage() {
  peopleCache = null;
  $('#view').innerHTML = `<span class="label">PEOPLE</span><h1 class="ftitle">Voxely Players</h1>
    <div class="fsearch"><input class="search" id="pq" placeholder="Search players…" value="${E(peopleQ)}" oninput="peopleQ=this.value;clearTimeout(window._pt);window._pt=setTimeout(renderPeople,200)"></div><div id="plistEl"></div>`;
  renderPeople();
}
async function renderPeople() {
  const el = $('#plistEl'); if (!el) return;
  const list = peopleCache && Date.now() - peopleCache.t < 5000 ? peopleCache.d : await gj('/api/people'); peopleCache = { t: Date.now(), d: list };
  if (!el) return;
  const q = (peopleQ || '').toLowerCase();
  const items = (list || []).filter(u => !q || u.name.toLowerCase().includes(q));
  el.innerHTML = items.map(u => `<a class="pc" href="#/user/${u.uid}" style="margin-bottom:8px">${avatar(u, 40)}<div style="flex:1;min-width:0"><b style="color:var(--strong)">${E(u.name)}</b>${verifiedBadge(u)}${adminBadge(u)}<small>${u.game ? 'Playing ' + E(u.game) : 'In lobby'}</small></div><small style="color:var(--link)">View profile →</small></a>`).join('') || '<div class="empty">No players found.</div>';
}

/* ---------- other player profiles ---------- */
async function userPage(uid) {
  $('#view').innerHTML = '<span class="label">PROFILE</span><div class="hint">Loading profile…</div>';
  const u = await gj('/api/users/' + encodeURIComponent(uid));
  if (!$('#view')) return;
  if (!u) { $('#view').innerHTML = '<span class="label">PROFILE</span><div class="empty">Player not found.</div>'; return; }
  const fb = {
    none: `<button class="btn sm" onclick="friendAction('${u.uid}','request')">＋ Add Friend</button>`,
    sent: `<button class="btn sm alt" onclick="friendAction('${u.uid}','cancel')">Cancel request</button>`,
    received: `<button class="btn sm" onclick="friendAction('${u.uid}','accept')">Accept request</button>`,
    friends: `<button class="btn sm" onclick="dmOpen('${u.uid}')">💬 Chat</button><button class="btn sm alt" onclick="friendAction('${u.uid}','remove')">Remove friend</button>`
  }[u.friend] || '';
  const sk = u.skin || {}, acc = sk.accent || '#1463ff';
  $('#view').innerHTML = `<span class="label">PROFILE</span>
    <div class="pcard" style="--pac:${E(acc)}"><div class="pband pat-${E(sk.pattern || 'grid')}">${sk.banner ? `<img class="pbimg" src="${E(sk.banner)}" alt="">` : ''}<div class="pbveil"></div>
    <div class="pbin">${avatar(u, 92)}<div class="pbid">
      <h1 class="pbname">${E(u.name)}${verifiedBadge(u)}${adminBadge(u)}</h1>
      <div class="pbstats"><span><b>${u.followers}</b> followers</span><span><b>${u.following}</b> following</span><span><b>${u.friends}</b> friends</span>${u.game ? `<span class="pbplay"><i class="on-dot"></i>playing <b>${E(u.game)}</b></span>` : ''}</div>
      <div class="pbmeta">${u.lastSeen && Date.now() - u.lastSeen < 120000 ? '<i class="on-dot"></i>Online now' : u.lastSeen ? 'Last online ' + ago(u.lastSeen) : ''}${u.joined ? ' · Joined ' + dateStr(u.joined) : ''}</div>
      ${session && session.user.uid !== u.uid ? `<div class="acts">${fb}<button class="btn sm alt" onclick="followAction('${u.uid}')">${u.followed ? 'Unfollow' : 'Follow'}</button></div>` : ''}
    </div></div></div></div>
    ${u.badges?.length ? `<h3 class="sec">BADGES</h3><div class="badge-grid">${u.badges.map(b => `<div class="badge-item"><span class="badge-icon">${E(b.icon)}</span><span class="badge-name" title="${E(b.description || '')}">${E(b.name)}</span></div>`).join('')}</div>` : ''}
    <div class="pgrid"><div class="card pad"><canvas id="uav" width="320" height="400"></canvas></div>
    <div class="card pad"><h3 class="ft">About</h3><p style="color:var(--soft);margin:8px 0 16px;white-space:pre-wrap;word-break:break-word">${u.about ? E(u.about) : '<span style="color:var(--dim)">No description yet.</span>'}</p>
      <h3 class="ft">Level</h3><div class="stc" style="margin:8px 0 16px;display:inline-block"><b>${u.level}</b><small>LEVEL</small></div>
      <h3 class="ft">Friends (${u.friends})</h3>${u.friendList && u.friendList.length ? `<div class="frow" style="flex-wrap:wrap;margin-top:10px">${u.friendList.map(f => `<a class="au" href="#/user/${f.uid}">${avatar(f, 48)}<small style="color:var(--link);font-size:11px;word-break:break-word">${E(f.name)}</small></a>`).join('')}</div>` : '<div class="empty" style="padding:8px 0">No friends yet.</div>'}</div></div>
    <h3 class="sec">GAMES BY ${E(u.name).toUpperCase()}</h3>
    ${u.games.length ? `<div class="grid">${u.games.map(g => `<a class="gc" href="#/game/${g.id}">${art(g)}<div class="in"><b>${E(g.title)}${lbl(g)}</b><small>${g.online} online · Free${voteTag(g.id) && ' · ' + voteTag(g.id)}</small></div></a>`).join('')}</div>` : '<div class="empty">Hasn&#39;t created any games yet.</div>'}`;
  V3D.render($('#uav'), u.outfit);
}
async function friendAction(uid, act) {
  if (!session) return ($('#login').classList.add('on'));
  if (act === 'remove') { await rq('DELETE', '/api/friends/' + uid); toast('Friend removed'); }
  else {
    const r = await rq('POST', '/api/friends/' + uid + '/' + act);
    if (!r.ok) return toast(r.data.error || 'Something went wrong');
    toast(act === 'accept' ? 'You are now friends!' : act === 'cancel' ? 'Request canceled' : 'Request sent');
  }
  userPage(uid);
}
async function followAction(uid) {
  if (!session) return ($('#login').classList.add('on'));
  const u = await gj('/api/users/' + uid);
  if (!u) return;
  await rq(u.followed ? 'DELETE' : 'POST', '/api/users/' + uid + '/follow');
  userPage(uid);
}

/* ---------- own profile — now merged with Settings into one page ---------- */
async function profilePage() {
  if (!session) return (location.hash = '#/');
  const u = session.user;
  const mine = await gj('/api/me/badges');
  if (!$('#view')) return;
  skLoad(u);
  let cur = 'classic-2008'; try { cur = JSON.parse(localStorage.getItem('voxelyTheme')).id || cur; } catch (e) {}
  $('#view').innerHTML = `<span class="label">PROFILE &amp; SETTINGS</span>
    <div class="pcard" style="--pac:${E(mySkin.accent)}"><div class="pband pat-${E(mySkin.pattern || 'grid')}" id="pvBand">${mySkin.banner ? `<img class="pbimg" src="${mySkin.banner}" alt="">` : ''}<div class="pbveil"></div>
    <div class="pbin">${avatar(u, 92)}<div class="pbid">
      <h1 class="pbname">${E(u.name)}${verifiedBadge(u)}${adminBadge(u)}</h1>
      <div class="pbstats"><span><b>${u.followers || 0}</b> followers</span><span><b>${u.following || 0}</b> following</span><span><b>${u.friends || 0}</b> friends</span></div>
      <div class="pbmeta">${u.google ? 'Google account' : 'Guest account'}${u.joined ? ' · Joined ' + dateStr(u.joined) : ''} · <a href="#/user/${u.uid}" style="color:#fff;text-decoration:underline">view as visitor</a></div>
    </div></div></div></div>
    <div class="pset">
    <div class="card pad"><h3 class="ft">1 · Identity</h3>
      <label>Display name</label>
      <div style="display:flex;gap:8px"><input id="pfName" value="${E(u.name)}" maxlength="16" style="flex:1"><button class="btn sm" onclick="saveName()">Save</button></div>
      <label>About me</label><textarea id="pfAbout" maxlength="200" style="height:70px">${E(u.about || '')}</textarea>
      <div class="acts"><button class="btn sm" onclick="saveAbout()">Save about</button></div>
      <div class="shirt-upload" style="margin-top:14px"><button class="btn sm alt" onclick="saveAvatar()">Change profile photo</button><button class="x" onclick="rmAvatar()">Remove photo</button><small style="color:var(--dim)">Shown next to your name across the whole site</small></div>
    </div>
    <div class="card pad"><h3 class="ft">2 · Profile look <small style="color:var(--link);font-family:var(--fb);font-size:11px;letter-spacing:0">— visible to everyone</small></h3>
      <div class="hint">These colors and the banner are what <b>any visitor of your profile page sees</b> — not just you. The preview above updates live.</div>
      <label>Accent color</label>
      <div class="skacc">${SKINS.map(([c, n]) => `<button type="button" data-acc="${c}" title="${n}" aria-label="${n}" style="background:${c}" onclick="skSet('accent','${c}')"></button>`).join('')}<input type="color" value="${E(mySkin.accent)}" title="Custom color" oninput="skSet('accent',this.value)"></div>
      <label>Banner pattern</label>
      <div class="patpick">${PATS.map(([k, n]) => `<button type="button" class="vb ${mySkin.pattern === k ? 'on' : ''}" data-pat="${k}" onclick="skSet('pattern','${k}')">${n}</button>`).join('')}</div>
      <label>Banner image</label>
      <div class="shirt-upload"><button class="btn sm alt" onclick="skBanner()">Upload banner</button><button class="x" onclick="skBannerRm()">Remove</button><small style="color:var(--dim)">Optional — 900×220, covers the color banner</small></div>
      <div class="acts"><button class="btn sm" onclick="saveSkin()">Save profile look</button></div>
    </div>
    <div class="card pad span"><h3 class="ft">3 · Site theme</h3>
      <div class="hint">Changes the colors of the whole Voxely site <b>in this browser only</b> — your profile look above is the part other people see.</div>
      ${themeGrid(cur)}
    </div>
    <div class="card pad"><h3 class="ft">4 · Account</h3>
      <dl class="info" style="padding:0;line-height:1.5"><dt>ACCOUNT TYPE</dt><dd>${u.google ? 'Google account' : 'Guest account'}</dd><dt>USER ID</dt><dd style="word-break:break-all">${E(u.uid)}</dd></dl>
      <div class="acts"><button class="x" onclick="logout(true)">Sign out</button></div>
    </div>
    <div class="card pad"><h3 class="ft">5 · My badges</h3>
      ${mine?.badges?.length ? `<div class="badge-grid" style="margin-top:10px">${mine.badges.map(b => `<div class="badge-item"><span class="badge-icon">${E(b.icon)}</span><span class="badge-name" title="${E(b.description || '')}">${E(b.name)}</span></div>`).join('')}</div>` : '<div class="empty" style="padding:8px 0">No badges yet.</div>'}
    </div>
    </div>`;
  skPaint();
}
async function saveAbout() {
  const r = await rq('POST', '/api/profile', { about: $('#pfAbout').value });
  if (!r.ok) return toast(r.data.error || 'Failed to save');
  session.user = r.data; localStorage.setItem('voxely', JSON.stringify(session)); toast('About saved');
}
async function saveName() {
  const r = await rq('POST', '/api/profile', { name: $('#pfName').value });
  if (!r.ok) return toast(r.data.error || 'Failed to save name');
  session.user = r.data; localStorage.setItem('voxely', JSON.stringify(session)); renderMe(); toast('Name saved'); profilePage();
}
async function saveAvatar() {
  pickImage(256, 256, async d => {
    const r = await rq('POST', '/api/profile', { avatar: d });
    if (!r.ok) return toast(r.data.error || 'Failed to change photo');
    session.user = r.data; localStorage.setItem('voxely', JSON.stringify(session)); renderMe(); toast('Profile photo updated'); profilePage();
  });
}
async function rmAvatar() {
  const r = await rq('POST', '/api/profile', { avatar: null });
  if (r.ok) { session.user = r.data; localStorage.setItem('voxely', JSON.stringify(session)); renderMe(); profilePage(); }
}

/* ---------- Friends ---------- */
async function friendsPage() {
  if (!session) return (location.hash = '#/');
  $('#view').innerHTML = '<span class="label">FRIENDS</span><div class="hint">Loading…</div>';
  const [f, n] = await Promise.all([gj('/api/friends'), gj('/api/notifications')]);
  if (!$('#view')) return;
  const reqs = n?.requests || [];
  $('#view').innerHTML = `<span class="label">FRIENDS</span>
    <h3 class="sec">FRIEND REQUESTS</h3>
    ${reqs.length ? reqs.map(x => `<div class="pc" style="margin-bottom:8px">${avatar(x.user, 40)}<div style="flex:1;min-width:0"><b style="color:var(--strong)"><a href="#/user/${x.user.uid}">${E(x.user.name)}</a></b><small>${ago(x.ts)}</small></div><div class="pact"><button class="btn sm" onclick="reqAction('${x.user.uid}','accept')">Accept</button><button class="x" onclick="reqAction('${x.user.uid}','decline')">Decline</button></div></div>`).join('') : '<div class="empty">No incoming requests.</div>'}
    <h3 class="sec">FRIEND LIST (${f?.friends.length || 0})</h3>
    ${f?.friends.length ? f.friends.map(u => `<div class="pc" style="margin-bottom:8px"><a href="#/user/${u.uid}" style="display:flex;align-items:center;gap:12px;flex:1;min-width:0">${avatar(u, 40)}<div style="min-width:0"><b style="color:var(--strong)">${E(u.name)}</b><small>${u.game ? 'Playing ' + E(u.game) : 'Offline'}</small></div></a><button class="btn sm" onclick="dmOpen('${u.uid}')">💬 Chat</button><button class="x" onclick="unfriend('${u.uid}')">Remove</button></div>`).join('') : '<div class="empty">No friends yet. Tap another player&#39;s username inside a game, or open the People page to add friends!</div>'}`;
}
async function reqAction(uid, act, back) {
  if (!session) return ($('#login').classList.add('on'));
  await rq('POST', '/api/friends/' + uid + '/' + act);
  toast(act === 'accept' ? 'New friend added!' : 'Request declined');
  back === 'notif' ? notificationsPage() : friendsPage();
}
async function unfriend(uid) { await rq('DELETE', '/api/friends/' + uid); toast('Friend removed'); friendsPage(); }

/* ---------- Notifications ---------- */
async function notificationsPage() {
  if (!session) return (location.hash = '#/');
  const d = await gj('/api/notifications');
  if (!$('#view')) return;
  nCount = 0; renderMe(); rq('POST', '/api/notifications/read').catch(() => {});
  const row = (u, text, ts, extra = '') => u ? `<div class="nr">${avatar(u, 40)}<div class="nt"><a href="#/user/${u.uid}">${E(u.name)}</a> <span style="color:var(--soft)">${text}</span><small>${ago(ts)}</small>${extra}</div></div>` : '';
  $('#view').innerHTML = `<span class="label">NOTIFICATIONS</span>
    ${(d?.requests || []).map(x => row(x.user, 'wants to be your friend.', x.ts, `<div class="acts" style="margin-top:8px"><button class="btn sm" onclick="reqAction('${x.user.uid}','accept','notif')">Accept</button><button class="x" onclick="reqAction('${x.user.uid}','decline','notif')">Decline</button></div>`)).join('')}
    ${(d?.accepted || []).map(x => row(x.user, 'accepted your friend request.', x.ts)).join('')}
    ${!d || (!d.requests.length && !d.accepted.length) ? '<div class="empty">No notifications yet.</div>' : ''}`;
}

/* ---------- Forum ---------- */
const catIc = c => `<span class="cat-ic" style="background:${c.color}">${E((c.name || '?')[0])}</span>`;
const threadRow = t => `<div class="fr tt" style="cursor:pointer" onclick="location.hash='#/forum/thread/${t.id}'"><span class="au">${avatar(t.author, 44)}<small style="color:var(--dim);font-size:11px;word-break:break-all">${E(t.author.name)}${adminBadge(t.author)}</small></span><span style="text-align:left;min-width:0"><span class="tl">${E(t.title)}</span><small style="color:var(--dim)">${t.replies} replies · ${t.views} views · ${ago(t.ts)}</small></span></div>`;
function threadList(title, list, back) {
  $('#view').innerHTML = `<span class="label">FORUM</span><div class="fhead"><h1 class="ftitle">${E(title)}</h1>${back ? `<button class="btn sm alt" onclick="location.hash='#/forum'">← Back</button>` : ''}</div>
    ${list.length ? `<div class="ftable tt">${list.map(threadRow).join('')}</div>` : '<div class="empty">No threads.</div>'}`;
}
async function forumPage() {
  const d = await gj('/api/forum');
  if (!$('#view')) return;
  $('#view').innerHTML = `<span class="label">FORUM</span><h1 class="ftitle">Voxely Community</h1>
    <div class="fsearch"><input class="search" id="fq" placeholder="Search threads…" onkeydown="if(event.key==='Enter')forumSearch()"><button class="btn" onclick="forumSearch()">Search</button></div>
    <div class="ftable"><div class="fh"><span>Category</span><span>Threads</span><span>Posts</span></div>
    ${(d?.cats || []).map(c => `<a class="fr" href="#/forum/cat/${c.id}"><span class="fc" style="text-align:left">${catIc(c)}<span style="min-width:0"><b>${E(c.name)}</b><small>${E(c.desc)}</small></span></span><span>${c.threads}</span><span>${c.posts}</span></a>`).join('')}</div>
    <div class="fstat"><div>Threads: <b>${d?.stats?.threads || 0}</b> · Posts: <b>${d?.stats?.posts || 0}</b> · <a style="color:var(--link)" href="#/forum/mine">My threads</a></div></div>`;
}
function forumSearch() { const q = $('#fq')?.value?.trim(); if (q) location.hash = '#/forum/search/' + encodeURIComponent(q); }
async function forumSearchPage(q) {
  const list = await gj('/api/forum/search?q=' + encodeURIComponent(q));
  if (!$('#view')) return;
  threadList('Search results: "' + q + '"', list || [], true);
}
async function forumCatPage(id) {
  const d = await gj('/api/forum/cat/' + id);
  if (!d) return (location.hash = '#/forum');
  $('#view').innerHTML = `<span class="label">FORUM</span><div class="fhead"><h1 class="ftitle">${E(d.cat.name)}</h1><div class="acts" style="margin:0">${session ? `<button class="btn sm" onclick="location.hash='#/forum/new/${d.cat.id}'">＋ New Thread</button>` : ''}<button class="btn sm alt" onclick="location.hash='#/forum'">← Back</button></div></div>
    <p style="color:var(--soft);margin-bottom:12px">${E(d.cat.desc)}</p>
    ${d.threads.length ? `<div class="ftable tt">${d.threads.map(threadRow).join('')}</div>` : '<div class="empty">No threads in this category yet.</div>'}`;
}
async function forumNewPage(cat) {
  if (!session) return (location.hash = '#/');
  $('#view').innerHTML = `<span class="label">FORUM</span><div class="card pad" style="max-width:640px"><h3 class="ft">New thread</h3><div class="err" id="ferr"></div>
    <label>Title</label><input id="ftTitle" maxlength="100">
    <label>Body</label><textarea id="ftBody" style="height:120px"></textarea>
    <div class="acts"><button class="btn" onclick="postThread('${cat}')">Post</button><button class="btn alt" onclick="location.hash='#/forum/cat/${cat}'">Cancel</button></div></div>`;
}
async function postThread(cat) {
  const r = await rq('POST', '/api/forum/cat/' + cat, { title: $('#ftTitle').value, body: $('#ftBody').value });
  if (!r.ok) return ($('#ferr').textContent = r.data.error || 'Failed to create thread');
  location.hash = '#/forum/thread/' + r.data.id;
}
async function forumThreadPage(id, nv) {
  const t = await gj('/api/forum/thread/' + id + (nv ? '?nv=1' : ''));
  if (!$('#view')) return;
  if (!t) return (location.hash = '#/forum');
  const post = (p, own) => `<div class="post"><div class="pa">${avatar(p.author, 48)}<b style="color:var(--link);font-size:13px;word-break:break-word">${E(p.author.name)}</b>${adminBadge(p.author)}<small style="color:var(--dim)">${ago(p.ts)}</small>${own ? `<button class="x" style="margin-top:4px" onclick="delPost('${id}','${p.id}')">Delete</button>` : ''}</div><div class="pb"><div class="ptext">${E(p.body)}</div></div></div>`;
  $('#view').innerHTML = `<div class="crumb"><a href="#/forum">Forum</a> &gt; <a href="#/forum/cat/${t.category.id}">${E(t.category.name)}</a></div>
    <div class="fhead"><h1 class="ftitle" style="word-break:break-word">${E(t.title)}</h1>${t.own ? `<button class="x" onclick="delThread('${id}')">Delete thread</button>` : ''}</div>
    ${post({ author: t.author, body: t.body, ts: t.ts }, false)}
    <h3 class="sec">${t.replies} REPLIES</h3>
    ${t.posts.map(p => post(p, p.own)).join('') || '<div class="empty">No replies yet.</div>'}
    ${session ? `<div class="card pad" style="margin-top:14px"><label>Reply</label><textarea id="frBody" style="height:90px"></textarea><div class="acts"><button class="btn" onclick="replyThread('${id}')">Send</button></div></div>` : '<div class="hint" style="margin-top:14px">Sign in to reply to this thread.</div>'}`;
}
async function replyThread(id) { const r = await rq('POST', '/api/forum/thread/' + id + '/reply', { body: $('#frBody').value }); if (!r.ok) return toast(r.data.error || 'Failed to reply'); forumThreadPage(id, 1); }
async function delPost(tid, pid) { if (!confirm('Delete this reply?')) return; await rq('DELETE', `/api/forum/thread/${tid}/post/${pid}`); forumThreadPage(tid, 1); }
async function delThread(tid) { if (!confirm('Delete this thread?')) return; await rq('DELETE', '/api/forum/thread/' + tid); location.hash = '#/forum'; }
async function forumMinePage() { if (!session) return (location.hash = '#/'); const list = await gj('/api/forum/mine'); if (!$('#view')) return; threadList('My threads', list || [], true); }

/* ---------- Developer Portal ---------- */
const MAXP = 300;
let ED = null, EDsel = 0;
async function devPage() {
  if (!session) {
    $('#view').innerHTML = `<span class="label">DEVELOPER PORTAL</span><div class="notice"><b style="color:var(--strong);font-size:18px">Become a Developer on Voxely</b>
      <small>Create your own games with Voxely Studio, add Beta / Alpha / WIP labels, write changelogs, and track their stats.</small>
      <div class="acts" style="justify-content:center;margin-top:14px"><button class="btn" onclick="$('#login').classList.add('on')">Sign in first</button></div></div>`;
    return;
  }
  const mine = games.filter(g => g.mine).map(g => [g.id, g]);
  $('#view').innerHTML = `<span class="label">DEVELOPER PORTAL</span>
    ${devTabs('games')}<div class="fhead"><h1 class="ftitle">My Games</h1><div class="acts" style="margin:0"><button class="btn sm" onclick="openNewStudio()">＋ Create New Game</button><button class="btn sm alt" onclick="openStudio('new')">＋ New game in Studio</button><button class="btn sm alt" onclick="location.hash='#/dev/badges'">Manage Badges</button></div></div>
    <div class="hint">You can create up to 5 games. Build the world in Voxely Studio, set a release label (WIP / ALPHA / BETA), then log every update in the changelog so players know what's new.</div>
    ${mine.length ? mine.map(([id, g]) => `<div class="gc dv" style="margin-bottom:10px;cursor:default"><div class="mgh"><a class="mga" href="#/game/${id}">${art(g)}</a><div style="flex:1;min-width:260px"><b style="color:var(--strong);font-size:18px">${E(g.title)}${lbl(g)}</b>${g.group ? `<span class="edgroup" style="margin-left:8px">⚒ ${E(g.group.name || String(g.group))}</span>` : ''}<small style="display:block;color:var(--dim);margin-top:4px">${E(g.tagline)}</small><small style="display:block;color:var(--link);margin-top:6px" class="num">${g.online} online · ${g.visits || 0} visits · ${(g.changelog || []).length} update entries</small><div class="acts"><button class="btn sm" onclick="openStudio('${id}')">Edit in Voxely Studio</button><button class="btn sm" onclick="location.hash='#/dev/edit/${id}'">Quick Web Editor</button><button class="btn sm" onclick="location.hash='#/dev/page/${id}'">Customize page</button><button class="btn sm alt" onclick="location.hash='#/dev/changelog/${id}'">Changelog</button><button class="btn sm alt" onclick="location.hash='#/dev/stats/${id}'">Stats</button><button class="x" onclick="delGame('${id}')">Delete</button></div></div></div></div>`).join('') : '<div class="empty">No games yet. Click "Create New Game" to get started!</div>'}`;
}
async function delGame(id) { if (!confirm('Delete this game permanently?')) return; await rq('DELETE', '/api/games/' + id); await loadGames(); devPage(); toast('Game deleted'); }

async function editPage(id, gid) {
  if (!session) return (location.hash = '#/');
  if (id) {
    const src = await gj('/api/games/' + id + '/source');
    if (!src) return (location.hash = '#/dev');
    ED = { id, ...src, boxes: (src.boxes || []).map(b => ({ ...b })), scripts: (src.scripts || []).map(s => ({ ...s })), thumb: null, hasThumb: src.hasThumb, group: src.group || null, groupName: src.groupName || '' };
  } else {
    ED = { id: null, group: gid || null, groupName: '', title: '', tagline: '', desc: '', tags: [], sky: '#7ec8ff', art: ['#1463ff', '#0a0f1a'], status: '',
      boxes: [{ x: 0, y: -0.5, z: 0, w: 20, h: 1, d: 20, c: '#5cb85c', n: 'Ground', l: 0, r: 0, t: 0, cc: 1, k: 0, sp: 0 }], scripts: [], thumb: null, hasThumb: false };
  }
  if (ED.group && !ED.groupName) { const gd = await gj('/api/groups/' + ED.group); ED.groupName = gd?.group?.name || ''; }
  EDsel = 0;
  renderEditor();
}
function renderEditor() {
  const isNew = !ED.id;
  $('#view').innerHTML = `<span class="label">VOXELY STUDIO</span><div class="fhead"><h1 class="ftitle">${isNew ? 'Create new game' : 'Edit game'}</h1>${ED.group ? `<span class="edgroup">⚒ GROUP GAME${ED.groupName ? ' · ' + E(ED.groupName) : ''}</span>` : ''}<div class="acts" style="margin:0"><button class="btn sm" onclick="saveGameEd()">💾 Save</button><button class="btn sm alt" onclick="location.hash='#/dev'">Cancel</button></div></div>
  <div class="card pad"><h3 class="ft">1 · Game info</h3>
    <div class="row2">
      <div><label>Title</label><input id="edTitle" maxlength="30" value="${E(ED.title)}"></div>
      <div><label>Release label</label><select id="edStatus">
        <option value="" ${ED.status === '' ? 'selected' : ''}>— No label —</option>
        <option value="wip" ${ED.status === 'wip' ? 'selected' : ''}>WIP · Work in Progress</option>
        <option value="alpha" ${ED.status === 'alpha' ? 'selected' : ''}>ALPHA · early testing</option>
        <option value="beta" ${ED.status === 'beta' ? 'selected' : ''}>BETA · almost finished</option>
      </select></div>
      <div><label>Tagline</label><input id="edTag" maxlength="60" value="${E(ED.tagline)}"></div>
      <div><label>Tags (comma separated, max 3)</label><input id="edTags" value="${E((ED.tags || []).join(', '))}"></div>
      <div><label>Sky color</label><input type="color" id="edSky" value="${ED.sky}"></div>
      <div><label>Card colors (2)</label><div style="display:flex;gap:8px"><input type="color" id="edArt1" value="${ED.art[0]}" style="flex:1"><input type="color" id="edArt2" value="${ED.art[1]}" style="flex:1"></div></div>
    </div>
    <label>Description</label><textarea id="edDesc">${E(ED.desc)}</textarea>
    <div class="shirt-upload"><button class="btn sm alt" onclick="edThumb()">Upload thumbnail</button>${ED.hasThumb || ED.thumb ? '<small style="color:#22c55e">Thumbnail attached</small>' : '<small style="color:var(--dim)">Optional — used on the home page &amp; carousel</small>'}</div>
  </div>
  <div class="card pad" style="margin-top:14px"><h3 class="ft">2 · Build the world</h3>
    <div class="tools"><button class="btn sm" onclick="edAdd()">＋ Platform</button><button class="btn sm alt" onclick="edDup()">Duplicate</button><button class="btn sm alt" onclick="edDel()">Delete selected</button><small style="color:var(--dim)"><span class="num">${ED.boxes.length}</span> parts · drag on the canvas (top view) to move · S = spawn, ☠ = kill, ≡ = stairs</small></div>
    <canvas id="cv" height="420"></canvas>
    <div class="selp" id="selp2"></div>
    <div id="partsList" style="margin-top:10px"></div>
  </div>
  <div class="card pad" style="margin-top:14px"><h3 class="ft">3 · Preview &amp; scripts</h3>
    <canvas id="pv" height="300"></canvas>
    <div class="tools" style="margin-top:10px"><button class="btn sm" onclick="edAddScript()">＋ Script</button><small style="color:var(--dim)">Max 8 scripts · API: player, game, ui, net, parts, wait, console</small></div>
    <div id="scriptList"></div>
  </div>
  <div class="acts" style="margin:14px 0 40px"><button class="btn" onclick="saveGameEd()">💾 Save game</button></div>`;
  renderParts(); renderSelp(); renderScripts(); drawCv(); drawPv(); bindCv();
}
function edThumb() { pickImage(460, 215, d => { ED.thumb = d; toast('Thumbnail ready — don’t forget to click Save'); }); }
function renderParts() {
  const el = $('#partsList'); if (!el) return;
  el.innerHTML = ED.boxes.map((b, i) => `<div class="mrow" style="cursor:pointer;background:${i === EDsel ? 'var(--hover)' : 'transparent'}" onclick="EDsel=${i};renderParts();renderSelp();drawCv()"><input type="color" value="${b.c}" style="width:40px;height:30px;padding:2px;background:var(--input);border:1px solid var(--line)" oninput="event.stopPropagation();ED.boxes[${i}].c=this.value;drawCv();drawPv()"><span style="flex:1;min-width:0;font-size:12px;color:var(--soft)">${E(b.n || 'Part')} <small style="color:var(--dim)" class="num">· ${b.x}, ${b.y}, ${b.z} · ${b.w}x${b.h}x${b.d}</small>${b.sp ? ' <b style="color:var(--link)">SP</b>' : ''}${b.k ? ' <b style="color:#ff5c6c">☠</b>' : ''}${b.l ? ' <b style="color:#22c55e">≡</b>' : ''}</span><button class="x" onclick="event.stopPropagation();EDsel=${i};edDel()">✕</button></div>`).join('');
}
function renderSelp() {
  const el = $('#selp2'); if (!el) return;
  const b = ED.boxes[EDsel];
  if (!b) { el.innerHTML = '<div class="empty" style="padding:4px 0">Click a platform on the canvas to edit it.</div>'; return; }
  const N = (k, v, step, extra) => `<input id="ps_${k}" type="number" step="${step || 0.5}" value="${v}" ${extra || ''} oninput="edNum('${k}',this.value)">`;
  el.innerHTML = `<div class="row2">
    <div><label>Name</label><input value="${E(b.n || '')}" maxlength="30" oninput="ED.boxes[${EDsel}].n=this.value;renderParts()"></div>
    <div><label>Color</label><input type="color" value="${b.c}" oninput="ED.boxes[${EDsel}].c=this.value;drawCv();drawPv();renderParts()"></div>
    <div><label>Position X</label>${N('x', b.x)}</div><div><label>Position Z</label>${N('z', b.z)}</div>
    <div><label>Height (Y position)</label>${N('y', b.y)}</div><div><label>Thickness (H)</label>${N('h', b.h)}</div>
    <div><label>Length (W)</label>${N('w', b.w)}</div><div><label>Width (D)</label>${N('d', b.d)}</div>
    <div><label>Rotation (°)</label>${N('r', b.r || 0, 15)}</div><div><label>Transparency (0–0.95)</label>${N('t', b.t || 0, 0.05)}</div></div>
    <div class="chk"><input type="checkbox" ${b.l ? 'checked' : ''} onchange="edFlag('l',this.checked)"> Stairs (climbable)</div>
    <div class="chk"><input type="checkbox" ${b.k ? 'checked' : ''} onchange="edFlag('k',this.checked)"> Kill brick (respawns on touch)</div>
    <div class="chk"><input type="checkbox" ${b.sp ? 'checked' : ''} onchange="edFlag('sp',this.checked)"> Player spawn point</div>
    <div class="chk"><input type="checkbox" ${b.cc === 0 ? '' : 'checked'} onchange="edFlag('cc',this.checked)"> Collidable (collider)</div>`;
}
function edNum(k, v) {
  const b = ED.boxes[EDsel]; if (!b) return;
  let n = parseFloat(v);
  if (Number.isFinite(n)) { b[k] = k === 't' ? Math.min(0.95, Math.max(0, n)) : n; }
  drawCv(); drawPv();
}
function edFlag(k, v) {
  const b = ED.boxes[EDsel]; if (!b) return;
  b[k] = v ? 1 : 0;
  if (k === 'sp' && v) ED.boxes.forEach((x, i) => { if (i !== EDsel) x.sp = 0; });
  if (k === 'cc' && !v) b.cc = 0;
  renderParts(); drawCv(); drawPv();
}
function edAdd() {
  if (ED.boxes.length >= MAXP) return toast('Max ' + MAXP + ' platforms');
  ED.boxes.push({ x: 0, y: 1, z: 0, w: 4, h: 1, d: 4, c: '#e0a040', n: 'Part' + (ED.boxes.length + 1), l: 0, r: 0, t: 0, cc: 1, k: 0, sp: 0 });
  EDsel = ED.boxes.length - 1; renderParts(); renderSelp(); drawCv(); drawPv();
}
function edDel() {
  if (ED.boxes.length <= 1) return toast('At least 1 platform is required');
  ED.boxes.splice(EDsel, 1); EDsel = 0; renderParts(); renderSelp(); drawCv(); drawPv();
}
function edDup() {
  if (ED.boxes.length >= MAXP) return toast('Max ' + MAXP + ' platforms');
  const b = { ...ED.boxes[EDsel] }; b.x += (b.w || 4) + 1; b.n = (b.n || 'Part') + ' copy'; b.sp = 0;
  ED.boxes.push(b); EDsel = ED.boxes.length - 1; renderParts(); renderSelp(); drawCv(); drawPv();
}
function drawCv() {
  const cv = $('#cv'); if (!cv) return;
  const U = 10, W = cv.clientWidth || 600;
  cv.width = W; cv.height = 420;
  const g = cv.getContext('2d'), ox = W / 2, oz = 210;
  g.fillStyle = '#050913'; g.fillRect(0, 0, W, 420);
  g.strokeStyle = 'rgba(120,160,255,.09)'; g.lineWidth = 1;
  for (let x = ox % U; x < W; x += U) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 420); g.stroke(); }
  for (let y = oz % U; y < 420; y += U) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.strokeStyle = 'rgba(120,160,255,.25)'; g.beginPath(); g.moveTo(ox, 0); g.lineTo(ox, 420); g.moveTo(0, oz); g.lineTo(W, oz); g.stroke();
  ED.boxes.forEach((b, i) => {
    const x = ox + b.x * U - (b.w * U) / 2, y = oz + b.z * U - (b.d * U) / 2;
    g.globalAlpha = b.t > 0 ? 0.55 : 1;
    g.fillStyle = b.c; g.fillRect(x, y, b.w * U, b.d * U);
    g.globalAlpha = 1;
    g.strokeStyle = i === EDsel ? '#ffffff' : 'rgba(0,0,0,.55)'; g.lineWidth = i === EDsel ? 2 : 1; g.strokeRect(x, y, b.w * U, b.d * U);
    const marks = (b.sp ? 'S' : '') + (b.k ? '☠' : '') + (b.l ? '≡' : '');
    if (marks) { g.fillStyle = '#fff'; g.font = 'bold 11px Arial'; g.fillText(marks, x + 4, y + 13); }
  });
}
function bindCv() {
  const cv = $('#cv'); if (!cv) return;
  const U = 10;
  const hit = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left - r.width / 2) / U, z: (e.clientY - r.top - r.height / 2) / U }; };
  const inBox = (b, p) => Math.abs(p.x - b.x) <= b.w / 2 + 0.2 && Math.abs(p.z - b.z) <= b.d / 2 + 0.2;
  let drag = -1;
  cv.onpointerdown = e => {
    const p = hit(e); drag = -1;
    for (let i = ED.boxes.length - 1; i >= 0; i--) if (inBox(ED.boxes[i], p)) { drag = i; break; }
    if (drag >= 0) { EDsel = drag; renderParts(); renderSelp(); drawCv(); cv.setPointerCapture(e.pointerId); }
  };
  cv.onpointermove = e => {
    if (drag < 0 || !(e.buttons & 1)) return;
    const p = hit(e), b = ED.boxes[drag]; if (!b) return;
    b.x = Math.round(p.x * 2) / 2; b.z = Math.round(p.z * 2) / 2;
    drawCv(); drawPv();
    ['x', 'z'].forEach(k => { const inp = $('#ps_' + k); if (inp) inp.value = b[k]; });
  };
  cv.onpointerup = () => (drag = -1);
  cv.onpointerleave = () => (drag = -1);
}
const shadeHex = (hex, f) => {
  const n = parseInt(String(hex).slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f)), g = Math.min(255, Math.round(((n >> 8) & 255) * f)), b = Math.min(255, Math.round((n & 255) * f));
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
};
function drawPv() {
  const cv = $('#pv'); if (!cv) return;
  const W = cv.clientWidth || 600; cv.width = W; cv.height = 300;
  const g = cv.getContext('2d');
  g.fillStyle = ED.sky || '#7ec8ff'; g.fillRect(0, 0, W, 300);
  const S2 = 7, cx = W / 2, cy = 150;
  const P2 = (x, y, z) => [cx + (x - z) * S2 * 0.87, cy + (x + z) * S2 * 0.5 - y * S2];
  const poly = (pts, fill) => { g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1; g.stroke(); };
  [...ED.boxes].sort((a, b) => (a.x + a.z + a.y) - (b.x + b.z + b.y)).forEach(b => {
    const w = (b.w || 4) / 2, d = (b.d || 4) / 2, hh = (b.h || 1) / 2;
    const c = b.c || '#888888';
    poly([P2(b.x - w, b.y + hh, b.z - d), P2(b.x + w, b.y + hh, b.z - d), P2(b.x + w, b.y + hh, b.z + d), P2(b.x - w, b.y + hh, b.z + d)], shadeHex(c, 1.06));
    poly([P2(b.x + w, b.y + hh, b.z - d), P2(b.x + w, b.y + hh, b.z + d), P2(b.x + w, b.y - hh, b.z + d), P2(b.x + w, b.y - hh, b.z - d)], shadeHex(c, 0.72));
    poly([P2(b.x - w, b.y - hh, b.z + d), P2(b.x + w, b.y - hh, b.z + d), P2(b.x + w, b.y + hh, b.z + d), P2(b.x - w, b.y + hh, b.z + d)], shadeHex(c, 0.86));
  });
}
function renderScripts() {
  const el = $('#scriptList'); if (!el) return;
  el.innerHTML = ED.scripts.map((s, i) => `<div class="card pad" style="margin-top:8px;background:var(--input)"><div class="tools"><input value="${E(s.name)}" oninput="ED.scripts[${i}].name=this.value" style="flex:1;background:var(--panel);border:1px solid var(--line);color:var(--strong);padding:7px;font:inherit"><button class="x" onclick="ED.scripts.splice(${i},1);renderScripts()">✕</button></div><textarea style="width:100%;height:110px;background:var(--panel);border:1px solid var(--line);color:var(--strong);padding:8px;font:12px monospace" oninput="ED.scripts[${i}].code=this.value">${E(s.code)}</textarea></div>`).join('');
}
function edAddScript() {
  if (ED.scripts.length >= 8) return toast('Max 8 scripts');
  ED.scripts.push({ name: 'Script' + (ED.scripts.length + 1), code: '// Example: floating platform\n// const p = part("Part2");\n// game.onTick(() => { p.position.y = 2 + Math.sin(game.time()) * 2; });\n' });
  renderScripts();
}
async function saveGameEd() {
  const b = {
    title: $('#edTitle').value, tagline: $('#edTag').value, desc: $('#edDesc').value,
    tags: $('#edTags').value.split(',').map(s => s.trim()).filter(Boolean),
    sky: $('#edSky').value, art: [$('#edArt1').value, $('#edArt2').value],
    status: $('#edStatus').value,
    group: ED.group || null,
    boxes: ED.boxes,
    scripts: ED.scripts.filter(s => (s.code || '').trim())
  };
  if (ED.thumb) b.thumb = ED.thumb;
  const r = ED.id ? await rq('PUT', '/api/games/' + ED.id, b) : await rq('POST', '/api/games', b);
  if (!r.ok) return toast(r.data.error || 'Failed to save game');
  const wasNew = !ED.id; if (!ED.id) ED.id = r.data.id;
  if (ED.group && wasNew) { try { await VDB.linkGroupGame(ED.group, ED.id); } catch (e) {} }
  await loadGames();
  toast('Game saved');
  location.hash = '#/dev';
}

/* ---------- Changelog manager (dev portal) ---------- */
async function changelogPage(id) {
  if (!session) return (location.hash = '#/');
  const src = await gj('/api/games/' + id + '/source');
  if (!$('#view')) return;
  if (!src) return (location.hash = '#/dev');
  renderChangelog(id, src.title, src.changelog || []);
}
function renderChangelog(id, title, list) {
  $('#view').innerHTML = `<span class="label">DEVELOPER PORTAL</span><div class="fhead"><h1 class="ftitle">Changelog — ${E(title)}</h1><button class="btn sm alt" onclick="location.hash='#/dev'">← Back</button></div>
    <div class="hint">Every entry appears instantly on the game page. Players see it in the "Changelog" section right below the game description.</div>
    <div class="card pad" style="max-width:640px"><h3 class="ft">Add update</h3><div class="err" id="clerr"></div>
      <label>Version (e.g. v1.1)</label><input id="clVer" maxlength="10" placeholder="v1.0">
      <label>What’s new?</label><textarea id="clText" placeholder="Example: Added 3 new checkpoints and fixed a jumping bug."></textarea>
      <div class="acts"><button class="btn" onclick="addChangelog('${id}')">Add to changelog</button></div></div>
    <h3 class="sec">UPDATE HISTORY (${list.length})</h3>
    ${list.length ? list.map(e => `<div class="mrow"><b style="color:var(--link);min-width:56px" class="num">${E(e.ver)}</b><div style="flex:1;min-width:0"><span style="color:var(--soft)">${E(e.text)}</span><small style="display:block;color:var(--dim)">${dateStr(e.ts)}</small></div><button class="x" onclick="delChangelog('${id}','${e.id}')">Delete</button></div>`).join('') : '<div class="empty">No updates recorded yet. Add the first entry with the form above!</div>'}`;
}
async function addChangelog(id) {
  const r = await rq('POST', '/api/games/' + id + '/changelog', { ver: $('#clVer').value, text: $('#clText').value });
  if (!r.ok) return ($('#clerr').textContent = r.data.error || 'Failed to add changelog');
  toast('Changelog added'); await loadGames();
  renderChangelog(id, games.find(g => g.id === id)?.title || '', r.data.changelog || []);
}
async function delChangelog(id, cid) { await rq('DELETE', `/api/games/${id}/changelog/${cid}`); await loadGames(); changelogPage(id); }

/* ---------- Statistik game (dev portal) ---------- */
async function statsPage(id) {
  const s = await gj('/api/games/' + id + '/stats');
  if (!$('#view')) return;
  if (!s) return (location.hash = '#/dev');
  const g = games.find(x => x.id === id);
  const mmss = v => Math.floor(v / 60) + 'm ' + (v % 60) + 's';
  const mx = Math.max(1, ...(s.daily || []).map(d => d.n));
  $('#view').innerHTML = `<span class="label">DEVELOPER PORTAL</span><div class="fhead"><h1 class="ftitle">Stats — ${E(g?.title || 'Game')}</h1><button class="btn sm alt" onclick="location.hash='#/dev'">← Back</button></div>
    <div class="stgrid">
      <div class="stc"><b class="num">${s.visits}</b><small>VISITS</small></div>
      <div class="stc"><b class="num">${s.unique}</b><small>Unique players</small></div>
      <div class="stc"><b class="num">${s.online}</b><small>Online now</small></div>
      <div class="stc"><b class="num">${s.peak}</b><small>Peak online</small></div>
      <div class="stc"><b class="num">${mmss(s.avg)}</b><small>Avg. playtime</small></div>
      <div class="stc"><b class="num">${s.servers}</b><small>Active servers</small></div>
      <div class="stc"><b class="num">${s.reviews}</b><small>Reviews (${s.up} 👍)</small></div>
    </div>
    <h3 class="sec">VISITS — LAST 14 DAYS</h3>
    <div class="card pad"><div class="chart">${(s.daily || []).map(d => `<div class="cb"><i style="height:${Math.round(100 * d.n / mx)}%"></i>${d.n}</div>`).join('')}</div></div>`;
}

/* ---------- Badge manager (dev portal) ---------- */
async function badgesPage() {
  if (!session) return (location.hash = '#/');
  const d = await gj('/api/badges');
  if (!$('#view')) return;
  const list = d?.badges || [];
  $('#view').innerHTML = `<span class="label">DEVELOPER PORTAL</span><div class="fhead"><h1 class="ftitle">Badges</h1><button class="btn sm alt" onclick="location.hash='#/dev'">← Back</button></div>
    <div class="hint">Badges are a way to reward players. Creating badges is limited to verified Google accounts; players who earn them show them off on their profile.</div>
    <div class="badge-form" style="max-width:520px"><h3 class="ft">Create new badge</h3><div class="err" id="berr"></div>
      <label>Name</label><input id="bdName" maxlength="40" placeholder="Example: Obby Champion">
      <label>Icon (emoji)</label><input id="bdIcon" maxlength="4" placeholder="🏆">
      <label>Color</label><input type="color" id="bdColor" value="#ffd700">
      <label>Description</label><textarea id="bdDesc" maxlength="200"></textarea>
      <div class="acts"><button class="btn" onclick="createBadge()" ${session.user.google ? '' : 'disabled title="Sign in with Google to create badges"'}>Create badge</button></div></div>
    <h3 class="sec">ALL BADGES (${list.length})</h3>
    ${list.length ? `<div class="badge-grid">${list.map(b => `<div class="badge-item"><span class="badge-icon">${E(b.icon)}</span><span class="badge-name" title="${E(b.description || '')}">${E(b.name)}</span><div class="acts" style="justify-content:center;margin-top:6px">${b.createdBy === session.user.uid ? `<button class="x" onclick="delBadge('${b.id}')">Delete</button>` : ''}</div></div>`).join('')}</div>` : '<div class="empty">No badges yet.</div>'}
    <div class="card pad" style="max-width:520px;margin-top:14px"><h3 class="ft">Give a badge to a player</h3><div class="err" id="baerr"></div>
      <label>Badge</label><select id="bdSel">${list.map(b => `<option value="${b.id}">${E(b.name)}</option>`).join('')}</select>
      <label>Player name or UID</label><input id="bdUid" placeholder="Exact player name or UID">
      <div class="acts"><button class="btn" onclick="awardBadge()">Give badge</button></div></div>`;
}
async function createBadge() {
  const r = await rq('POST', '/api/badges', { name: $('#bdName').value, icon: $('#bdIcon').value || '⭐', color: $('#bdColor').value, description: $('#bdDesc').value });
  if (!r.ok) return ($('#berr').textContent = r.data.error || 'Failed to create badge');
  toast('Badge created'); badgesPage();
}
async function delBadge(id) { await rq('DELETE', '/api/badges/' + id); badgesPage(); }
async function awardBadge() {
  if (!$('#bdSel')?.value) return ($('#baerr').textContent = 'Create a badge first');
  const r = await rq('POST', '/api/badges/' + $('#bdSel').value + '/award', { uid: $('#bdUid').value.trim() });
  if (!r.ok) return ($('#baerr').textContent = r.data.error || 'Failed to give badge');
  toast('Badge awarded!');
}

/* ---------- Developer Portal: tabs, Studio launcher, My T-Shirts, My Accessories ---------- */
const devTabs = a => `<div class="avtabs">${[['games', 'My Games', ''], ['shirts', 'My T-Shirts', '/shirts'], ['accessories', 'My Accessories', '/accessories']].map(([k, n, h]) => `<button class="vb ${a === k ? 'on' : ''}" onclick="location.hash='#/dev${h}'">${n}</button>`).join('')}</div>`;
async function openStudio(id) {
  if (needLogin()) return;
  const ok = await fetch(S + '/api/me', { headers: { Authorization: 'Bearer ' + session.token } }).then(r => r.ok).catch(() => null);
  if (ok === false) return logout();
  if (ok === null) return toast('Cannot reach the Voxely server');

  const q = `game=${encodeURIComponent(id)}&token=${encodeURIComponent(session.token)}&server=${encodeURIComponent(S)}`;
  // tombol "play in browser" (#lWeb) memanggil playInBrowser(), jadi kita arahkan ke Studio versi web
  window.playInBrowser = () => (location.href = '/studio/index.html?' + q);

  // HP tidak bisa menjalankan Voxely Client, langsung buka versi web
  if (mobileGame) { show('Opening Voxely Studio…', 'Studio opens right in your browser.', false); return playInBrowser(); }

  show('Opening Voxely Studio…', 'Your game opens in Studio as soon as the Voxely Client starts. If your browser asks, choose "Open Voxely Client".', false);
  let left = false; const mark = () => (left = true);
  addEventListener('blur', mark, { once: true }); document.addEventListener('visibilitychange', mark, { once: true });
  location.href = 'voxely://studio?' + q;
  setTimeout(() => {
    if (left || !document.hasFocus()) return $('#launch').classList.remove('on');
    show('Client not installed yet', 'Download and install the Voxely Client, or open Studio right in your browser.', true);
  }, 2500);
}
let itImg = null, ITEMS = [];
const itOutfit = it => { const o = JSON.parse(JSON.stringify(outfit)); if (it.image) o.tshirt = it.image; else { o.hat = it.hat; o.hatColor = it.color; } return o; };
async function itemsPage(kind) {
  if (!session) return (location.hash = '#/');
  itImg = null;
  const d = await gj('/api/me/items'); if (!$('#view')) return;
  const list = (ITEMS = d?.[kind] || []), sh = kind === 'shirts';
  $('#view').innerHTML = `<span class="label">DEVELOPER PORTAL</span>${devTabs(kind)}
    <div class="card pad" style="max-width:560px"><h3 class="ft">${sh ? 'Upload a T-shirt' : 'Create an accessory'}</h3><div class="err" id="iterr"></div>
      <label>Name</label><input id="itName" maxlength="30">
      ${sh ? `<div class="shirt-upload"><button class="btn sm alt" onclick="itPick()">Choose image</button><small id="itFile" style="color:var(--dim)">PNG/JPG/WEBP, 120 KB max</small></div>`
        : `<label>Type</label><select id="itHat">${AV_HATS.slice(1).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select><label>Color</label><input type="color" id="itColor" value="#e63946">`}
      <div class="acts"><button class="btn" onclick="itSave('${kind}')">Save</button></div></div>
    <h3 class="sec">${sh ? 'MY T-SHIRTS' : 'MY ACCESSORIES'} (${list.length})</h3>
    ${list.length ? `<div class="market-grid">${list.map(it => `<div class="market-card"><div class="market-art"><canvas id="it-${it.id}" width="320" height="400"></canvas></div><h3>${E(it.name)}</h3><div class="acts"><button class="btn sm" onclick="itWear('${it.id}')">Wear</button><button class="x" onclick="itDel('${kind}','${it.id}')">Delete</button></div></div>`).join('')}</div>` : '<div class="empty">Nothing here yet.</div>'}`;
  list.forEach(it => drawAvatar($('#it-' + it.id), itOutfit(it)));
}
function itPick() { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/png,image/jpeg,image/webp'; i.onchange = () => { const f = i.files[0]; if (!f) return; if (f.size > 120 * 1024) return toast('File must be 120 KB or smaller'); const r = new FileReader(); r.onload = () => { itImg = r.result; $('#itFile').textContent = f.name; }; r.readAsDataURL(f); }; i.click(); }
async function itSave(kind) {
  const body = { name: $('#itName').value };
  if (kind === 'shirts') body.image = itImg; else { body.hat = $('#itHat').value; body.color = $('#itColor').value; }
  const r = await rq('POST', '/api/me/items/' + kind, body);
  if (!r.ok) return ($('#iterr').textContent = r.data.error || 'Could not save');
  toast('Saved'); itemsPage(kind);
}
function itWear(id) { const it = ITEMS.find(x => x.id === id); if (!it) return; outfit = itOutfit(it); saveOutfit(); toast('Equipped — it will show in your next game'); }
async function itDel(kind, id) { if (!confirm('Delete this item?')) return; await rq('DELETE', `/api/me/items/${kind}/${id}`); itemsPage(kind); }

/* ---------- friends on the home page & on game pages ---------- */
async function loadFriendsHome() {
  const [f, p] = await Promise.all([gj('/api/friends'), gj('/api/friends/played')]);
  const bar = $('#frbar'), fp = $('#fpl');
  if (bar) bar.innerHTML = `<span class="label">YOUR FRIENDS</span>` + (f && f.friends.length ? `<div class="frow">${f.friends.map(u => `<a class="au" href="#/user/${u.uid}" title="${u.game ? 'Playing ' + E(u.game) : 'Not in a game'}"><span style="position:relative">${avatar(u, 52)}${u.game ? '<i class="on-dot" style="position:absolute;right:-3px;bottom:-3px;margin:0"></i>' : ''}</span><small style="color:var(--link);font-size:11px;max-width:70px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${E(u.name)}</small></a>`).join('')}</div>` : '<div class="empty" style="padding:0 0 14px">No friends yet — open People to add some!</div>');
  if (fp && p && p.games.length) fp.innerHTML = `<h3 class="sec">YOUR FRIENDS PLAYED TOO</h3><div class="grid">${p.games.map(g => `<a class="gc" href="#/game/${g.id}">${art(g)}<div class="in"><b>${E(g.title)}${lbl(g)}</b><small>${E(g.friends.slice(0, 2).map(x => x.name).join(', '))}${g.friendCount > 2 ? ' +' + (g.friendCount - 2) : ''} played</small></div></a>`).join('')}</div>`;
}
async function loadFriendsPlayed(id) {
  if (!session) return;
  const p = await gj('/api/friends/played'), el = $('#fpop'), g = p && p.games.find(x => x.id === id);
  if (!el || !g) return;
  el.style.display = 'block';
  el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><b style="color:var(--strong);font-size:12px;letter-spacing:.08em">FRIENDS WHO PLAYED</b><button class="x" style="padding:2px 8px" onclick="this.closest('.fpop').style.display='none'">✕</button></div>${g.friends.map(f => `<a class="pc" href="#/user/${f.uid}" style="padding:6px;margin-top:4px;border:0;background:transparent">${avatar(f, 28)}<span style="color:var(--link)">${E(f.name)}</span></a>`).join('')}${g.friendCount > g.friends.length ? `<small style="color:var(--dim)">+${g.friendCount - g.friends.length} more</small>` : ''}`;
}

/* ---------- Groups (tab di samping People) — max 2 grup per akun, dengan forum grup ---------- */
let groupsQ = '';
const gIcon = g => E(String(g.icon || (g.name || 'G')[0]).toUpperCase().slice(0, 2));
async function groupsPage() {
  $('#view').innerHTML = `<span class="label">GROUPS</span><h1 class="ftitle">Voxely Groups</h1>
    <div class="fsearch"><input class="search" id="gq" placeholder="Search groups…" value="${E(groupsQ)}" oninput="groupsQ=this.value;clearTimeout(window._gt);window._gt=setTimeout(renderGroups,200)"></div>
    <div id="gmine"></div><div id="glistEl"><div class="hint">Loading groups…</div></div>`;
  renderGroups();
}
function groupCard(g) {
  return `<a class="gcard" href="#/group/${g.id}"><div style="display:flex;gap:12px;align-items:center"><span class="gicon" style="background:${g.color}">${gIcon(g)}</span>
    <div style="min-width:0"><b style="color:var(--strong);font-size:15px">${E(g.name)}</b>
    <small style="display:block;color:var(--dim)">${g.members} member${g.members === 1 ? '' : 's'} · ${g.games ?? 0} game${(g.games ?? 0) === 1 ? '' : 's'} · ${g.threads} thread${g.threads === 1 ? '' : 's'}</small></div></div>
    <p style="color:var(--soft);font-size:12px;margin:10px 0;min-height:32px;word-break:break-word">${E(g.desc || '')}</p>
    <small style="color:var(--link)">by ${E(g.owner.name)}${adminBadge(g.owner)} &nbsp;→</small></a>`;
}
function renderGroupCreate(mine) {
  const el = $('#gmine'); if (!el) return;
  if (!session) { el.innerHTML = '<div class="hint">Sign in to create a group — every account can own up to <b>2 groups</b>. <button class="btn sm" onclick="needLogin()">Sign in</button></div>'; return; }
  if (mine >= 2) { el.innerHTML = `<div class="hint"><b>Group limit reached.</b> You have already created <b>2 groups</b> — each account can only create 2 groups. Delete one of your own groups to create a new one.</div>`; return; }
  el.innerHTML = `<div class="card pad" style="max-width:600px"><h3 class="ft">Create a group</h3><div class="err" id="gcerr"></div>
    <div class="hint">Your remaining group quota: <b>${2 - mine}</b> of 2 (max 2 groups per account). Group names must be unique — if a name is already taken, choose another one.</div>
    <label>Group name</label><input id="gName" maxlength="24" placeholder="e.g. Obby Masters">
    <label>Description</label><textarea id="gDesc" maxlength="160" style="height:52px" placeholder="What is this group about?"></textarea>
    <div class="row2"><div><label>Icon color</label><input type="color" id="gColor" value="#1463ff"></div>
    <div><label>Icon (1–2 letters / emoji)</label><input id="gIcon" maxlength="2" placeholder="OM"></div></div>
    <div class="acts"><button class="btn" onclick="createGroup()">Create group</button></div></div>`;
}
async function renderGroups() {
  const el = $('#glistEl'); if (!el) return;
  const d = await gj('/api/groups');
  if (!el) return;
  if (!d) { el.innerHTML = '<div class="empty">Could not load groups — the server does not have the Groups API yet.</div>'; return; }
  renderGroupCreate(d.mine || 0);
  const q = (groupsQ || '').toLowerCase();
  const list = (d.groups || []).filter(g => !q || g.name.toLowerCase().includes(q) || (g.desc || '').toLowerCase().includes(q));
  el.innerHTML = `<h3 class="sec">ALL GROUPS (${list.length})</h3>` + (list.length ? `<div class="ggrid">${list.map(groupCard).join('')}</div>` : `<div class="empty">No groups yet${q ? ' matching your search' : ''} — be the first to create one!</div>`);
}
async function createGroup() {
  const r = await rq('POST', '/api/groups', { name: $('#gName')?.value.trim(), desc: $('#gDesc')?.value.trim(), color: $('#gColor')?.value || '#1463ff', icon: ($('#gIcon')?.value || '').trim() });
  if (!r.ok) return ($('#gcerr').textContent = r.data.error || 'Failed to create group');
  toast('Group created!');
  groupsQ = ''; renderGroups();
}
async function groupJoin(id) {
  if (needLogin()) return;
  await VDB.unkick(id, session.user.uid).catch(() => {});
  const r = await rq('POST', `/api/groups/${id}/join`);
  if (!r.ok) return toast(r.data.error || 'Failed to join');
  toast('You joined the group!'); groupPage(id);
}
async function groupLeave(id) {
  const r = await rq('POST', `/api/groups/${id}/leave`);
  if (!r.ok) return toast(r.data.error || 'Failed to leave');
  toast('You left the group'); groupPage(id);
}
async function groupDelete(id) {
  if (!confirm('Delete this group permanently? The group forum will be deleted too.')) return;
  const r = await rq('DELETE', `/api/groups/${id}`);
  if (!r.ok) return toast(r.data.error || 'Failed to delete group');
  toast('Group deleted'); location.hash = '#/groups';
}
/* ---- group roles & group games ---- */
const gRank = { owner: 0, admin: 1, member: 2 };
async function gSetRole(gid, uid, role) {
  let r = { ok: false, data: {} }; try { r = await rq('POST', `/api/groups/${gid}/role`, { uid, role }); } catch (e) { if (e.message === 'login') return; }
  if (sb) { const x = await VDB.setRole(gid, uid, role); if (x.error && !r.ok) return toast(x.error.message); }
  else if (!r.ok) return toast(r.data.error || 'Failed to change role');
  toast(role === 'admin' ? 'Promoted to Admin' : 'Role set to Member'); groupPage(gid);
}
async function gKick(gid, uid) {
  if (!confirm('Remove this member from the group?')) return;
  let r = { ok: false, data: {} }; try { r = await rq('POST', `/api/groups/${gid}/kick`, { uid }); } catch (e) { if (e.message === 'login') return; }
  if (sb) { const x = await VDB.kick(gid, uid); if (x.error && !r.ok) return toast(x.error.message); }
  else if (!r.ok) return toast(r.data.error || 'Failed to remove member');
  toast('Member removed'); groupPage(gid);
}
async function gAddGame(gid, gameId) {
  let r = { ok: false, data: {} }; try { r = await rq('POST', `/api/groups/${gid}/games`, { gameId }); } catch (e) { if (e.message === 'login') return; }
  $('#gAdd')?.classList.remove('on');
  if (!r.ok && !sb) return toast(r.data.error || 'Failed to add game');
  try { await VDB.linkGroupGame(gid, gameId); } catch (e) {}
  toast('Game added to the group'); groupPage(gid);
}
async function gRemoveGame(gid, gameId) {
  if (!confirm('Remove this game from the group? The game itself is NOT deleted.')) return;
  try { await rq('DELETE', `/api/groups/${gid}/games/${gameId}`); } catch (e) { if (e.message === 'login') return; }
  try { await VDB.unlinkGroupGame(gid, gameId); } catch (e) {}
  toast('Game removed from the group'); groupPage(gid);
}
function gAddModal(gid) {
  if (needLogin()) return;
  const mine = games.filter(x => x.mine);
  $('#gAddNew').href = '#/dev/new/' + gid;
  $('#gAddList').innerHTML = mine.length ? mine.map(x => `<div class="mrow"><span style="flex:1;min-width:0"><b style="color:var(--strong)">${E(x.title)}</b><small style="color:var(--dim)">${x.online} online · ${x.visits || 0} visits</small></span><button class="btn sm" onclick="gAddGame('${gid}','${x.id}')">Add</button></div>`).join('') : '<div class="empty">You have no games yet — create one first.</div>';
  $('#gAdd').classList.add('on');
}
const gThreadRow = t => `<div class="fr tt" style="cursor:pointer" onclick="location.hash='#/group/${t.gid}/thread/${t.id}'"><span class="au">${avatar(t.author, 44)}<small style="color:var(--dim);font-size:11px;word-break:break-all">${E(t.author.name)}${adminBadge(t.author)}</small></span><span style="text-align:left;min-width:0"><span class="tl">${E(t.title)}</span><small style="color:var(--dim)">${t.replies} replies · ${t.views} views · ${ago(t.ts)}</small></span></div>`;
async function groupPage(id) {
  $('#view').innerHTML = '<span class="label">GROUP</span><div class="hint">Loading group…</div>';
  const d = await gj('/api/groups/' + encodeURIComponent(id));
  if (!$('#view')) return;
  if (!d) return (location.hash = '#/groups');
  const g = d.group;
  const linked = await VDB.groupGames(g.id).catch(() => []);
  const gr = await VDB.roles(g.id).catch(() => ({ roles: {}, kicked: [] })), meId = session && session.user.uid;
  if (meId && gr.kicked.includes(meId)) d.joined = false;
  const gGames = [...(d.games || []), ...games.filter(x => linked.includes(x.id) && !(d.games || []).some(y => y.id === x.id))];
  const myRole = !session ? null : g.owner.uid === meId ? 'owner' : (gr.roles[meId] || d.role || (d.joined ? 'member' : null));
  const canManage = myRole === 'owner' || myRole === 'admin';
  const canDelete = myRole === 'owner' || session?.user?.admin || String(session?.user?.name || '').toLowerCase() === 'zerks';
  const roleOf = m => (g.owner.uid === m.uid ? 'owner' : (gr.roles[m.uid] || m.role || 'member'));
  const members = (d.members || []).filter(m => !gr.kicked.includes(m.uid)).slice().sort((a, b) => (gRank[roleOf(a)] ?? 2) - (gRank[roleOf(b)] ?? 2));
  const mRow = m => {
    const r = roleOf(m), isMe = !!(session && m.uid === session.user.uid);
    const acts = [];
    if (myRole === 'owner' && r !== 'owner')
      acts.push(`<button class="btn sm alt" onclick="gSetRole('${g.id}','${m.uid}','${r === 'admin' ? 'member' : 'admin'}')">${r === 'admin' ? '↓ Demote to Member' : '↑ Promote to Admin'}</button>`);
    if ((myRole === 'owner' || (myRole === 'admin' && r === 'member')) && !isMe)
      acts.push(`<button class="x" onclick="gKick('${g.id}','${m.uid}')">Kick</button>`);
    return `<div class="gmrow">${avatar(m, 44)}<div class="gmid"><a href="#/user/${m.uid}">${E(m.name)}</a>${adminBadge(m)}<small>${isMe ? 'This is you' : r === 'owner' ? 'Owns this group' : r === 'admin' ? 'Adds games · manages the forum' : 'Plays games · posts in the forum'}</small></div><span class="rolechip ${r}${isMe ? ' you' : ''}">${r.toUpperCase()}</span><div class="gmacts">${acts.join('')}</div></div>`;
  };
  $('#view').innerHTML = `<div class="crumb"><a href="#/groups">Groups</a> &gt; ${E(g.name)}</div>
    <div class="card pad ghero"><div class="prof"><span class="gicon" style="background:${g.color};width:64px;height:64px;font-size:28px">${gIcon(g)}</span>
      <div style="flex:1;min-width:0"><h1 class="ftitle" style="margin:0">${E(g.name)}</h1>
      <div class="follow-stat" style="margin-top:8px"><span class="gstat"><b>${members.length}</b> members</span><span class="gstat"><b>${gGames.length}</b> games</span><span class="gstat"><b>${(d.threads || []).length}</b> threads</span><span class="gstat">created <b>${dateStr(g.created)}</b></span></div>
      <p style="color:var(--soft);margin-top:10px;white-space:pre-wrap;word-break:break-word">${E(g.desc || '')}</p>
      <div class="acts">${session ? (d.joined ? `<button class="btn sm alt" onclick="groupLeave('${g.id}')">✓ Joined — leave</button>` : `<button class="btn sm" onclick="groupJoin('${g.id}')">＋ Join group</button>`) : `<button class="btn sm" onclick="needLogin()">Sign in to join</button>`}
        ${myRole ? `<span class="rolechip ${myRole}">YOU · ${myRole.toUpperCase()}</span>` : ''}
        ${canDelete ? `<button class="x" onclick="groupDelete('${g.id}')">Delete group</button>` : ''}</div></div></div></div>
    <h3 class="sec">GROUP GAMES (${gGames.length})</h3>
    ${canManage ? `<div class="acts" style="margin:0 0 12px"><button class="btn sm" onclick="gAddModal('${g.id}')">＋ Add my game</button><button class="btn sm alt" onclick="location.hash='#/dev/new/${g.id}'">＋ Create group game</button><small style="color:var(--dim)">Admins build the group's game library</small></div>` : `<div class="hint" style="margin-bottom:12px">Games made together by this group. ${session && !d.joined ? '<b>Join the group</b> to team up — ' : ''}admins can add games here.</div>`}
    ${gGames.length ? `<div class="gmg">${gGames.map(x => `<a class="gc" href="#/game/${x.id}">${art(x)}<div class="in"><b>${E(x.title)}${lbl(x)}</b><small>${x.online} online · Free${voteTag(x.id) && ' · ' + voteTag(x.id)}</small></div>${canManage ? `<button class="rmgame x" title="Remove from group" onclick="event.preventDefault();event.stopPropagation();gRemoveGame('${g.id}','${x.id}')">✕</button>` : ''}</a>`).join('')}</div>` : '<div class="empty">No games in this group yet.</div>'}
    <h3 class="sec">GROUP FORUM</h3>
    ${session ? `<div class="card pad" style="max-width:640px;margin-bottom:14px"><h3 class="ft">Start a new thread</h3><div class="err" id="gterr"></div>
      <label>Title</label><input id="gtTitle" maxlength="100" placeholder="Thread title">
      <label>Body</label><textarea id="gtBody" style="height:90px" placeholder="Write your post…"></textarea>
      <div class="acts"><button class="btn" onclick="postGroupThread('${g.id}')">Post to group forum</button></div></div>` : '<div class="hint">Sign in to post in this group forum.</div>'}
    ${(d.threads || []).length ? `<div class="ftable tt">${d.threads.map(gThreadRow).join('')}</div>` : '<div class="empty">No threads in this group forum yet. Be the first!</div>'}
    <h3 class="sec">MEMBERS (${members.length}) · ROLES</h3>
    <div class="gperm">
      <div><b><span class="rolechip owner">OWNER</span> runs the group</b><small>Creates the group, promotes & demotes admins, can delete the group and anything in it.</small></div>
      <div><b><span class="rolechip admin">ADMIN</span> builds the library</b><small>Adds and removes group games, keeps the forum tidy, kicks regular members.</small></div>
      <div><b><span class="rolechip member">MEMBER</span> plays &amp; posts</b><small>Joins the group, plays the group games and posts in the group forum.</small></div>
    </div>
    <div class="card">${members.length ? members.map(mRow).join('') : '<div class="empty">No members yet.</div>'}</div>`;
}
async function postGroupThread(gid) {
  const r = await rq('POST', `/api/groups/${gid}/forum`, { title: $('#gtTitle').value, body: $('#gtBody').value });
  if (!r.ok) return ($('#gterr').textContent = r.data.error || 'Failed to create thread');
  toast('Thread posted');
  groupThreadPage(gid, r.data.id);
}
async function groupThreadPage(gid, tid, nv) {
  const t = await gj(`/api/groups/${encodeURIComponent(gid)}/forum/${encodeURIComponent(tid)}${nv ? '?nv=1' : ''}`);
  if (!$('#view')) return;
  if (!t) return (location.hash = '#/group/' + gid);
  const post = (p, own) => `<div class="post"><div class="pa">${avatar(p.author, 48)}<b style="color:var(--link);font-size:13px;word-break:break-word">${E(p.author.name)}</b>${adminBadge(p.author)}<small style="color:var(--dim)">${ago(p.ts)}</small>${own ? `<button class="x" style="margin-top:4px" onclick="delGroupPost('${gid}','${tid}','${p.id}')">Delete</button>` : ''}</div><div class="pb"><div class="ptext">${E(p.body)}</div></div></div>`;
  const canDel = t.own || t.isOwner || session?.user?.admin || String(session?.user?.name || '').toLowerCase() === 'zerks';
  $('#view').innerHTML = `<div class="crumb"><a href="#/groups">Groups</a> &gt; <a href="#/group/${gid}">${E(t.groupName)}</a></div>
    <div class="fhead"><h1 class="ftitle" style="word-break:break-word">${E(t.title)}</h1>${canDel ? `<button class="x" onclick="delGroupThread('${gid}','${tid}')">Delete thread</button>` : ''}</div>
    ${post({ author: t.author, body: t.body, ts: t.ts }, false)}
    <h3 class="sec">${t.replies} REPLIES</h3>
    ${t.posts.map(p => post(p, p.own)).join('') || '<div class="empty">No replies yet.</div>'}
    ${session ? `<div class="card pad" style="margin-top:14px"><label>Reply</label><textarea id="grBody" style="height:90px"></textarea><div class="acts"><button class="btn" onclick="replyGroupThread('${gid}','${tid}')">Send</button></div></div>` : '<div class="hint" style="margin-top:14px">Sign in to reply to this thread.</div>'}`;
}
async function replyGroupThread(gid, tid) {
  const r = await rq('POST', `/api/groups/${gid}/forum/${tid}/reply`, { body: $('#grBody').value });
  if (!r.ok) return toast(r.data.error || 'Failed to reply');
  groupThreadPage(gid, tid, 1);
}
async function delGroupPost(gid, tid, pid) {
  if (!confirm('Delete this reply?')) return;
  await rq('DELETE', `/api/groups/${gid}/forum/${tid}/post/${pid}`);
  groupThreadPage(gid, tid, 1);
}
async function delGroupThread(gid, tid) {
  if (!confirm('Delete this thread?')) return;
  await rq('DELETE', `/api/groups/${gid}/forum/${tid}`);
  toast('Thread deleted'); groupPage(gid);
}

/* ---------- Admin Panel — exclusive to the user named "Zerks" ---------- */
let ADM = null, admTab = 'users';
async function adminPage() {
  if (!session) return (location.hash = '#/');
  const iAmAdmin = session.user.admin || String(session.user.name || '').toLowerCase() === 'zerks';
  if (!iAmAdmin) {
    $('#view').innerHTML = `<span class="label">ADMIN PANEL</span><div class="notice"><b style="color:var(--strong);font-size:18px">Access denied</b><small>This admin panel is exclusive to the user <b>Zerks</b>. Your account does not have admin access.</small></div>`;
    return;
  }
  $('#view').innerHTML = '<span class="label">ADMIN PANEL</span><div class="hint">Loading admin data…</div>';
  const d = await gj('/api/admin/overview');
  if (!$('#view')) return;
  if (!d) { $('#view').innerHTML = '<span class="label">ADMIN PANEL</span><div class="empty">Admin API not available — update the server first.</div>'; return; }
  ADM = d;
  const tabs = [['users', `Users (${d.users.length})`], ['groups', `Groups (${d.groups.length})`], ['threads', `Group threads (${d.threads.length})`], ['stats', 'Stats']].map(([k, n]) => `<button class="vb ${admTab === k ? 'on' : ''}" onclick="admTab='${k}';adminPage()">${n}</button>`).join('');
  let body = '';
  if (admTab === 'users') body = `<div class="atable">${d.users.map(u => {
    const banned = !!u.banned;
    return `<div class="arow${banned ? ' bannedRow' : ''}"><div><b>${E(u.name)}${adminBadge(u)}</b>${banned ? `<span class="bantag">BANNED · ${E(u.ban?.time || '')}</span>` : ''}<small>${u.google ? 'Google account' : 'Guest account'} · ${u.uid.slice(0, 10)}… · ${u.groups} group${u.groups === 1 ? '' : 's'} · ${u.joined ? 'joined ' + dateStr(u.joined) : 'old account'}${banned ? ` · Reason: ${E(u.ban?.reason || '')}` : ''}</small></div>
    <div class="apact"><a class="btn sm alt" href="#/user/${u.uid}">View</a><button class="btn sm alt" onclick="adminRename('${u.uid}')">Rename</button>${u.uid === session.user.uid ? '<small style="color:var(--dim)">this is you</small>' : banned ? `<button class="btn sm alt" onclick="adminUnbanUser('${u.uid}')">Unban</button>` : `<button class="x" onclick="adminBanUser('${u.uid}')">Ban</button>`}</div></div>`;
  }).join('')}</div>`;
  if (admTab === 'groups') body = d.groups.length ? `<div class="atable">${d.groups.map(g => `<div class="arow"><div><b>${E(g.name)}</b><small>owner ${E(g.ownerName)} · ${g.members} members · ${g.threads} threads · created ${dateStr(g.created)}</small></div>
    <div class="apact"><a class="btn sm alt" href="#/group/${g.id}">View</a><button class="x" onclick="adminDeleteGroup('${g.id}')">Delete</button></div></div>`).join('')}</div>` : '<div class="empty">No groups yet.</div>';
  if (admTab === 'threads') body = d.threads.length ? `<div class="atable">${d.threads.map(t => `<div class="arow"><div><b>${E(t.title)}</b><small>in group ${E(t.groupName)} · by ${E(t.authorName)} · ${t.replies} replies · ${ago(t.ts)}</small></div>
    <div class="apact"><a class="btn sm alt" href="#/group/${t.gid}/thread/${t.id}">View</a><button class="x" onclick="adminDeleteThread('${t.gid}','${t.id}')">Delete</button></div></div>`).join('')}</div>` : '<div class="empty">No group threads yet.</div>';
  if (admTab === 'stats') body = `<div class="stgrid">${Object.entries(d.stats).map(([k, v]) => `<div class="stc"><b>${v}</b><small>${k.toUpperCase()}</small></div>`).join('')}</div>
    <div class="hint" style="margin-top:14px">This panel only appears for the <b>Zerks</b> account. Every action here takes effect on the server immediately.</div>`;
  $('#view').innerHTML = `<span class="label">ADMIN PANEL</span>
    <div class="fhead"><h1 class="ftitle">Voxely Admin</h1><small style="color:var(--dim)">Signed in as <b style="color:#f5b301">Zerks</b>${adminBadge(session.user)}</small></div>
    <div class="adtabs">${tabs}</div>${body}`;
}
async function adminRename(uid) {
  const u = (ADM?.users || []).find(x => x.uid === uid); if (!u) return;
  const name = prompt('Rename user "' + u.name + '" to:', u.name);
  if (!name || name.trim() === u.name) return;
  const r = await rq('POST', `/api/admin/user/${uid}/rename`, { name: name.trim() });
  if (!r.ok) return toast(r.data.error || 'Failed to rename');
  toast('User renamed'); adminPage();
}
async function adminDeleteGroup(gid) {
  const g = (ADM?.groups || []).find(x => x.id === gid); if (!g) return;
  if (!confirm(`Delete group "${g.name}" permanently?`)) return;
  const r = await rq('DELETE', `/api/admin/group/${gid}`);
  if (!r.ok) return toast(r.data.error || 'Failed to delete group');
  toast('Group deleted'); adminPage();
}
async function adminDeleteThread(gid, tid) {
  if (!confirm('Delete this thread permanently?')) return;
  const r = await rq('DELETE', `/api/groups/${gid}/forum/${tid}`);
  if (!r.ok) return toast(r.data.error || 'Failed to delete thread');
  toast('Thread deleted'); adminPage();
}

/* ---------- Supabase sync: upvotes, reviews, game pages, group-game links ---------- */
const VDB = {
  on: () => !!sb,
  async votes(ids) {
    const m = {}; ids.forEach(i => (m[i] = { up: 0, down: 0, mine: 0 }));
    if (!sb || !ids.length) return m;
    const { data, error } = await sb.from('game_votes').select('game_id,uid,v').in('game_id', ids);
    if (error) return null;
    (data || []).forEach(r => { const o = m[r.game_id]; if (!o) return; r.v > 0 ? o.up++ : o.down++; if (session && r.uid === session.user.uid) o.mine = r.v; });
    return m;
  },
  setVote(gid, v) { const uid = session.user.uid; return v === 0 ? sb.from('game_votes').delete().match({ game_id: gid, uid }) : sb.from('game_votes').upsert({ game_id: gid, uid, v }, { onConflict: 'game_id,uid' }); },
  async page(id) { if (!sb) return null; const { data } = await sb.from('game_pages').select('data').eq('game_id', id).maybeSingle(); return data ? data.data : null; },
  savePage(id, d) { return sb.from('game_pages').upsert({ game_id: id, uid: session.user.uid, data: d, updated: new Date().toISOString() }, { onConflict: 'game_id' }); },
  async groupGames(gid) { if (!sb) return []; const { data } = await sb.from('group_games').select('game_id').eq('group_id', gid); return (data || []).map(r => r.game_id); },
  async linkGroupGame(gid, gameId) { if (sb) await sb.from('group_games').upsert({ group_id: gid, game_id: gameId, uid: session.user.uid }, { onConflict: 'group_id,game_id' }); },
  async unlinkGroupGame(gid, gameId) { if (sb) await sb.from('group_games').delete().match({ group_id: gid, game_id: gameId }); }
};
const vPct = o => (o.up + o.down ? Math.round(100 * o.up / (o.up + o.down)) : null);
const voteTag = id => (sb ? `<span class="vtag" data-vote="${E(id)}">▲ …</span>` : '');
async function paintVotes() {
  const els = [...document.querySelectorAll('.vtag[data-vote]:not([data-done])')]; if (!els.length) return;
  els.forEach(e => (e.dataset.done = 1));
  const m = await VDB.votes([...new Set(els.map(e => e.dataset.vote))]);
  els.forEach(e => {
    const o = m && m[e.dataset.vote]; if (!o) return (e.textContent = '');
    const p = vPct(o); e.className = 'vtag' + (o.mine > 0 ? ' mine' : '');
    e.title = o.up + ' upvotes · ' + o.down + ' downvotes'; e.textContent = '▲ ' + o.up + (p === null ? '' : ' · ' + p + '%');
  });
}
new MutationObserver(() => { clearTimeout(window._pv); window._pv = setTimeout(paintVotes, 100); }).observe($('#view'), { childList: true, subtree: true });
async function loadGameVote(id) {
  const el = $('#gvote'); if (!el || !sb) return;
  const m = await VDB.votes([id]); if (!$('#gvote') || !m) return;
  const o = m[id], p = vPct(o);
  $('#gvote').innerHTML = `<button class="vb ${o.mine > 0 ? 'on' : ''}" onclick="castVote('${id}',${o.mine > 0 ? 0 : 1})">▲ Upvote ${o.up}</button><button class="vb ${o.mine < 0 ? 'on' : ''}" onclick="castVote('${id}',${o.mine < 0 ? 0 : -1})">▼ ${o.down}</button><small>${p === null ? 'No votes yet' : p + '% liked this game'}</small>`;
}
async function castVote(id, v) {
  if (needLogin()) return;
  const r = await VDB.setVote(id, v); if (r.error) return toast('Vote failed: ' + r.error.message);
  loadGameVote(id);
}
async function reviewsSB(id) {
  const [rv, vt] = await Promise.all([sb.from('game_reviews').select('*').eq('game_id', id), sb.from('review_votes').select('review_id,uid,v').eq('game_id', id)]);
  if (rv.error) return null;
  const me = session ? session.user.uid : null, votes = vt.data || [];
  const list = (rv.data || []).map(r => { const vs = votes.filter(x => x.review_id === r.id); return { id: r.id, uid: r.uid, name: r.name, av: r.av, color: r.color || '#888', up: r.up, text: r.text, ts: Number(r.ts), own: r.uid === me, yes: vs.filter(x => x.v === 'yes').length, no: vs.filter(x => x.v === 'no').length, mine: (vs.find(x => x.uid === me) || {}).v || '' }; });
  list.sort(rvSort === 'helpful' ? (a, b) => (b.yes - b.no) - (a.yes - a.no) : (a, b) => b.ts - a.ts);
  const mine = list.find(r => r.own);
  return { total: list.length, up: list.filter(r => r.up).length, reviews: list, canReview: !!session, mine: mine ? { text: mine.text, up: mine.up } : null };
}
/* ---- developer-customizable game page ---- */
const ytId = v => { const s = String(v || '').trim(), m = s.match(/(?:youtu\.be\/|[?&]v=|embed\/)([\w-]{11})/) || s.match(/^([\w-]{11})$/); return m ? m[1] : ''; };
const safeUrl = u => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '');
const okBanner = b => (/^data:image\/(jpeg|png|webp);base64,/.test(String(b || '')) ? b : '');
const okAcc = a => (/^#[0-9a-f]{6}$/i.test(String(a || '')) ? a : '#3b6ab8');
const gbandHTML = (d, title) => `<div class="gband pat-${E(['grid', 'dots', 'stripes', 'plain'].includes(d.pattern) ? d.pattern : 'grid')}" style="--pac:${okAcc(d.accent)}">${okBanner(d.banner) ? `<img class="pbimg" src="${okBanner(d.banner)}" alt="">` : ''}<div class="pbveil"></div><div class="gbin"><b>${E(d.headline || title || '')}</b></div></div>`;
async function loadGameCustom(id) {
  const d = await VDB.page(id).catch(() => null); if (!d || !$('#gband')) return;
  const g = games.find(x => x.id === id), ac = okAcc(d.accent), yt = ytId(d.video);
  $('#gband').innerHTML = gbandHTML(d, g && g.title);
  $('#gcustom').innerHTML = (yt ? `<div class="card pad" style="margin-top:18px"><h3 class="ft" style="border-color:${ac}">Trailer</h3><div class="gvid"><iframe src="https://www.youtube-nocookie.com/embed/${yt}" allowfullscreen loading="lazy" referrerpolicy="no-referrer"></iframe></div></div>` : '')
    + (d.sections || []).slice(0, 4).map(s => `<div class="card pad" style="margin-top:18px"><h3 class="ft" style="border-color:${ac}">${E(s.t || '')}</h3><p style="white-space:pre-wrap;word-break:break-word;color:var(--soft)">${E(s.x || '')}</p></div>`).join('')
    + ((d.links || []).filter(l => safeUrl(l.u)).length ? `<div class="acts" style="margin-top:14px">${d.links.filter(l => safeUrl(l.u)).slice(0, 4).map(l => `<a class="btn sm" href="${E(safeUrl(l.u))}" target="_blank" rel="noopener noreferrer nofollow">${E(l.l || 'Link')}</a>`).join('')}</div>` : '');
  const t = document.querySelector('.gtitle'); if (t) t.style.borderBottom = '3px solid ' + ac;
}
let PG = null;
async function pageEditor(id) {
  if (!session) return (location.hash = '#/');
  const g = games.find(x => x.id === id);
  if (!g || !g.mine) return (location.hash = '#/dev');
  if (!sb) { $('#view').innerHTML = '<span class="label">DEVELOPER PORTAL</span><div class="hint">The database (Supabase) is not configured, so game pages cannot be customized yet.</div>'; return; }
  const d = (await VDB.page(id)) || {};
  PG = { id, title: g.title, accent: okAcc(d.accent), pattern: d.pattern || 'grid', banner: okBanner(d.banner) || null, headline: d.headline || '', video: d.video || '', sections: (d.sections || []).map(s => ({ ...s })), links: (d.links || []).map(l => ({ ...l })) };
  $('#view').innerHTML = `<span class="label">DEVELOPER PORTAL</span><div class="fhead"><h1 class="ftitle">Customize page — ${E(g.title)}</h1><div class="acts" style="margin:0"><button class="btn sm" onclick="pgSave()">💾 Save page</button><a class="btn sm alt" href="#/game/${id}">View game page</a><button class="btn sm alt" onclick="location.hash='#/dev'">← Back</button></div></div>
    <div class="hint">Everything here is shown to every player on your game page and saved in the database.</div>
    <div id="gpv"></div>
    <div class="pset"><div class="card pad"><h3 class="ft">Look</h3>
      <label>Headline on the banner</label><input maxlength="60" value="${E(PG.headline)}" placeholder="${E(g.title)}" oninput="PG.headline=this.value;pgDraw()">
      <label>Accent color</label><div class="skacc">${SKINS.map(([c, n]) => `<button type="button" data-acc="${c}" title="${n}" style="background:${c}" onclick="PG.accent='${c}';pgDraw()"></button>`).join('')}<input type="color" value="${PG.accent}" oninput="PG.accent=this.value;pgDraw()"></div>
      <label>Banner pattern</label><div class="patpick">${PATS.map(([k, n]) => `<button type="button" class="vb" data-pat="${k}" onclick="PG.pattern='${k}';pgDraw()">${n}</button>`).join('')}</div>
      <label>Banner image</label><div class="shirt-upload"><button class="btn sm alt" onclick="pickImage(900,220,d=>{PG.banner=d;pgDraw()},90000)">Upload banner</button><button class="x" onclick="PG.banner=null;pgDraw()">Remove</button></div></div>
    <div class="card pad"><h3 class="ft">Trailer &amp; links</h3>
      <label>YouTube trailer (link or video id)</label><input value="${E(PG.video)}" placeholder="https://youtu.be/…" oninput="PG.video=this.value">
      <label>Buttons (max 4: Discord, website, …)</label><div id="pgLinks"></div><div class="acts"><button class="btn sm alt" onclick="pgAdd('links')">＋ Add link</button></div></div>
    <div class="card pad span"><h3 class="ft">Custom sections (max 4)</h3><div id="pgSecs"></div><div class="acts"><button class="btn sm alt" onclick="pgAdd('sections')">＋ Add section</button></div></div></div>
    <div class="acts" style="margin:14px 0 40px"><button class="btn" onclick="pgSave()">💾 Save page</button></div>`;
  pgDraw();
}
function pgAdd(k) { if (PG[k].length >= 4) return toast('Max 4'); PG[k].push(k === 'links' ? { l: '', u: '' } : { t: '', x: '' }); pgDraw(); }
function pgDraw() {
  if (!PG) return;
  const pv = $('#gpv'); if (pv) pv.innerHTML = gbandHTML(PG, PG.title);
  const s = $('#pgSecs'); if (s) s.innerHTML = PG.sections.map((x, i) => `<div class="selp"><input value="${E(x.t || '')}" maxlength="40" placeholder="Section title" oninput="PG.sections[${i}].t=this.value"><textarea maxlength="600" placeholder="Text…" oninput="PG.sections[${i}].x=this.value">${E(x.x || '')}</textarea><button class="x" onclick="PG.sections.splice(${i},1);pgDraw()">Remove</button></div>`).join('') || '<div class="empty">No sections yet.</div>';
  const l = $('#pgLinks'); if (l) l.innerHTML = PG.links.map((x, i) => `<div class="row2" style="margin-bottom:6px"><input value="${E(x.l || '')}" maxlength="24" placeholder="Label" oninput="PG.links[${i}].l=this.value"><div style="display:flex;gap:6px"><input value="${E(x.u || '')}" placeholder="https://…" oninput="PG.links[${i}].u=this.value"><button class="x" onclick="PG.links.splice(${i},1);pgDraw()">✕</button></div></div>`).join('') || '<div class="empty" style="padding:6px 0">No links yet.</div>';
  document.querySelectorAll('.skacc button[data-acc]').forEach(x => x.classList.toggle('on', x.dataset.acc.toLowerCase() === PG.accent.toLowerCase()));
  document.querySelectorAll('.patpick button[data-pat]').forEach(x => x.classList.toggle('on', x.dataset.pat === PG.pattern));
}
async function pgSave() {
  if (!PG) return;
  if (PG.video.trim() && !ytId(PG.video)) return toast('That is not a valid YouTube link');
  const d = { accent: okAcc(PG.accent), pattern: PG.pattern, banner: okBanner(PG.banner) || null, headline: PG.headline.trim().slice(0, 60), video: PG.video.trim(),
    sections: PG.sections.filter(s => (s.t || '').trim() || (s.x || '').trim()).slice(0, 4).map(s => ({ t: (s.t || '').slice(0, 40), x: (s.x || '').slice(0, 600) })),
    links: PG.links.filter(l => safeUrl(l.u) && (l.l || '').trim()).slice(0, 4).map(l => ({ l: l.l.slice(0, 24), u: safeUrl(l.u) })) };
  const { error } = await VDB.savePage(PG.id, d);
  if (error) return toast('Could not save: ' + error.message);
  toast('Game page saved — players see it now');
}

/* ---------- group roles / kicks in Supabase ---------- */
Object.assign(VDB, {
  async roles(gid) {
    if (!sb) return { roles: {}, kicked: [] };
    const [a, b] = await Promise.all([sb.from('group_roles').select('uid,role').eq('group_id', gid), sb.from('group_kicks').select('uid').eq('group_id', gid)]);
    const roles = {}; (a.data || []).forEach(r => (roles[r.uid] = r.role));
    return { roles, kicked: (b.data || []).map(r => r.uid) };
  },
  async setRole(gid, uid, role) { if (!sb) return {}; return sb.from('group_roles').upsert({ group_id: gid, uid, role }, { onConflict: 'group_id,uid' }); },
  async kick(gid, uid) { if (!sb) return {}; await sb.from('group_roles').delete().match({ group_id: gid, uid }); return sb.from('group_kicks').upsert({ group_id: gid, uid }, { onConflict: 'group_id,uid' }); },
  async unkick(gid, uid) { if (sb) await sb.from('group_kicks').delete().match({ group_id: gid, uid }); }
});
/* ---------- new Studio (web) ---------- */
const STUDIO_URL = (window.VOXELY && VOXELY.studio) || 'https://playvoxely.vercel.app/studio/index.html';
function openNewStudio() {
  if (needLogin()) return;
  const u = new URL(STUDIO_URL); u.searchParams.set('game', 'new'); u.searchParams.set('token', session.token); u.searchParams.set('server', S);
  const w = window.open(u.toString(), '_blank'); if (!w) location.href = u.toString(); else w.opener = null;
}
/* ---------- auto logout when the server is updated / restarted ---------- */
async function authCheck() {
  if (!session) return;
  let r; try { r = await fetch(S + '/api/me', { headers: { Authorization: 'Bearer ' + session.token } }); } catch (e) { return; }
  if (r.status === 401) { toast('The server was updated — please sign in again'); return logout(); }
  if (r.status === 403) { const d = await r.json().catch(() => ({})); if (d.banned) { localStorage.removeItem('voxely'); session = null; renderMe(); return showBanScreen(d); } }
  const b = r.headers.get('x-voxely-build');
  if (b) { const old = localStorage.getItem('voxelyBuild'); localStorage.setItem('voxelyBuild', b); if (old && old !== b) { toast('The server was updated — please sign in again'); logout(); } }
}
/* ---------- Direct Chat (friends only): Supabase realtime + polling ---------- */
const DM = { on: false, open: false, friends: [], cur: null, msgs: {}, unread: {}, since: 0, seen: new Set(), t: null, f: null, ch: null };
const dmConv = (a, b) => [a, b].sort().join('|');
const dmRead = () => { try { return JSON.parse(localStorage.getItem('voxelyDmRead') || '{}'); } catch (e) { return {}; } };
const dmMark = uid => { const r = dmRead(); r[uid] = Date.now(); localStorage.setItem('voxelyDmRead', JSON.stringify(r)); DM.unread[uid] = 0; };
function dmEnsure() { if (!session || !sb) { if (DM.on) dmStop(); return; } if (!DM.on) { DM.on = true; dmStart(); } }
function dmStop() {
  clearInterval(DM.t); clearInterval(DM.f); try { DM.ch && sb.removeChannel(DM.ch); } catch (e) {}
  Object.assign(DM, { on: false, open: false, friends: [], cur: null, msgs: {}, unread: {}, since: 0, seen: new Set(), t: null, f: null, ch: null });
  $('#dmDock')?.remove();
}
async function dmStart() {
  if (!$('#dmDock')) document.body.insertAdjacentHTML('beforeend', '<div id="dmDock"></div>');
  const me = session.user.uid, rd = dmRead();
  DM.friends = (await gj('/api/friends'))?.friends || [];
  const { data } = await sb.from('dm_messages').select('*').eq('to_uid', me).gt('ts', Date.now() - 7 * 864e5);
  (data || []).forEach(r => { DM.seen.add(r.id); if (Number(r.ts) > (rd[r.from_uid] || 0)) DM.unread[r.from_uid] = (DM.unread[r.from_uid] || 0) + 1; DM.since = Math.max(DM.since, Number(r.ts)); });
  if (!DM.since) DM.since = Date.now();
  try { DM.ch = sb.channel('dm-' + me).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dm_messages', filter: 'to_uid=eq.' + me }, p => dmIncoming(p.new)).subscribe(); } catch (e) {}
  DM.t = setInterval(dmPoll, 5000);
  DM.f = setInterval(async () => { const f = await gj('/api/friends'); if (f) { DM.friends = f.friends; dmDraw(); } }, 60000);
  dmDraw();
}
async function dmPoll() {
  if (!DM.on || !session) return;
  const { data } = await sb.from('dm_messages').select('*').eq('to_uid', session.user.uid).gt('ts', DM.since).order('ts', { ascending: true });
  (data || []).forEach(dmIncoming);
}
function dmIncoming(r) {
  if (!r || DM.seen.has(r.id)) return; DM.seen.add(r.id); DM.since = Math.max(DM.since, Number(r.ts));
  (DM.msgs[r.from_uid] = DM.msgs[r.from_uid] || []).push(r);
  if (DM.open && DM.cur === r.from_uid) dmMark(r.from_uid);
  else { DM.unread[r.from_uid] = (DM.unread[r.from_uid] || 0) + 1; const f = DM.friends.find(x => x.uid === r.from_uid); toast('💬 ' + (f ? f.name : 'New message') + ': ' + String(r.text).slice(0, 40)); }
  dmDraw();
}
async function dmOpen(uid) {
  if (!session) return needLogin();
  if (!sb) return toast('Chat needs the database (Supabase)');
  if (!DM.on) { dmEnsure(); await new Promise(r => setTimeout(r, 600)); }
  if (!DM.friends.some(f => f.uid === uid)) DM.friends = (await gj('/api/friends'))?.friends || DM.friends;
  if (!DM.friends.some(f => f.uid === uid)) return toast('You can only chat with your friends');
  DM.cur = uid; DM.open = true; dmMark(uid);
  const me = session.user.uid, { data } = await sb.from('dm_messages').select('*').eq('conv', dmConv(me, uid)).order('ts', { ascending: false }).limit(60);
  DM.msgs[uid] = (data || []).reverse(); DM.msgs[uid].forEach(r => DM.seen.add(r.id)); dmDraw();
}
function dmToggle() { DM.open = !DM.open; if (DM.open && DM.cur) dmMark(DM.cur); dmDraw(); }
function dmBack() { DM.cur = null; dmDraw(); }
async function dmSend() {
  const inp = $('#dmIn'); if (!inp || !DM.cur) return;
  const text = inp.value.trim().slice(0, 200); if (!text) return;
  if (!DM.friends.some(f => f.uid === DM.cur)) return toast('You can only chat with your friends');
  const me = session.user.uid, row = { conv: dmConv(me, DM.cur), from_uid: me, to_uid: DM.cur, text, ts: Date.now() };
  inp.value = '';
  const { data, error } = await sb.from('dm_messages').insert(row).select();
  if (error) { inp.value = text; return toast('Message not sent: ' + error.message); }
  (DM.msgs[DM.cur] = DM.msgs[DM.cur] || []).push(data && data[0] ? data[0] : row); if (data && data[0]) DM.seen.add(data[0].id);
  dmDraw();
}
function dmDraw() {
  const d = $('#dmDock'); if (!d) return;
  const keep = $('#dmIn') ? $('#dmIn').value : '', had = document.activeElement && document.activeElement.id === 'dmIn';
  const n = Object.values(DM.unread).reduce((a, b) => a + b, 0), cur = DM.cur && DM.friends.find(f => f.uid === DM.cur), me = session ? session.user.uid : '';
  let body = '';
  if (DM.open && cur) body = `<div class="dmmsgs" id="dmMsgs">${(DM.msgs[cur.uid] || []).map(m => `<div class="dmm ${m.from_uid === me ? 'me' : ''}"><span>${E(m.text)}</span><small>${new Date(Number(m.ts)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small></div>`).join('') || '<div class="empty">Say hi to ' + E(cur.name) + '!</div>'}</div><div class="dmin"><input id="dmIn" maxlength="200" placeholder="Message… (200 max)" onkeydown="if(event.key==='Enter')dmSend()"><button class="btn sm" onclick="dmSend()">Send</button></div>`;
  else if (DM.open) body = `<div class="dmlist">${DM.friends.map(f => `<div class="dmf" onclick="dmOpen('${f.uid}')">${avatar(f, 30)}<span><b>${E(f.name)}</b><small>${f.game ? 'Playing ' + E(f.game) : 'Friend'}</small></span>${DM.unread[f.uid] ? `<span class="bdg">${DM.unread[f.uid]}</span>` : ''}</div>`).join('') || '<div class="empty">No friends yet — add some from People.</div>'}</div>`;
  d.innerHTML = `<div class="dmbox"><div class="dmhead" onclick="dmToggle()"><b>${cur && DM.open ? E(cur.name) : 'Chat'}</b>${n ? `<span class="bdg">${n}</span>` : ''}<span class="dmbtns">${DM.open && cur ? '<a onclick="event.stopPropagation();dmBack()" title="Friends list">☰</a>' : ''}<span>${DM.open ? '▾' : '▴'}</span></span></div>${body}</div>`;
  const i = $('#dmIn'); if (i) { i.value = keep; if (had) i.focus(); }
  const ml = $('#dmMsgs'); if (ml) ml.scrollTop = ml.scrollHeight;
}

/* ---------- router ---------- */
function route() {
  scrollTo(0, 0);
  clearInterval(timer); timer = null;
  V3D.disposeAll(); // free the WebGL previews of the previous page
  const h = location.hash.replace(/^#\/?/, '');
  const p = h.split('/');
  ['nGames', 'nPeople', 'nGroups', 'nForum', 'nAvatar', 'nMarket'].forEach(id => document.getElementById(id)?.classList.remove('on'));
  document.getElementById('nav')?.classList.remove('on');
  const nav = { '': 'nGames', game: 'nGames', people: 'nPeople', user: 'nPeople', groups: 'nGroups', group: 'nGroups', forum: 'nForum', avatar: 'nAvatar', marketplace: 'nMarket' }[p[0] || ''];
  if (nav) document.getElementById(nav)?.classList.add('on');
  if (!p[0]) return home();
  if (p[0] === 'game') return gamePage(p[1]);
  if (p[0] === 'people') return peoplePage();
  if (p[0] === 'groups') return groupsPage();
  if (p[0] === 'group') { if (p[2] === 'thread') return groupThreadPage(p[1], p[3]); return groupPage(p[1]); }
  if (p[0] === 'admin') return adminPage();
  if (p[0] === 'user') return userPage(p[1]);
  if (p[0] === 'avatar') return avatarPage();
  if (p[0] === 'marketplace') return marketplacePage();
  if (p[0] === 'settings') return (location.hash = '#/profile'); // Settings now lives inside the Profile page
  if (p[0] === 'friends') return friendsPage();
  if (p[0] === 'notifications') return notificationsPage();
  if (p[0] === 'profile') return profilePage();
  if (p[0] === 'forum') {
    if (p[1] === 'cat') return forumCatPage(p[2]);
    if (p[1] === 'new') return forumNewPage(p[2]);
    if (p[1] === 'thread') return forumThreadPage(p[2]);
    if (p[1] === 'mine') return forumMinePage();
    if (p[1] === 'search') return forumSearchPage(decodeURIComponent(p[2] || ''));
    return forumPage();
  }
  if (p[0] === 'dev') {
    if (p[1] === 'new') return editPage(null, p[2]); // p[2] = optional group id → group game
    if (p[1] === 'edit') return editPage(p[2]);
    if (p[1] === 'changelog') return changelogPage(p[2]);
    if (p[1] === 'page') return pageEditor(p[2]);
    if (p[1] === 'stats') return statsPage(p[2]);
    if (p[1] === 'badges') return badgesPage();
    if (p[1] === 'shirts') return itemsPage('shirts');
    if (p[1] === 'accessories') return itemsPage('accessories');
    return devPage();
  }
  location.hash = '#/';
}
addEventListener('hashchange', route);

/* ---------- close modals: Esc or click on backdrop ---------- */
addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.veil.on:not(#banScreen)').forEach(v => v.classList.remove('on')); });
document.querySelectorAll('.veil:not(#banScreen)').forEach(v => v.addEventListener('mousedown', e => { if (e.target === v) v.classList.remove('on'); }));

/* ---------- Google login (Supabase) & boot ---------- */
async function googleLogin(at) {
  try {
    const r = await fetch(S + '/api/login/google', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ access_token: at }) });
    const d = await r.json().catch(() => ({}));
    // BAN SYSTEM: a banned Google account also gets the full-screen ban message
    if (r.status === 403 && d.banned) return showBanScreen(d);
    if (!r.ok) return;
    session = d; localStorage.setItem('voxely', JSON.stringify(session));
    renderMe(); syncOutfit(); pollNotifs(); $('#login').classList.remove('on'); loadGames().catch(() => {}).then(route);
  } catch (e) {}
}
$('#googleBtn').onclick = async () => {
  if (!sb) return ($('#loginErr').textContent = 'Google login is not configured on the server yet');
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
  if (error) $('#loginErr').textContent = error.message;
};
$('#guestBtn').onclick = guestLogin; $('#skipBtn').onclick = () => $('#login').classList.remove('on'); $('#nick').onkeydown = e => { if (e.key === 'Enter') guestLogin(); };
$('#banConfirmBtn').onclick = confirmBan; $('#banReasonInput').onkeydown = e => { if (e.key === 'Enter') confirmBan(); };

async function pollNotifs() {
  if (!session) return;
  const d = await gj('/api/notifications');
  if (d) { nCount = d.unread || 0; renderMe(); }
}
(async function boot() {
  if (session) {
    // check the session — if the account was banned, show the ban message screen
    let rr = null;
    try { rr = await fetch(S + '/api/me', { headers: { Authorization: 'Bearer ' + session.token } }); } catch (e) { rr = null; }
    if (rr && rr.status === 403) {
      const dd = await rr.json().catch(() => ({}));
      if (dd.banned) { localStorage.removeItem('voxely'); session = null; renderMe(); return showBanScreen(dd); }
    }
    if (!rr || !rr.ok) { localStorage.removeItem('voxely'); session = null; }
  }
  renderMe();
  if (!session) $('#login').classList.add('on');
  if (sb) { try { const { data } = await sb.auth.getSession(); if (data?.session && !(session && session.user.google)) await googleLogin(data.session.access_token); } catch (e) {} }
  if (session) { syncOutfit(); pollNotifs(); }
  try { await loadGames(); } catch (e) { games = []; }
  if (!games.length) $('#view').innerHTML = '<div class="hint">Error 500 . We So Sorry We Under Maintenece On The Server Or Report This Error To Our Discord 🔧💻.</div>';
  else route();
  setInterval(() => { loadGames().catch(() => {}); if (session) pollNotifs(); }, 30000);
  setInterval(authCheck, 15000); addEventListener('focus', authCheck); document.addEventListener('visibilitychange', () => { if (!document.hidden) authCheck(); });
})();
