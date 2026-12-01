'use strict';
/* global hx, ToastEditor, DOMPurify */

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const debounce = (fn, ms) => { let t; const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; d.flush = (...a) => { clearTimeout(t); return fn(...a); }; return d; };
const setCmd = (t) => { $('#cmd-line').textContent = t; };
const store = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } }
};

// ============================================================ window chrome
$('#btn-min').onclick = () => hx.win.minimize();
$('#btn-max').onclick = () => hx.win.toggleMaximize();
$('#btn-close').onclick = () => hx.win.close();
$('.titlebar').addEventListener('dblclick', (e) => { if (!e.target.closest('.tb-btns')) hx.win.toggleMaximize(); });
// never let a dropped file navigate the window
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => e.preventDefault());

// ============================================================ clock + status
const DNI = ['NIEDZIELA', 'PONIEDZIAŁEK', 'WTOREK', 'ŚRODA', 'CZWARTEK', 'PIĄTEK', 'SOBOTA'];
function tick() {
  const d = new Date();
  $('#st-time').textContent = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  $('#st-date').textContent = `${DNI[d.getDay()]} ${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}
setInterval(tick, 1000); tick();

hx.sys.onStats((s) => {
  $('#st-cpu').textContent = s.cpu + '%';
  $('#st-ram').textContent = `${(s.memUsed / 2 ** 30).toFixed(1)}/${Math.round(s.memTotal / 2 ** 30)} GB`;
  $('#st-host').textContent = s.host;
  $('#cmd-user').textContent = `${s.user}@${s.host}`.toLowerCase();
  $('#tb-sub').textContent = `// niezbędnik — ${s.user}@${s.host}`.toLowerCase();
  const p = $('#st-online');
  p.textContent = s.online ? 'ONLINE' : 'OFFLINE';
  p.classList.toggle('off', !s.online);
});

function renderAutostart(s) {
  const b = $('#st-autostart');
  b.innerHTML = `AUTOSTART: <b>${s.autostart ? 'ON' : 'OFF'}</b>`;
  b.title = s.packaged ? 'Kliknij, aby przełączyć uruchamianie z Windows' : 'Autostart działa tylko w zbudowanej aplikacji (.exe)';
  b.onclick = async () => renderAutostart(await hx.settings.set({ autostart: !s.autostart }));
}
hx.settings.onChanged(renderAutostart);

// ============================================================ themes + zoom
const THEMES = [
  { id: 'matrix', name: 'MATRIX', a: '#3dff9a', b: '#34e0e8' },
  { id: 'blood', name: 'BLOOD', a: '#ff4458', b: '#ff9e5e' },
  { id: 'ice', name: 'ICE', a: '#4db2ff', b: '#8af3ff' },
  { id: 'amber', name: 'AMBER', a: '#ffa33a', b: '#ffd76b' },
  { id: 'neon', name: 'NEON', a: '#ff4fd8', b: '#3df0ff' },
  { id: 'cyber', name: 'CYBER', a: '#fcee0a', b: '#00e5ff' },
  { id: 'mono', name: 'MONO', a: '#e6e6e6', b: '#9ecbff' }
];
function applyTheme(id, persist) {
  const t = THEMES.find((x) => x.id === id) || THEMES[0];
  document.documentElement.dataset.theme = t.id;
  $('#st-theme-name').textContent = t.name;
  store.set('theme', t.id);
  if ($('#theme-list').children.length) {
    $('#theme-list').querySelectorAll('.swatch').forEach((b) => b.classList.toggle('on', b.dataset.themeId === t.id));
  } else $('#theme-list').innerHTML = THEMES.map((x) =>
    `<button type="button" class="swatch${x.id === t.id ? ' on' : ''}" data-theme-id="${x.id}"><i style="background:${x.a}"></i><i style="background:${x.b}"></i>${x.name}</button>`).join('');
  if (persist) hx.settings.set({ theme: t.id });
  window.dispatchEvent(new Event('h3x-theme'));
}
applyTheme(store.get('theme', 'matrix'));
window.h3xThemes = THEMES;
window.h3xApplyTheme = (id) => applyTheme(id, true);
$('#theme-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-theme-id]'); if (b) applyTheme(b.dataset.themeId, true);
});
const pop = $('#theme-pop');
$('#st-theme').onclick = (e) => {
  e.stopPropagation();
  pop.hidden = !pop.hidden;
  $('#st-theme').setAttribute('aria-expanded', String(!pop.hidden));
};
function closePop() { pop.hidden = true; $('#st-theme').setAttribute('aria-expanded', 'false'); }
$('#theme-close').onclick = closePop;
document.addEventListener('mousedown', (e) => { if (!pop.hidden && !e.target.closest('.theme-wrap')) closePop(); });

let zoom = 1;
const showZoom = (z) => { zoom = z; $('#zoom-val').textContent = Math.round(z * 100) + '%'; };
const setZoom = async (z) => showZoom(await hx.zoom.set(z));
hx.zoom.onChanged(showZoom);
$('#zoom-in').onclick = () => setZoom(zoom + 0.05);
$('#zoom-out').onclick = () => setZoom(zoom - 0.05);
$('#zoom-reset').onclick = () => setZoom(1);

hx.settings.get().then((s) => {
  renderAutostart(s);
  showZoom(s.zoom);
  if (s.theme && s.theme !== store.get('theme')) applyTheme(s.theme);
});

