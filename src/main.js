'use strict';
const { app, BrowserWindow, ipcMain, Tray, Menu, shell, net, nativeImage, screen, dialog, globalShortcut } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { XMLParser } = require('fast-xml-parser');

// ---------------------------------------------------------------- basics
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

const USER_DIR = app.getPath('userData');
const SETTINGS_FILE = path.join(USER_DIR, 'settings.json');
const FEEDS_FILE = path.join(USER_DIR, 'feeds.json');

const DEFAULT_SETTINGS = {
  autostart: true,
  startHidden: false,
  closeToTray: true,
  notesDir: path.join(app.getPath('documents'), 'H3XDE5K', 'notes'),
  city: { name: 'Wrocław', lat: 51.11, lon: 17.03 },
  bounds: null,
  zoom: null,
  theme: 'matrix',
  launchers: null,
  quake: { enabled: true, hotkey: 'Control+`', height: 0.6, hideOnBlur: false }
};

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

let settings = { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_FILE, {}) };
function saveSettings() { writeJson(SETTINGS_FILE, settings); }

function loadFeedsConfig() {
  if (!fs.existsSync(FEEDS_FILE)) {
    fs.mkdirSync(USER_DIR, { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'feeds.default.json'), FEEDS_FILE);
  }
  const cfg = readJson(FEEDS_FILE, null) || readJson(path.join(__dirname, 'feeds.default.json'), { feeds: [] });
  cfg.refreshMinutes = Math.max(1, Number(cfg.refreshMinutes) || 5);
  return cfg;
}

let win = null;
let tray = null;
let quitting = false;

// ---------------------------------------------------------------- autostart
function exePath() {
  // portable build extracts itself to %TEMP% — register the real .exe instead
  return process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
}
function applyAutostart() {
  if (!app.isPackaged || process.platform !== 'win32') return;
  app.setLoginItemSettings({
    openAtLogin: !!settings.autostart,
    path: exePath(),
    args: ['--autostart']
  });
}

// ---------------------------------------------------------------- window
function createWindow() {
  const b = settings.bounds;
  const area = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: b?.width || Math.min(1680, area.width),
    height: b?.height || Math.min(1040, area.height),
    x: b?.x, y: b?.y,
    minWidth: 1100, minHeight: 680,
    frame: false,
    backgroundColor: '#05070a',
    show: false,
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    title: 'H3XDE5K',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });
  if (b?.maximized) win.maximize();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(currentZoom()));
  // Ctrl + mouse wheel zoom
  win.webContents.on('zoom-changed', (_e, dir) => setZoom(currentZoom() + (dir === 'in' ? 0.05 : -0.05)));

  const launchedByAutostart = process.argv.includes('--autostart');
  win.once('ready-to-show', () => {
    if (!(launchedByAutostart && settings.startHidden)) win.show();
  });

  const rememberBounds = () => {
    if (!win || win.isMinimized() || quake.active) return;
    settings.bounds = { ...(win.isMaximized() ? (settings.bounds || {}) : win.getBounds()), maximized: win.isMaximized() };
    saveSettings();
  };
  win.on('resize', debounce(rememberBounds, 500));
  win.on('move', debounce(rememberBounds, 500));
  win.on('maximize', () => send('win:state', { maximized: true }));
  win.on('unmaximize', () => send('win:state', { maximized: false }));

  win.on('blur', () => { if (quake.active && quakeCfg().hideOnBlur && !quake.anim) quakeHide(); });
  win.on('close', (e) => {
    if (!quitting && settings.closeToTray) { e.preventDefault(); win.hide(); }
  });

  // links never open inside the app
  win.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