// ============================================================ launcher (program shortcuts)
let launchers = [];
let lnEditing = false;
const FALLBACK_ICON = '<span class="ph-ico"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16"/><path d="M7 9l3 3-3 3M12 15h5"/></svg></span>';
async function loadLaunchers() {
  launchers = await hx.launcher.list();
  const list = $('#ln-list');
  if (!launchers.length) {
    list.innerHTML = '<span class="ln-empty">brak skrótów — kliknij „+ DODAJ” albo przeciągnij tu plik .exe / .lnk</span>';
    return;
  }
  list.innerHTML = launchers.map((l, i) =>
    `<div class="ln-btn" role="button" tabindex="0" draggable="${lnEditing}" data-id="${esc(l.id)}" title="${esc(l.path)}${l.args ? ' ' + esc(l.args) : ''}${lnEditing ? '\nprzeciągnij, aby zmienić kolejność' : '\nPPM: edytuj / usuń / przesuń'}">
      ${l.icon ? `<img src="${esc(l.icon)}" alt="">` : FALLBACK_ICON}<span>${esc(l.name)}</span>${i < 9 ? `<span class="k">Alt+${i + 1}</span>` : ''}
      <span class="ln-tools">
        <button type="button" class="ln-tool" data-act="left" aria-label="Przesuń w lewo"${i === 0 ? ' disabled' : ''}>◀</button>
        <button type="button" class="ln-tool" data-act="edit" aria-label="Edytuj skrót">✎</button>
        <button type="button" class="ln-tool" data-act="right" aria-label="Przesuń w prawo"${i === launchers.length - 1 ? ' disabled' : ''}>▶</button>
        <button type="button" class="ln-tool del" data-act="del" aria-label="Usuń skrót">✕</button>
      </span>
    </div>`).join('');
}
function setLnEditing(on) {
  lnEditing = on;
  $('#launcher').classList.toggle('editing', on);
  const b = $('#ln-edit');
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
  b.textContent = on ? '✓ GOTOWE' : '✎ EDYTUJ';
  loadLaunchers();
}
$('#ln-edit').onclick = () => setLnEditing(!lnEditing);

async function runLauncher(id) {
  const l = launchers.find((x) => x.id === id); if (!l) return;
  const btn = $(`.ln-btn[data-id="${CSS.escape(id)}"]`);
  btn?.classList.add('flash'); setTimeout(() => btn?.classList.remove('flash'), 300);
  setCmd(`start "${l.path.split(/[\\/]/).pop()}"${l.args ? ' ' + l.args : ''}`);
  const r = await hx.launcher.launch(id);
  if (r?.error) setCmd('błąd: ' + r.error);
}
async function deleteLauncher(id) {
  const l = launchers.find((x) => x.id === id); if (!l) return;
  if (!await h3xConfirm(`Usunąć skrót „${l.name}”?`)) return;
  await hx.launcher.remove(id);
  loadLaunchers();
}
$('#ln-list').addEventListener('click', async (e) => {
  const b = e.target.closest('.ln-btn'); if (!b) return;
  const id = b.dataset.id;
  const tool = e.target.closest('[data-act]');
  if (tool) {
    e.stopPropagation();
    const act = tool.dataset.act;
    if (act === 'edit') openLauncherModal(launchers.find((x) => x.id === id));
    else if (act === 'del') deleteLauncher(id);
    else { await hx.launcher.move(id, act === 'left' ? -1 : 1); loadLaunchers(); }
    return;
  }
  if (lnEditing) openLauncherModal(launchers.find((x) => x.id === id));
  else runLauncher(id);
});
$('#ln-list').addEventListener('keydown', (e) => {
  const b = e.target.closest('.ln-btn');
  if (b && e.target === b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); b.click(); }
});
$('#ln-list').addEventListener('contextmenu', (e) => {
  const b = e.target.closest('.ln-btn'); if (!b) return;
  e.preventDefault();
  hx.launcher.menu(b.dataset.id);
});
hx.launcher.onEdit((id) => openLauncherModal(launchers.find((x) => x.id === id)));
hx.launcher.onChanged(() => loadLaunchers());

// drag to reorder (edit mode)
let dragId = null;
$('#ln-list').addEventListener('dragstart', (e) => {
  const b = e.target.closest('.ln-btn'); if (!b || !lnEditing) return;
  dragId = b.dataset.id; b.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/x-launcher', dragId);
});
$('#ln-list').addEventListener('dragend', () => { dragId = null; document.querySelectorAll('.ln-btn').forEach((x) => x.classList.remove('dragging', 'drop-before')); });
$('#ln-list').addEventListener('dragover', (e) => {
  if (!dragId) return;
  e.preventDefault(); e.stopPropagation();
  document.querySelectorAll('.ln-btn').forEach((x) => x.classList.remove('drop-before'));
  e.target.closest('.ln-btn')?.classList.add('drop-before');
});
$('#ln-list').addEventListener('drop', async (e) => {
  if (!dragId) return;
  e.preventDefault(); e.stopPropagation();
  const target = e.target.closest('.ln-btn');
  const ids = launchers.map((l) => l.id).filter((x) => x !== dragId);
  const at = target ? ids.indexOf(target.dataset.id) : ids.length;
  ids.splice(at < 0 ? ids.length : at, 0, dragId);
  dragId = null;
  await hx.launcher.reorder(ids);
  loadLaunchers();
});