// ---------------------------------------------------------------- Quake drop-down (global hotkey)
const quake = { active: false, normal: null, wasMax: false, anim: null };
function quakeCfg() { return { ...DEFAULT_SETTINGS.quake, ...(settings.quake || {}) }; }
function animateY(from, to, done) {
  clearInterval(quake.anim);
  const b = win.getBounds(); const steps = 8; let i = 0;
  quake.anim = setInterval(() => {
    i++;
    const t = 1 - Math.pow(1 - i / steps, 3);
    win.setBounds({ ...b, y: Math.round(from + (to - from) * t) });
    if (i >= steps) { clearInterval(quake.anim); quake.anim = null; done?.(); }
  }, 12);
}
function quakeShow() {
  const cfg = quakeCfg();
  const disp = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const wa = disp.workArea;
  if (!quake.active) {
    quake.wasMax = win.isMaximized();
    quake.normal = win.isVisible() && !win.isMinimized() ? win.getBounds() : (settings.bounds || null);
    if (quake.wasMax) win.unmaximize();
  }
  quake.active = true;
  const h = Math.round(wa.height * Math.max(0.3, Math.min(1, cfg.height)));
  if (win.isMinimized()) win.restore();
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setBounds({ x: wa.x, y: wa.y - h, width: wa.width, height: h });
  win.show(); win.focus();
  send('quake:state', true);
  animateY(wa.y - h, wa.y);
}
function quakeHide() {
  const b = win.getBounds();
  animateY(b.y, b.y - b.height, () => {
    win.hide();
    win.setAlwaysOnTop(false);
    // next normal show restores the regular window
    if (quake.normal) win.setBounds(quake.normal);
    if (quake.wasMax) win.maximize();
    quake.active = false;
    send('quake:state', false);
  });
}
function quakeToggle() {
  if (!win) return;
  if (quake.active && win.isVisible() && win.isFocused()) quakeHide();
  else if (quake.active && win.isVisible()) win.focus();
  else quakeShow();
}
function registerQuake() {
  globalShortcut.unregisterAll();
  const cfg = quakeCfg();
  if (!cfg.enabled || !cfg.hotkey) return { ok: true, registered: false };
  try {
    const ok = globalShortcut.register(cfg.hotkey, quakeToggle);
    return ok ? { ok: true, registered: true } : { error: 'Skrót jest zajęty przez inny program' };
  } catch (e) { return { error: 'Nieprawidłowy skrót: ' + e.message }; }
}
function leaveQuake() {
  if (!quake.active) return;
  clearInterval(quake.anim);
  win.setAlwaysOnTop(false);
  if (quake.normal) win.setBounds(quake.normal);
  if (quake.wasMax) win.maximize();
  quake.active = false;
  send('quake:state', false);
}

function showWindow() {
  if (!win) return;
  leaveQuake();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'tray.png')));
  tray.setToolTip('H3XDE5K // niezbędnik');
  tray.on('click', showWindow);
  rebuildTrayMenu();
}
function rebuildTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Pokaż H3XDE5K', click: showWindow },
    { type: 'separator' },
    { label: 'Odśwież RSS', click: () => refreshRss(true) },
    { label: 'Uruchom speedtest', click: () => { showWindow(); send('speed:trigger'); } },
    { type: 'separator' },
    { label: 'Uruchamiaj z systemem', type: 'checkbox', checked: !!settings.autostart, click: (i) => setAutostart(i.checked) },
    { label: 'Otwórz folder notatek', click: () => shell.openPath(ensureNotesDir()) },
    { label: 'Edytuj listę kanałów RSS', click: () => { loadFeedsConfig(); shell.openPath(FEEDS_FILE); } },
    { type: 'separator' },
    { label: 'Zakończ', click: () => { quitting = true; app.quit(); } }
  ]));
}
function setAutostart(on) {
  settings.autostart = !!on;
  saveSettings();
  applyAutostart();
  rebuildTrayMenu();
  send('settings:changed', publicSettings());
}

// ---------------------------------------------------------------- zoom
function currentZoom() {
  if (settings.zoom) return settings.zoom;
  // first run: pick a scale so the whole dashboard fits the screen
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  return Math.max(0.7, Math.min(1, Math.round(Math.min(width / 1600, height / 900) * 20) / 20));
}
function setZoom(z) {
  settings.zoom = Math.max(0.6, Math.min(1.5, Math.round(z * 100) / 100));
  saveSettings();
  win?.webContents.setZoomFactor(settings.zoom);
  send('zoom:changed', settings.zoom);
  return settings.zoom;
}

// ---------------------------------------------------------------- launcher (program shortcuts)
const env = (k) => process.env[k] || '';
function defaultLaunchers() {
  const pf = env('ProgramFiles') || 'C:\\Program Files';
  const pf86 = env('ProgramFiles(x86)') || 'C:\\Program Files (x86)';
  const local = env('LOCALAPPDATA');
  const sys = path.join(env('SystemRoot') || 'C:\\Windows', 'System32');
  const candidates = [
    ['VMware', [path.join(pf86, 'VMware', 'VMware Workstation', 'vmware.exe'), path.join(pf, 'VMware', 'VMware Workstation', 'vmware.exe'), path.join(pf86, 'VMware', 'VMware Player', 'vmplayer.exe')]],
    ['MobaXterm', [path.join(pf86, 'Mobatek', 'MobaXterm', 'MobaXterm.exe'), path.join(pf, 'Mobatek', 'MobaXterm', 'MobaXterm.exe')]],
    ['Terminal', [path.join(local, 'Microsoft', 'WindowsApps', 'wt.exe')]],
    ['PowerShell', [path.join(pf, 'PowerShell', '7', 'pwsh.exe'), path.join(sys, 'WindowsPowerShell', 'v1.0', 'powershell.exe')]],
    ['VS Code', [path.join(local, 'Programs', 'Microsoft VS Code', 'Code.exe'), path.join(pf, 'Microsoft VS Code', 'Code.exe')]],
    ['PuTTY', [path.join(pf, 'PuTTY', 'putty.exe'), path.join(pf86, 'PuTTY', 'putty.exe')]],
    ['WinSCP', [path.join(pf86, 'WinSCP', 'WinSCP.exe'), path.join(pf, 'WinSCP', 'WinSCP.exe')]],
    ['Wireshark', [path.join(pf, 'Wireshark', 'Wireshark.exe')]],
    ['VirtualBox', [path.join(pf, 'Oracle', 'VirtualBox', 'VirtualBox.exe')]],
    ['Notepad++', [path.join(pf, 'Notepad++', 'notepad++.exe'), path.join(pf86, 'Notepad++', 'notepad++.exe')]]
  ];
  const out = [];
  for (const [name, paths] of candidates) {
    const found = paths.find((p) => { try { return p && fs.existsSync(p); } catch { return false; } });
    if (found) out.push({ id: 'l' + out.length + Date.now(), name, path: found, args: '' });
  }
  out.push({ id: 'l-tm' + Date.now(), name: 'Menedżer zadań', path: path.join(sys, 'Taskmgr.exe'), args: '' });
  return out;
}
function launchers() {
  if (!Array.isArray(settings.launchers)) { settings.launchers = defaultLaunchers(); saveSettings(); }
  return settings.launchers;
}
function splitArgs(s) {
  return (String(s || '').match(/"[^"]*"|\S+/g) || []).map((a) => a.replace(/^"|"$/g, ''));
}
async function launch(id) {
  const l = launchers().find((x) => x.id === id);
  if (!l) return { error: 'nie znaleziono skrótu' };
  const target = String(l.path || '').trim();
  if (/^https?:\/\//i.test(target)) { openExternal(target); return { ok: true }; }
  if (target.startsWith('ssh-session:')) { showWindow(); send('ssh:open', target.slice(12)); return { ok: true }; }
  if (!fs.existsSync(target)) return { error: 'plik nie istnieje: ' + target };
  if (l.args && /\.(exe|bat|cmd|com)$/i.test(target)) {
    const child = spawn(target, splitArgs(l.args), { cwd: path.dirname(target), detached: true, stdio: 'ignore', windowsHide: false });
    child.on('error', () => {});
    child.unref();
    return { ok: true };
  }
  const err = await shell.openPath(target);
  return err ? { error: err } : { ok: true };
}
async function launcherIcon(p) {
  try {
    if (/^(https?|ssh-session):/i.test(p)) return null;
    const img = await app.getFileIcon(p, { size: 'normal' });
    return img.isEmpty() ? null : img.toDataURL();
  } catch { return null; }
}

// ---------------------------------------------------------------- helpers
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

async function fetchWithTimeout(url, opts = {}, ms = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await net.fetch(url, {
      ...opts,
      signal: opts.signal || ctrl.signal,
      headers: { 'User-Agent': 'H3XDE5K/1.1 (+desktop RSS reader)', ...(opts.headers || {}) }
    });
  } finally { clearTimeout(t); }
}

function openExternal(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'http:' || u.protocol === 'https:') shell.openExternal(u.toString());
  } catch { /* ignore */ }
}