const modal = $('#ln-modal');
let editingId = null;
function openLauncherModal(item) {
  editingId = item?.id || null;
  pop.hidden = true;
  $('#ln-modal-title').textContent = item ? '// EDYTUJ SKRÓT' : '// NOWY SKRÓT';
  $('#ln-name').value = item?.name || '';
  $('#ln-path').value = item?.path || '';
  $('#ln-args').value = item?.args || '';
  $('#ln-delete').hidden = !item;
  modal.hidden = false;
  (item ? $('#ln-name') : $('#ln-path')).focus();
}
function closeModal() { modal.hidden = true; }
const baseName = (p) => (p.split(/[\\/]/).pop() || '').replace(/\.(exe|lnk|bat|cmd|url|msc)$/i, '');
$('#ln-add').onclick = () => openLauncherModal(null);
$('#ln-cancel').onclick = closeModal;
$('#ln-delete').onclick = async () => { const id = editingId; closeModal(); await deleteLauncher(id); };
modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
$('#ln-browse').onclick = async () => {
  const p = await hx.launcher.pick();
  if (!p) return;
  $('#ln-path').value = p;
  if (!$('#ln-name').value.trim()) $('#ln-name').value = baseName(p);
};
$('#ln-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await hx.launcher.save({ id: editingId, name: $('#ln-name').value.trim(), path: $('#ln-path').value.trim(), args: $('#ln-args').value.trim() });
  if (r?.error) { setCmd('błąd: ' + r.error); return; }
  closeModal();
  loadLaunchers();
});
// drag & drop .exe / .lnk from Explorer onto the bar
const bar = $('#launcher');
bar.addEventListener('dragover', (e) => { if (dragId) return; e.preventDefault(); bar.classList.add('drop'); });
bar.addEventListener('dragleave', () => bar.classList.remove('drop'));
bar.addEventListener('drop', async (e) => {
  if (dragId) return;
  e.preventDefault(); bar.classList.remove('drop');
  for (const f of e.dataTransfer.files) {
    const p = hx.launcher.pathForFile(f);
    if (p) await hx.launcher.save({ name: baseName(p), path: p, args: '' });
  }
  loadLaunchers();
});
loadLaunchers();
window.reloadLaunchers = loadLaunchers;

// ============================================================ icons (weather)
const ICON = {
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="#ffb43d" stroke-width="1.6" stroke-linecap="round" role="img" aria-label="słonecznie"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="#b9a3ff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="bezchmurnie"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  partly: '<svg viewBox="0 0 24 24" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="częściowe zachmurzenie"><path stroke="#ffb43d" d="M8 3v1.5M3.5 8H2M4.8 4.8l1 1M12.5 5.8l-1 1"/><path stroke="#ffb43d" d="M5.5 10.5a3.5 3.5 0 0 1 6.4-2"/><path stroke="#a9b8b2" d="M9 20h8a3.5 3.5 0 0 0 .5-7 5 5 0 0 0-9.6 1.2A3 3 0 0 0 9 20z"/></svg>',
  cloud: '<svg viewBox="0 0 24 24" fill="none" stroke="#a9b8b2" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="pochmurno"><path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 11.3 3.5 3.5 0 0 0 7 18z"/></svg>',
  fog: '<svg viewBox="0 0 24 24" fill="none" stroke="#a9b8b2" stroke-width="1.6" stroke-linecap="round" role="img" aria-label="mgła"><path d="M4 9h16M3 13h18M5 17h14"/></svg>',
  rain: '<svg viewBox="0 0 24 24" fill="none" stroke="#34e0e8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="deszcz"><path d="M7 15h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 8.3 3.5 3.5 0 0 0 7 15z"/><path d="M9 18l-1 3M13 18l-1 3M17 18l-1 3"/></svg>',
  snow: '<svg viewBox="0 0 24 24" fill="none" stroke="#e9fff4" stroke-width="1.6" stroke-linecap="round" role="img" aria-label="śnieg"><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/></svg>',
  storm: '<svg viewBox="0 0 24 24" fill="none" stroke="#ffb43d" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="burza"><path d="M7 15h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 8.3 3.5 3.5 0 0 0 7 15z"/><path d="M12 15l-2 4h4l-2 4"/></svg>'
};
function wmo(code, isDay = 1) {
  const c = Number(code);
  if (c === 0) return { icon: isDay ? 'sun' : 'moon', txt: 'bezchmurnie' };
  if (c === 1) return { icon: isDay ? 'sun' : 'moon', txt: 'przeważnie pogodnie' };
  if (c === 2) return { icon: 'partly', txt: 'częściowe zachmurzenie' };
  if (c === 3) return { icon: 'cloud', txt: 'pochmurno' };
  if (c === 45 || c === 48) return { icon: 'fog', txt: 'mgła' };
  if (c >= 51 && c <= 57) return { icon: 'rain', txt: 'mżawka' };
  if (c >= 61 && c <= 67) return { icon: 'rain', txt: c >= 66 ? 'marznący deszcz' : 'deszcz' };
  if (c >= 71 && c <= 77) return { icon: 'snow', txt: 'śnieg' };
  if (c >= 80 && c <= 82) return { icon: 'rain', txt: 'przelotne opady' };
  if (c === 85 || c === 86) return { icon: 'snow', txt: 'przelotny śnieg' };
  if (c >= 95) return { icon: 'storm', txt: 'burza' };
  return { icon: 'cloud', txt: '—' };
}
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const SHORT = ['ND', 'PN', 'WT', 'ŚR', 'CZ', 'PT', 'SB'];

// ============================================================ weather
async function loadWeather() {
  const btn = $('#w-refresh'); btn.classList.add('spin');
  try {
    const { city, lat, lon, data } = await hx.weather();
    const c = data.current;
    const w = wmo(c.weather_code, c.is_day);
    $('#w-loc').textContent = `${city.toUpperCase()} ${lat.toFixed(2)}N ${lon.toFixed(2)}E`;
    $('#w-icon').innerHTML = ICON[w.icon];
    $('#w-temp').textContent = Math.round(c.temperature_2m);
    $('#w-desc').textContent = w.txt;
    $('#w-feel').textContent = `odczuwalna ${Math.round(c.apparent_temperature)}°`;
    const d = data.daily;
    const hhmm = (iso) => (iso || '').slice(11, 16);
    $('#w-details').innerHTML = [
      ['wiatr', `${Math.round(c.wind_speed_10m)} km/h ${DIRS[Math.round(c.wind_direction_10m / 45) % 8]}`],
      ['wilgotność', `${c.relative_humidity_2m}%`],
      ['ciśnienie', `${Math.round(c.surface_pressure)} hPa`],
      ['opady', `${c.precipitation} mm`],
      ['wschód', hhmm(d.sunrise[0])],
      ['zachód', hhmm(d.sunset[0])]
    ].map(([k, v]) => `<div><span>${k}</span><span>${esc(v)}</span></div>`).join('');

    const h = data.hourly;
    const nowIdx = Math.max(0, h.time.findIndex((t) => new Date(t) >= new Date(Date.now() - 3600e3)));
    const hours = [];
    for (let i = nowIdx + 1; hours.length < 6 && i < h.time.length; i += 2) {
      hours.push(`<div><span class="t">${hhmm(h.time[i])}</span><span class="v">${Math.round(h.temperature_2m[i])}°</span><span class="p">${h.precipitation_probability[i] ?? 0}%</span></div>`);
    }
    $('#w-hours').innerHTML = hours.join('');

    const MIN = Math.min(...d.temperature_2m_min) - 1;
    const MAX = Math.max(...d.temperature_2m_max) + 1;
    const span = MAX - MIN || 1;
    $('#w-days').innerHTML = d.time.map((t, i) => {
      const dt = new Date(t + 'T12:00:00');
      const lo = Math.round(d.temperature_2m_min[i]); const hi = Math.round(d.temperature_2m_max[i]);
      const left = ((d.temperature_2m_min[i] - MIN) / span) * 100;
      const width = Math.max(3, ((d.temperature_2m_max[i] - d.temperature_2m_min[i]) / span) * 100);
      const label = i === 0 ? 'DZIŚ' : `${SHORT[dt.getDay()]} ${pad(dt.getDate())}`;
      return `<div class="day${i === 0 ? ' today' : ''}"><span class="dn">${label}</span><span>${ICON[wmo(d.weather_code[i]).icon]}</span><span class="lo">${lo}°</span><div class="tbar"><i class="${hi > 8 ? 'warm' : ''}" style="left:${left}%;width:${width}%"></i></div><span class="hi">${hi}°</span><span class="pp">${d.precipitation_probability_max[i] ?? 0}%</span></div>`;
    }).join('');
  } catch (e) {
    $('#w-desc').textContent = 'błąd pobierania pogody';
    setTimeout(loadWeather, 60_000);
  } finally { btn.classList.remove('spin'); }
}
$('#w-refresh').onclick = loadWeather;
loadWeather();
setInterval(loadWeather, 15 * 60_000);
window.h3xReloadWeather = loadWeather;