// ---------------------------------------------------------------- weather (Open-Meteo, no key)
async function getWeather() {
  const { lat, lon, name } = settings.city;
  const q = new URLSearchParams({
    latitude: lat, longitude: lon, timezone: 'Europe/Warsaw', forecast_days: '7',
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,surface_pressure,is_day',
    hourly: 'temperature_2m,precipitation_probability,weather_code',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset'
  });
  const res = await fetchWithTimeout('https://api.open-meteo.com/v1/forecast?' + q.toString());
  if (!res.ok) throw new Error('Open-Meteo HTTP ' + res.status);
  const data = await res.json();
  return { city: name, lat, lon, data, fetchedAt: Date.now() };
}

// ---------------------------------------------------------------- IP
function localAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.internal) continue;
      out.push({ iface: name, family: a.family, address: a.address });
    }
  }
  return out;
}
async function getIp() {
  const result = { ipv4: null, ipv6: null, isp: null, city: null, country: null, local: localAddresses() };
  const tasks = [
    fetchWithTimeout('https://api.ipify.org?format=json', {}, 8000).then((r) => r.json()).then((j) => { result.ipv4 = j.ip; }).catch(() => {}),
    fetchWithTimeout('https://api64.ipify.org?format=json', {}, 8000).then((r) => r.json()).then((j) => { if (j.ip && j.ip.includes(':')) result.ipv6 = j.ip; }).catch(() => {}),
    fetchWithTimeout('https://ipinfo.io/json', {}, 8000).then((r) => r.json()).then((j) => {
      result.isp = j.org || null; result.city = j.city || null; result.country = j.country || null;
      if (!result.ipv4 && j.ip && !j.ip.includes(':')) result.ipv4 = j.ip;
    }).catch(() => {})
  ];
  await Promise.all(tasks);
  return result;
}

// ---------------------------------------------------------------- system stats
let lastCpu = os.cpus();
function cpuPercent() {
  const now = os.cpus();
  let idle = 0, total = 0;
  now.forEach((c, i) => {
    const p = lastCpu[i]?.times || c.times;
    const d = Object.keys(c.times).reduce((s, k) => s + (c.times[k] - p[k]), 0);
    idle += c.times.idle - p.idle; total += d;
  });
  lastCpu = now;
  return total > 0 ? Math.round((1 - idle / total) * 100) : 0;
}
setInterval(() => {
  send('sys:stats', {
    cpu: cpuPercent(),
    memUsed: os.totalmem() - os.freemem(),
    memTotal: os.totalmem(),
    online: net.isOnline(),
    host: os.hostname(),
    user: os.userInfo().username
  });
}, 2000);

// ---------------------------------------------------------------- RSS
const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', removeNSPrefix: true, htmlEntities: true, processEntities: true, trimValues: true });
const seen = new Set();
let firstRssLoad = true;
let rssCache = { items: [], errors: [], fetchedAt: 0, feedCount: 0 };
let rssTimer = null;
let rssRunning = null;

const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
function text(v) {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (typeof v === 'object') return text(v['#text'] ?? v['@_href'] ?? '');
  return '';
}
function clean(s) {
  return text(s).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}
function pickLink(l) {
  const list = arr(l);
  for (const x of list) {
    if (typeof x === 'string') return x;
    if (x && x['@_href'] && (!x['@_rel'] || x['@_rel'] === 'alternate')) return x['@_href'];
  }
  return list[0] && (list[0]['@_href'] || text(list[0])) || '';
}

function parseFeed(body, feed) {
  const doc = xml.parse(body);
  let entries = [];
  if (doc.rss?.channel) entries = arr(doc.rss.channel.item);
  else if (doc.feed) entries = arr(doc.feed.entry);
  else if (doc.RDF) entries = arr(doc.RDF.item);
  return entries.slice(0, 30).map((e) => {
    const link = pickLink(e.link) || text(e.guid);
    const dateStr = text(e.pubDate || e.published || e.updated || e.date || e.issued);
    const ts = Date.parse(dateStr) || 0;
    return {
      id: (text(e.guid) || text(e.id) || link || clean(e.title)) + '|' + feed.name,
      cat: feed.cat, src: feed.name,
      title: clean(e.title) || '(bez tytułu)',
      summary: clean(e.description || e.summary || e.content).slice(0, 260),
      link, ts
    };
  });
}

async function fetchFeed(feed) {
  const res = await fetchWithTimeout(feed.url, { headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' } }, 15000);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return parseFeed(await res.text(), feed);
}

async function refreshRss(force = false) {
  if (rssRunning) return rssRunning;
  rssRunning = (async () => {
    send('rss:status', { loading: true });
    const cfg = loadFeedsConfig();
    const feeds = (cfg.feeds || []).filter((f) => f && f.url && f.name);
    const results = await Promise.allSettled(feeds.map(fetchFeed));
    const items = []; const errors = [];
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') items.push(...r.value);
      else errors.push({ name: feeds[i].name, error: String(r.reason?.message || r.reason) });
    });
    const now = Date.now();
    const uniq = new Map();
    for (const it of items) if (!uniq.has(it.id)) uniq.set(it.id, it);
    const list = [...uniq.values()]
      .map((it) => {
        const isNew = firstRssLoad ? (it.ts && now - it.ts < 30 * 60 * 1000) : !seen.has(it.id);
        return { ...it, isNew: !!isNew };
      })
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 400);
    list.forEach((it) => seen.add(it.id));
    firstRssLoad = false;
    rssCache = { items: list, errors, fetchedAt: now, feedCount: feeds.length, refreshMinutes: cfg.refreshMinutes };
    send('rss:update', rssCache);
    send('rss:status', { loading: false });
    scheduleRss(cfg.refreshMinutes);
    return rssCache;
  })();
  try { return await rssRunning; } finally { rssRunning = null; }
}
function scheduleRss(minutes) {
  clearTimeout(rssTimer);
  rssTimer = setTimeout(() => refreshRss(), minutes * 60 * 1000);
}