// ============================================================ network
let ipData = null;
async function loadIp() {
  const btn = $('#n-refresh'); btn.classList.add('spin');
  try {
    ipData = await hx.ip();
    $('#n-ip').textContent = ipData.ipv4 || 'brak połączenia';
    $('#st-ip').textContent = ipData.ipv4 || '—';
    const lan4 = ipData.local.find((a) => a.family === 'IPv4' || a.family === 4);
    $('#n-iface').textContent = lan4 ? lan4.iface : '—';
    const rows = [
      ['lokalne', lan4 ? lan4.address : '—'],
      ['IPv6', ipData.ipv6 || 'brak'],
      ['ISP', ipData.isp || '—'],
      ['geo', [ipData.city, ipData.country].filter(Boolean).join(', ') || '—']
    ];
    $('#n-details').innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><span title="${esc(v)}">${esc(v)}</span></div>`).join('');
  } catch {
    $('#n-ip').textContent = 'błąd';
  } finally { btn.classList.remove('spin'); }
}
$('#n-refresh').onclick = loadIp;
$('#n-copy').onclick = async () => {
  if (!ipData?.ipv4) return;
  await navigator.clipboard.writeText(ipData.ipv4);
  $('#n-copy').textContent = 'OK ✓';
  setTimeout(() => { $('#n-copy').textContent = 'KOPIUJ'; }, 1500);
};
loadIp();
setInterval(loadIp, 10 * 60_000);

// ============================================================ speedtest
let speedRunning = false;
const setBar = (id, pct) => { $(id).style.width = Math.max(0, Math.min(100, pct)) + '%'; };
const scaleMax = (v) => (v > 1000 ? 2500 : v > 500 ? 1000 : v > 100 ? 500 : 100);
function renderSpeed(p) {
  if (p.ping != null) { $('#sp-ping').textContent = p.ping; $('#st-ping').textContent = p.ping + ' ms'; setBar('#sp-b-ping', 100 - Math.min(100, p.ping)); }
  if (p.down != null) { $('#sp-down').textContent = p.down.toFixed(1); setBar('#sp-b-down', (p.down / scaleMax(p.down)) * 100); }
  if (p.up != null) { $('#sp-up').textContent = p.up.toFixed(1); setBar('#sp-b-up', (p.up / scaleMax(p.up)) * 100); }
  const note = $('#sp-note');
  const phaseTxt = { ping: 'pomiar opóźnienia…', down: 'pobieranie…', up: 'wysyłanie…' };
  if (phaseTxt[p.phase]) { note.textContent = '> ' + phaseTxt[p.phase]; setCmd('speedtest --server cloudflare --' + p.phase); }
  if (p.phase === 'done') {
    const d = new Date(p.at);
    note.textContent = `> ${pad(d.getHours())}:${pad(d.getMinutes())} · jitter ${p.jitter} ms · Cloudflare${p.server ? ' ' + p.server : ''}`;
    setCmd(`speedtest: ↓ ${p.down.toFixed(1)} Mb/s  ↑ ${p.up.toFixed(1)} Mb/s  ping ${p.ping} ms`);
  }
  if (p.phase === 'error') { note.textContent = '> błąd: ' + p.error; setCmd('speedtest: ' + p.error); }
  if (p.phase === 'done' || p.phase === 'error') setSpeedRunning(false);
}
function setSpeedRunning(on) {
  speedRunning = on;
  const b = $('#sp-btn');
  b.classList.toggle('running', on);
  b.textContent = on ? '■ PRZERWIJ' : '▶ SPEEDTEST';
}
function startSpeed() {
  if (speedRunning) { hx.speed.cancel(); return; }
  ['#sp-ping', '#sp-down', '#sp-up'].forEach((s) => { $(s).textContent = '--'; });
  ['#sp-b-ping', '#sp-b-down', '#sp-b-up'].forEach((s) => setBar(s, 0));
  setSpeedRunning(true);
  hx.speed.start();
}
$('#sp-btn').onclick = startSpeed;
hx.speed.onProgress(renderSpeed);
hx.speed.onTrigger(() => { if (!speedRunning) startSpeed(); });

// ============================================================ RSS
const CATS = [['ALL', 'WSZYSTKO'], ['PL', 'POLSKA'], ['WORLD', 'ŚWIAT'], ['TECH', 'TECH'], ['SPACE', 'KOSMOS'], ['CYBER', 'CYBER']];
const CAT_LABEL = Object.fromEntries(CATS);
let rss = { items: [], errors: [], fetchedAt: 0, refreshMinutes: 5 };
let rssCat = store.get('rssCat', 'ALL');

function ago(ts) {
  if (!ts) return '';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'teraz';
  if (m < 60) return m + ' min';
  const h = Math.round(m / 60);
  if (h < 24) return h + ' h';
  return Math.round(h / 24) + ' d';
}
function renderRss() {
  const counts = { ALL: rss.items.length };
  rss.items.forEach((i) => { counts[i.cat] = (counts[i.cat] || 0) + 1; });
  $('#r-cats').innerHTML = CATS.map(([k, l]) =>
    `<button type="button" class="cat t-${k}${k === rssCat ? ' on' : ''}" data-cat="${k}"><span>${l}</span><span class="n">${counts[k] || 0}</span></button>`).join('');
  const list = rssCat === 'ALL' ? rss.items : rss.items.filter((i) => i.cat === rssCat);
  const feed = $('#r-feed');
  const keep = feed.scrollTop;
  if (!list.length) {
    feed.innerHTML = `<div class="empty">${rss.fetchedAt ? 'brak wpisów w tej kategorii' : 'pobieranie kanałów…'}</div>`;
  } else {
    feed.innerHTML = list.slice(0, 200).map((i, n) =>
      `<button type="button" class="item" data-i="${n}" title="${esc(i.summary)}">
        <span class="meta"><span class="tag t-${i.cat}">[${CAT_LABEL[i.cat] || i.cat}]</span><span class="src">${esc(i.src)}</span><span class="ago">${ago(i.ts)}</span>${i.isNew ? '<span class="new">●NEW</span>' : ''}</span>
        <span class="ti">${esc(i.title)}</span>
      </button>`).join('');
  }
  feed.scrollTop = keep;
  feed._list = list;
  const newCount = rss.items.filter((i) => i.isNew).length;
  $('#st-rss').textContent = newCount ? `${newCount} nowych` : `${rss.items.length} wpisów`;
  $('#r-count').textContent = `${list.length} wpisów`;
  const errs = rss.errors || [];
  const e = $('#r-errors');
  e.textContent = errs.length ? `⚠ ${errs.length} niedostępne` : '';
  e.title = errs.map((x) => `${x.name}: ${x.error}`).join('\n');
  renderRssSync();
}
function renderRssSync() {
  if (!rss.fetchedAt) return;
  const d = new Date(rss.fetchedAt);
  const next = rss.fetchedAt + (rss.refreshMinutes || 5) * 60000 - Date.now();
  const s = Math.max(0, Math.round(next / 1000));
  const el = $('#r-sync');
  el.textContent = `${pad(d.getHours())}:${pad(d.getMinutes())} · next ${Math.floor(s / 60)}:${pad(s % 60)}`;
  el.title = `ostatnia synchronizacja ${pad(d.getHours())}:${pad(d.getMinutes())}, ${rss.feedCount || 0} źródeł, odświeżanie co ${rss.refreshMinutes || 5} min`;
}
$('#r-cats').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cat]'); if (!b) return;
  rssCat = b.dataset.cat; store.set('rssCat', rssCat);
  renderRss(); $('#r-feed').scrollTop = 0;
});
$('#r-feed').addEventListener('click', (e) => {
  const b = e.target.closest('.item'); if (!b) return;
  const it = $('#r-feed')._list[Number(b.dataset.i)];
  if (it?.link) { hx.openExternal(it.link); setCmd('start ' + it.link); }
});
hx.rss.onUpdate((data) => { rss = data; renderRss(); });
hx.rss.onStatus((s) => { $('#r-refresh').classList.toggle('spin', !!s.loading); if (s.loading) setCmd('rss-fetch --all'); });
$('#r-refresh').onclick = () => hx.rss.get(true);
$('#r-edit').onclick = () => hx.rss.editFeeds();
hx.rss.get(false).then((d) => { if (d) { rss = d; renderRss(); } });
setInterval(renderRssSync, 1000);
setInterval(() => { if (rss.items.length) renderRss(); }, 60_000);
renderRss();

// ============================================================ notes + WYSIWYG editor
let notes = [];
let selected = store.get('selectedNote', null);
let dirty = false;
let lastLoaded = '';
let loadingNote = false;

const editor = new ToastEditor({
  el: $('#ed-host'),
  height: '100%',
  initialEditType: store.get('edMode', 'wysiwyg'),
  previewStyle: 'tab',
  theme: 'dark',
  language: 'pl-PL',
  usageStatistics: false,
  hideModeSwitch: true,
  autofocus: false,
  placeholder: 'Pisz tutaj…',
  // same as the built-in sanitizer, but also lets local note images (h3x-note:) through
  customHTMLSanitizer: (html) => DOMPurify.sanitize(html, {
    ADD_ATTR: ['rel', 'target', 'contenteditable'],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel|h3x-note|data):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i
  }),
  toolbarItems: [
    ['heading', 'bold', 'italic', 'strike'],
    ['hr', 'quote'],
    ['ul', 'ol', 'task', 'indent', 'outdent'],
    ['table', 'image', 'link'],
    ['code', 'codeblock']
  ],
  events: { change: () => onEditorChange() },
  hooks: {
    // Ctrl+V of a screenshot, dropping an image file, or the image button
    addImageBlobHook: async (blob, callback) => {
      const n = current();
      if (!n) { setCmd('najpierw otwórz notatkę'); return; }
      try {
        const r = await hx.notes.saveImage(n.id, new Uint8Array(await blob.arrayBuffer()), blob.type || 'image/png');
        if (r.error) { setCmd('obrazek: ' + r.error); return; }
        callback(NOTE_URL + encodeURI(r.rel), (blob.name || r.name).replace(/\.[a-z]+$/i, ''));
        setCmd(`zapisano obrazek → ${r.rel}`);
      } catch (e) { setCmd('obrazek: ' + e.message); }
    }
  }
});

function titleOf(body) {
  const first = (body || '').split('\n').find((l) => l.trim()) || '';
  return first.replace(/^#+\s*/, '').replace(/[*_`~]/g, '').trim() || 'bez tytułu';
}
function tagOf(body) {
  const m = (body || '').match(/(^|\s)#([\p{L}\d_-]+)/u);
  return m ? '#' + m[2] : '';
}
const dateOf = (ms) => { const d = new Date(ms); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`; };
const current = () => notes.find((n) => n.id === selected);

let notesCollapsed = new Set(JSON.parse(store.get('notesCollapsed', '[]')));
const noteDir = (id) => (id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '');
function noteRow(n, showFolder) {
  const on = n.id === selected;
  return `<button type="button" class="note${on ? ' on' : ''}${n.folder ? ' nested' : ''}" data-id="${esc(n.id)}" title="${esc(n.id)}">
    <span class="r1"><span>${on ? '▶' : '·'}</span><span class="tt">${esc(titleOf(n.body))}</span></span>
    <span class="r2"><span class="trunc">${esc(showFolder && n.folder ? n.folder + ' · ' : '')}${esc(tagOf(n.body))}</span><span>${dateOf(n.mtime)}</span></span>
  </button>`;
}
function renderList() {
  const q = $('#nt-q').value.trim().toLowerCase();
  const list = notes.filter((n) => !q || n.body.toLowerCase().includes(q) || n.id.toLowerCase().includes(q));
  let html = '';
  if (q || !notes.some((n) => n.folder)) {
    html = list.map((n) => noteRow(n, true)).join('');
  } else {
    const groups = new Map();
    for (const n of list) { if (!groups.has(n.folder)) groups.set(n.folder, []); groups.get(n.folder).push(n); }
    const folders = [...groups.keys()].sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b, 'pl')));
    html = folders.map((f) => {
      const items = groups.get(f);
      if (f === '') return items.map((n) => noteRow(n, false)).join('');
      const col = notesCollapsed.has(f) && !items.some((n) => n.id === selected);
      const depth = f.split('/').length - 1;
      return `<button type="button" class="fold nfold" data-nfold="${esc(f)}" aria-expanded="${!col}" style="padding-left:${10 + depth * 10}px">${col ? '▸' : '▾'} ${esc(f.split('/').pop().toUpperCase())}<span class="n">${items.length}</span></button>` +
        (col ? '' : items.map((n) => noteRow(n, false)).join(''));
    }).join('');
  }
  $('#nt-list').innerHTML = html || '<div class="empty">brak wyników</div>';
  $('#nt-count').textContent = `${list.length} / ${notes.length} notatek`;
}
function renderStats(md) {
  const words = md.trim() ? md.trim().split(/\s+/).length : 0;
  $('#ed-stats').textContent = `${md.split('\n').length} l. · ${words} sł.`;
}
// relative image paths in notes <-> h3x-note:// URLs the editor can display
const NOTE_URL = 'h3x-note://n/';
function joinRel(dir, rel) {
  const parts = (dir ? dir.split('/') : []);
  for (const seg of rel.split('/')) { if (seg === '..') parts.pop(); else if (seg && seg !== '.') parts.push(seg); }
  return parts.join('/');
}
function relFrom(dir, target) {
  const a = dir ? dir.split('/') : []; const b = target.split('/');
  let i = 0; while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...Array(a.length - i).fill('..'), ...b.slice(i)].join('/');
}
const isExternal = (u) => /^[a-z][a-z0-9+.-]*:/i.test(u) || u.startsWith('#') || u.startsWith('//');
function toEditor(body, id) {
  const dir = noteDir(id);
  return body.replace(/(!\[[^\]]*\]\()(<?)([^)\s>]+)(>?)((?:\s+"[^"]*")?\))/g, (all, pre, lt, url, gt, post) => {
    if (isExternal(url)) return all;
    let dec; try { dec = decodeURI(url); } catch { dec = url; }
    return pre + NOTE_URL + encodeURI(joinRel(dir, dec)) + post;
  });
}
function fromEditor(md, id) {
  const dir = noteDir(id);
  return md.replace(/h3x-note:\/\/n\/([^)\s"]+)/g, (all, p) => {
    let dec; try { dec = decodeURI(p); } catch { dec = p; }
    return encodeURI(relFrom(dir, dec));
  });
}
function loadIntoEditor() {
  const n = current();
  loadingNote = true;
  editor.setMarkdown(n ? toEditor(n.body, n.id) : '', false);
  lastLoaded = n ? fromEditor(editor.getMarkdown(), n.id) : '';
  dirty = false;
  setTimeout(() => { loadingNote = false; }, 0);
  $('#ed-save').textContent = '';
  $('#ed-file').textContent = n ? '~/notes/' + n.id : '—';
  $('#ed-file').title = n ? n.id : '';
  renderStats(lastLoaded);
  setCmd(n ? `nvim ~/notes/${n.id}` : 'ls ~/notes');
}
function onEditorChange() {
  const n = current(); if (!n || loadingNote) return;
  const md = fromEditor(editor.getMarkdown(), n.id);
  if (md === lastLoaded) return; // nothing really changed (e.g. mode switch)
  n.body = md; dirty = true;
  $('#ed-save').textContent = '○ zapisywanie…';
  renderStats(md);
  saveSoon();
  const el = $('#nt-list .note.on .tt');
  if (el) el.textContent = titleOf(md);
}

async function saveNow() {
  const n = current();
  if (!n || !dirty) return;
  dirty = false;
  const body = n.body;
  const oldId = n.id;
  try {
    const res = await hx.notes.save(oldId, body);
    n.mtime = res.mtime;
    if (res.id !== oldId) {
      n.id = res.id;
      if (selected === oldId) selected = res.id;
      store.set('selectedNote', selected);
      $('#ed-file').textContent = '~/notes/' + n.id;
    }
    lastLoaded = body;
    const t = new Date();
    $('#ed-save').textContent = `● zapisano ${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`;
    notes.sort((a, b) => b.mtime - a.mtime);
    renderList();
  } catch (e) {
    dirty = true;
    $('#ed-save').textContent = '✕ błąd zapisu';
    $('#ed-save').title = e.message;
  }
}
const saveSoon = debounce(saveNow, 700);

async function selectNote(id) {
  await saveSoon.flush();
  selected = id;
  store.set('selectedNote', id);
  renderList(); loadIntoEditor();
}
$('#nt-list').addEventListener('click', (e) => {
  const f = e.target.closest('[data-nfold]');
  if (f) {
    const k = f.dataset.nfold;
    notesCollapsed.has(k) ? notesCollapsed.delete(k) : notesCollapsed.add(k);
    store.set('notesCollapsed', JSON.stringify([...notesCollapsed]));
    return renderList();
  }
  const b = e.target.closest('.note'); if (b) selectNote(b.dataset.id);
});
$('#nt-q').addEventListener('input', renderList);

async function newNote() {
  await saveSoon.flush();
  const n = await hx.notes.create(current()?.folder || '');
  notes.unshift(n);
  $('#nt-q').value = '';
  selected = n.id;
  store.set('selectedNote', selected);
  renderList(); loadIntoEditor();
  editor.focus();
  editor.moveCursorToEnd();
}
$('#nt-new').onclick = newNote;
$('#nt-dir').onclick = () => hx.notes.openDir();
$('#ed-del').onclick = async () => {
  const n = current(); if (!n) return;
  if (!await h3xConfirm(`Przenieść notatkę „${titleOf(n.body)}” do kosza?`)) return;
  dirty = false;
  await hx.notes.remove(n.id);
  notes = notes.filter((x) => x !== n);
  if (!notes.length) notes = await hx.notes.list();
  selected = notes[0]?.id;
  renderList(); loadIntoEditor();
};

// editor mode + font size
function setEdMode(m) {
  editor.changeMode(m, true);
  store.set('edMode', m);
  $('#ed-wys').classList.toggle('on', m === 'wysiwyg');
  $('#ed-md').classList.toggle('on', m === 'markdown');
}
$('#ed-wys').onclick = () => setEdMode('wysiwyg');
$('#ed-md').onclick = () => setEdMode('markdown');
let edFs = Number(store.get('edFs', 15));
function applyFs() {
  document.documentElement.style.setProperty('--ed-fs', edFs + 'px');
  store.set('edFs', String(edFs));
}
$('#ed-fs-up').onclick = () => { edFs = Math.min(26, edFs + 1); applyFs(); };
$('#ed-fs-down').onclick = () => { edFs = Math.max(11, edFs - 1); applyFs(); };
applyFs();
setEdMode(store.get('edMode', 'wysiwyg'));

// links inside notes open in the browser (Ctrl+klik in WYSIWYG, normal click in preview)
// links to other notes (relative .md) open that note; everything else goes to the browser
$('#ed-host').addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a) return;
  const inPreview = !!e.target.closest('.toastui-editor-md-preview');
  if (!inPreview && !e.ctrlKey) return;
  e.preventDefault();
  const raw = a.getAttribute('href') || '';
  if (!isExternal(raw) && /\.md(#.*)?$/i.test(raw)) {
    let rel; try { rel = decodeURI(raw.replace(/#.*$/, '')); } catch { rel = raw; }
    const target = joinRel(noteDir(current()?.id || ''), rel);
    if (notes.some((n) => n.id === target)) { selectNote(target); return; }
    setCmd('nie znaleziono notatki: ' + target);
    return;
  }
  hx.openExternal(a.href);
});
$('#nt-import').onclick = async () => {
  setCmd('import notatek…');
  const r = await hx.notes.importNotes();
  if (r?.canceled) return;
  if (r?.error) { setCmd('import: ' + r.error); await h3xAlert(r.error); return; }
  setCmd(`import ${r.kind}: ${r.notes} notatek, ${r.files} załączników, ${r.links} linków → ${r.folder}/`);
  notesCollapsed.delete(r.folder); store.set('notesCollapsed', JSON.stringify([...notesCollapsed]));
  await loadNotes();
  await h3xAlert(`Zaimportowano z ${r.kind}:\n• ${r.notes} notatek\n• ${r.files} załączników (obrazki itp.)\n• ${r.links} przekonwertowanych linków\n\nFolder: ${r.folder}`);
};

window.h3xReloadNotes = () => loadNotes();
async function loadNotes() {
  notes = await hx.notes.list();
  if (!notes.find((n) => n.id === selected)) selected = notes[0]?.id;
  renderList(); loadIntoEditor();
}

// ============================================================ shortcuts
document.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  // view switching works everywhere, also inside a terminal
  if (e.ctrlKey && !e.shiftKey && !e.altKey && ['1', '2', '3', '4'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); window.setView?.({ 1: 'dash', 2: 'ssh', 3: 'term', 4: 'cyber' }[e.key]); return; }
  // everything else belongs to the terminal when it has focus
  if (e.target.closest?.('.xterm') || e.target.closest?.('.modal-bg') || e.target.closest?.('.sftp') || e.target.closest?.('.cyberv')) { if (e.key === 'Escape' && e.target.closest?.('.modal-bg')) { /* handled by dialogs */ } return; }
  if (e.key === 'Escape') { closePop(); if (!modal.hidden) closeModal(); else if (lnEditing) setLnEditing(false); return; }
  if (e.altKey && !e.ctrlKey && /^[1-9]$/.test(e.key)) {
    const l = launchers[Number(e.key) - 1];
    if (l) { e.preventDefault(); runLauncher(l.id); }
    return;
  }
  if (!e.ctrlKey) { if (e.key === 'F5') { e.preventDefault(); hx.rss.get(true); loadWeather(); loadIp(); } return; }
  if (k === 's') { e.preventDefault(); saveSoon.flush(); }
  else if (k === 'n') { e.preventDefault(); newNote(); }
  else if (k === 'm') { e.preventDefault(); setEdMode(editor.isWysiwygMode() ? 'markdown' : 'wysiwyg'); }
  else if (k === 't') { e.preventDefault(); startSpeed(); }
  else if (k === '=' || k === '+') { e.preventDefault(); setZoom(zoom + 0.05); }
  else if (k === '-') { e.preventDefault(); setZoom(zoom - 0.05); }
  else if (k === '0') { e.preventDefault(); setZoom(1); }
}, true);
window.addEventListener('beforeunload', () => { saveSoon.flush(); });
window.addEventListener('blur', () => { saveSoon.flush(); });

loadNotes();