// ---------------------------------------------------------------- notes (.md files)
function ensureNotesDir() {
  fs.mkdirSync(settings.notesDir, { recursive: true });
  return settings.notesDir;
}
function slug(s) {
  const map = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };
  return (s || '').toLowerCase().replace(/[ąćęłńóśźż]/g, (c) => map[c])
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'notatka';
}
function titleOf(body) {
  const first = (body || '').split('\n').find((l) => l.trim()) || '';
  return first.replace(/^#+\s*/, '').trim() || 'bez tytułu';
}
function safeNotePath(id) {
  const base = path.basename(String(id));
  if (!base.endsWith('.md')) throw new Error('Nieprawidłowa nazwa pliku');
  return path.join(ensureNotesDir(), base);
}
function uniqueName(base) {
  const dir = ensureNotesDir();
  let name = base + '.md'; let i = 2;
  while (fs.existsSync(path.join(dir, name))) name = `${base}-${i++}.md`;
  return name;
}
function listNotes() {
  const dir = ensureNotesDir();
  let files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.md'));
  if (!files.length) {
    const welcome = '# Witaj w H3XDE5K\n\n## Skróty\n- Ctrl+N — nowa notatka\n- Ctrl+S — zapisz\n- Ctrl+M — tryb WYSIWYG / Markdown\n- Alt+1..9 — uruchom skrót z paska\n- Ctrl + / − — skala interfejsu\n- Ctrl+T — speedtest\n- F5 — odśwież RSS\n\n## Do zrobienia\n- [ ] Napisać pierwszą notatkę\n- [x] Zainstalować H3XDE5K\n\n> Notatki to zwykłe pliki .md w folderze Dokumenty\\H3XDE5K\\notes.\n\n```\nipconfig /all\n```\n\n#start';
    fs.writeFileSync(path.join(dir, 'witaj-w-h3xde5k.md'), welcome, 'utf8');
    files = ['witaj-w-h3xde5k.md'];
  }
  return files.map((f) => {
    const p = path.join(dir, f);
    const st = fs.statSync(p);
    return { id: f, body: fs.readFileSync(p, 'utf8'), mtime: st.mtimeMs };
  }).sort((a, b) => b.mtime - a.mtime);
}
function saveNote(id, body) {
  const p = safeNotePath(id);
  fs.writeFileSync(p, body, 'utf8');
  // keep the file name in step with the title
  const wanted = slug(titleOf(body));
  const current = path.basename(p, '.md').replace(/-\d+$/, '');
  if (wanted !== current) {
    const name = uniqueName(wanted);
    fs.renameSync(p, path.join(ensureNotesDir(), name));
    return { id: name, mtime: Date.now() };
  }
  return { id: path.basename(p), mtime: Date.now() };
}
function createNote() {
  const name = uniqueName('nowa-notatka');
  const body = '# Nowa notatka\n\n';
  fs.writeFileSync(path.join(ensureNotesDir(), name), body, 'utf8');
  return { id: name, body, mtime: Date.now() };
}

// ---------------------------------------------------------------- speedtest (Cloudflare)
let speedAbort = null;
async function runSpeedtest() {
  if (speedAbort) return { error: 'Test już trwa' };
  speedAbort = new AbortController();
  const signal = speedAbort.signal;
  const base = 'https://speed.cloudflare.com';
  const progress = (p) => send('speed:progress', p);
  const result = { ping: null, jitter: null, down: null, up: null, server: null };
  try {
    // --- latency
    progress({ phase: 'ping' });
    const lat = [];
    for (let i = 0; i < 10 && !signal.aborted; i++) {
      const t0 = performance.now();
      const r = await net.fetch(`${base}/__down?bytes=0&r=${Math.random()}`, { signal, cache: 'no-store' });
      await r.arrayBuffer();
      if (i === 0) result.server = r.headers.get('cf-meta-colo') || null;
      if (i > 0) lat.push(performance.now() - t0);
      progress({ phase: 'ping', ping: Math.round(Math.min(...(lat.length ? lat : [performance.now() - t0]))) });
    }
    lat.sort((a, b) => a - b);
    result.ping = Math.round(lat[Math.floor(lat.length / 2)]);
    result.jitter = Math.round(lat.slice(1).reduce((s, v, i) => s + Math.abs(v - lat[i]), 0) / Math.max(1, lat.length - 1));
    progress({ phase: 'ping', ping: result.ping, jitter: result.jitter, server: result.server });

    // --- download (~8 s)
    let bytes = 0; const start = performance.now(); let lastEmit = 0;
    while (performance.now() - start < 8000 && !signal.aborted) {
      const r = await net.fetch(`${base}/__down?bytes=25000000&r=${Math.random()}`, { signal, cache: 'no-store' });
      const reader = r.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.length;
        const el = performance.now() - start;
        if (el - lastEmit > 150) { lastEmit = el; progress({ phase: 'down', ping: result.ping, down: (bytes * 8) / (el / 1000) / 1e6 }); }
        if (el > 8000) { reader.cancel().catch(() => {}); break; }
      }
    }
    result.down = (bytes * 8) / ((performance.now() - start) / 1000) / 1e6;
    progress({ phase: 'down', ping: result.ping, down: result.down });

    // --- upload (~6 s)
    const chunk = Buffer.alloc(4 * 1024 * 1024, 0x61);
    let up = 0; const ustart = performance.now();
    while (performance.now() - ustart < 6000 && !signal.aborted) {
      const r = await net.fetch(`${base}/__up?r=${Math.random()}`, { method: 'POST', body: chunk, signal, headers: { 'Content-Type': 'application/octet-stream' } });
      await r.arrayBuffer();
      up += chunk.length;
      progress({ phase: 'up', ping: result.ping, down: result.down, up: (up * 8) / ((performance.now() - ustart) / 1000) / 1e6 });
    }
    result.up = (up * 8) / ((performance.now() - ustart) / 1000) / 1e6;
    progress({ phase: 'done', ...result, at: Date.now() });
    return result;
  } catch (e) {
    const msg = signal.aborted ? 'przerwano' : String(e.message || e);
    progress({ phase: 'error', error: msg });
    return { error: msg };
  } finally {
    speedAbort = null;
  }
}

// ---------------------------------------------------------------- IMGW warnings + rates
require('./extras')({ fetchWithTimeout, userDir: USER_DIR });

// ---------------------------------------------------------------- SSH
const ssh = require('./ssh')({ getWin: () => win, send, userDir: USER_DIR });

// ---------------------------------------------------------------- local terminals
require('./pty')({ send });

// ---------------------------------------------------------------- IPC
function publicSettings() {
  return { quake: quakeCfg(), zoom: currentZoom(), theme: settings.theme, autostart: settings.autostart, startHidden: settings.startHidden, closeToTray: settings.closeToTray, notesDir: settings.notesDir, city: settings.city, packaged: app.isPackaged, version: app.getVersion() };
}

ipcMain.handle('win:minimize', () => win?.minimize());
ipcMain.handle('win:toggleMaximize', () => { if (!win) return; win.isMaximized() ? win.unmaximize() : win.maximize(); });
ipcMain.handle('win:close', () => win?.close());

ipcMain.handle('weather:get', () => getWeather());
ipcMain.handle('ip:get', () => getIp());
ipcMain.handle('rss:get', (_e, force) => (force || !rssCache.fetchedAt ? refreshRss(true) : rssCache));
ipcMain.handle('rss:editFeeds', () => { loadFeedsConfig(); return shell.openPath(FEEDS_FILE); });

ipcMain.handle('notes:list', () => listNotes());
ipcMain.handle('notes:save', (_e, id, body) => saveNote(id, String(body ?? '')));
ipcMain.handle('notes:create', () => createNote());
ipcMain.handle('notes:delete', async (_e, id) => { await shell.trashItem(safeNotePath(id)); return true; });
ipcMain.handle('notes:openDir', () => shell.openPath(ensureNotesDir()));

ipcMain.handle('speed:start', () => runSpeedtest());
ipcMain.handle('speed:cancel', () => { speedAbort?.abort(); return true; });

ipcMain.handle('open:external', (_e, url) => openExternal(url));
ipcMain.handle('settings:get', () => publicSettings());
ipcMain.handle('settings:set', (_e, patch) => {
  if ('autostart' in patch) setAutostart(!!patch.autostart);
  if ('startHidden' in patch) settings.startHidden = !!patch.startHidden;
  if ('closeToTray' in patch) settings.closeToTray = !!patch.closeToTray;
  if ('theme' in patch && /^[a-z0-9-]{1,20}$/.test(patch.theme)) settings.theme = patch.theme;
  if ('zoom' in patch) setZoom(Number(patch.zoom) || 1);
  let quakeResult = null;
  if (patch.quake && typeof patch.quake === 'object') {
    const q = patch.quake; const prev = quakeCfg();
    settings.quake = {
      enabled: 'enabled' in q ? !!q.enabled : prev.enabled,
      hotkey: 'hotkey' in q ? String(q.hotkey).slice(0, 60) : prev.hotkey,
      height: 'height' in q ? Math.max(0.3, Math.min(1, Number(q.height) || 0.6)) : prev.height,
      hideOnBlur: 'hideOnBlur' in q ? !!q.hideOnBlur : prev.hideOnBlur
    };
    quakeResult = registerQuake();
    if (quakeResult.error) { settings.quake = prev; registerQuake(); }
  }
  saveSettings();
  return { ...publicSettings(), quakeError: quakeResult?.error || null };
});

ipcMain.handle('launcher:list', async () => Promise.all(launchers().map(async (l) => ({ ...l, ssh: String(l.path).startsWith('ssh-session:'), icon: await launcherIcon(l.path) }))));
ipcMain.handle('launcher:launch', (_e, id) => launch(id));
ipcMain.handle('launcher:save', (_e, item) => {
  const list = launchers();
  const clean = { id: String(item.id || 'l' + Date.now()), name: String(item.name || '').slice(0, 40) || 'Program', path: String(item.path || '').trim(), args: String(item.args || '') };
  if (!clean.path) return { error: 'brak ścieżki' };
  const i = list.findIndex((x) => x.id === clean.id);
  if (i >= 0) list[i] = clean; else list.push(clean);
  saveSettings();
  return { ok: true };
});
ipcMain.handle('launcher:pick', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Wybierz program lub skrót',
    properties: ['openFile'],
    filters: [{ name: 'Programy i skróty', extensions: ['exe', 'lnk', 'bat', 'cmd', 'url', 'msc'] }, { name: 'Wszystkie pliki', extensions: ['*'] }]
  });
  return r.canceled ? null : r.filePaths[0];
});
// right-click menu: actions are sent back as events (menu close can fire before click on Windows)
function moveLauncher(id, d) {
  const list = launchers();
  const i = list.findIndex((x) => x.id === id); const j = i + d;
  if (i < 0 || j < 0 || j >= list.length) return false;
  [list[i], list[j]] = [list[j], list[i]]; saveSettings(); return true;
}
function deleteLauncher(id) {
  const list = launchers();
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return false;
  list.splice(i, 1); saveSettings(); return true;
}
ipcMain.handle('launcher:menu', (_e, id) => {
  const list = launchers();
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return;
  Menu.buildFromTemplate([
    { label: 'Uruchom', click: () => launch(id) },
    { label: 'Edytuj…', click: () => send('launcher:edit', id) },
    { label: 'Pokaż w folderze', enabled: fs.existsSync(list[i].path), click: () => shell.showItemInFolder(list[i].path) },
    { type: 'separator' },
    { label: 'Przesuń w lewo', enabled: i > 0, click: () => { moveLauncher(id, -1); send('launcher:changed'); } },
    { label: 'Przesuń w prawo', enabled: i < list.length - 1, click: () => { moveLauncher(id, 1); send('launcher:changed'); } },
    { type: 'separator' },
    { label: 'Usuń skrót', click: () => { deleteLauncher(id); send('launcher:changed'); } }
  ]).popup({ window: win });
});
ipcMain.handle('launcher:move', (_e, id, d) => moveLauncher(id, Number(d) || 0));
ipcMain.handle('launcher:remove', (_e, id) => deleteLauncher(id));
ipcMain.handle('launcher:reorder', (_e, ids) => {
  const list = launchers();
  const byId = new Map(list.map((l) => [l.id, l]));
  const next = (Array.isArray(ids) ? ids : []).map((id) => byId.get(id)).filter(Boolean);
  if (next.length !== list.length) return false;
  settings.launchers = next; saveSettings(); return true;
});
ipcMain.handle('zoom:set', (_e, z) => setZoom(Number(z) || 1));

// ---------------------------------------------------------------- lifecycle
app.on('second-instance', showWindow);
app.on('before-quit', () => { quitting = true; });
app.setAppUserModelId('pl.h3xde5k.app');

// one-time migration from the old "NEXUS" build (notes, feeds, autostart entry)
function migrateFromNexus() {
  try {
    const oldUser = path.join(app.getPath('appData'), 'NEXUS');
    const oldNotes = path.join(app.getPath('documents'), 'NEXUS', 'notes');
    if (fs.existsSync(path.join(oldUser, 'feeds.json')) && !fs.existsSync(FEEDS_FILE)) {
      fs.mkdirSync(USER_DIR, { recursive: true });
      fs.copyFileSync(path.join(oldUser, 'feeds.json'), FEEDS_FILE);
    }
    if (fs.existsSync(oldNotes)) {
      const dir = ensureNotesDir();
      for (const f of fs.readdirSync(oldNotes)) {
        if (!f.toLowerCase().endsWith('.md')) continue;
        const target = path.join(dir, f === 'witaj-w-nexus.md' ? 'witaj-w-h3xde5k.md' : f);
        if (!fs.existsSync(target)) fs.copyFileSync(path.join(oldNotes, f), target);
      }
    }
    if (process.platform === 'win32') app.setLoginItemSettings({ openAtLogin: false, name: 'pl.nexus.niezbednik' });
  } catch { /* best effort */ }
}

app.whenReady().then(() => {
  // first run: migrate + register autostart (default on)
  if (!fs.existsSync(SETTINGS_FILE)) { migrateFromNexus(); saveSettings(); }
  applyAutostart();
  createWindow();
  createTray();
  refreshRss(true);
  registerQuake();
});
app.on('will-quit', () => globalShortcut.unregisterAll());

app.on('window-all-closed', () => { if (process.platform !== 'darwin' && quitting) app.quit(); });
