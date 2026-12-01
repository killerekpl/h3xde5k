'use strict';
// Auto-updates from GitHub Releases.
// Installed (setup.exe) builds download in the background and install on restart;
// portable builds only check and point to the release page (they cannot replace themselves).
const { app, ipcMain, safeStorage } = require('electron');

const OWNER = 'killerekpl';
const REPO = 'h3xde5k';

module.exports = function setupUpdater({ send, getSettings, saveSettings, markQuitting, fetchWithTimeout }) {
  const portable = !!process.env.PORTABLE_EXECUTABLE_FILE;
  let autoUpdater = null;
  try { ({ autoUpdater } = require('electron-updater')); } catch { /* not packaged with it */ }
  let state = { state: 'idle', version: app.getVersion(), portable };
  const emit = (patch) => { state = { ...state, ...patch, at: Date.now() }; send('update:status', state); };

  const cfg = () => ({ auto: true, ...(getSettings().update || {}) });
  function token() {
    const enc = cfg().token;
    if (!enc) return null;
    try { return safeStorage.decryptString(Buffer.from(enc, 'base64')); } catch { return null; }
  }
  const cmp = (a, b) => {
    const pa = String(a).replace(/^v/, '').split('.').map(Number); const pb = String(b).replace(/^v/, '').split('.').map(Number);
    for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); }
    return 0;
  };
  const friendly = (msg) => {
    const m = String(msg || '');
    if (/404|not found/i.test(m)) return token() ? 'nie znaleziono wydań (sprawdź uprawnienia tokenu)' : 'repozytorium jest prywatne — dodaj token w Ustawieniach → Aktualizacje';
    if (/401|bad credentials/i.test(m)) return 'token jest nieprawidłowy albo wygasł';
    if (/ENOTFOUND|ECONN|ETIMEDOUT|network/i.test(m)) return 'brak połączenia z GitHubem';
    return m.split('\n')[0].slice(0, 160);
  };

  if (autoUpdater) {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.logger = null;
    autoUpdater.on('checking-for-update', () => emit({ state: 'checking', error: null }));
    autoUpdater.on('update-available', (i) => emit({ state: 'downloading', latest: i.version, percent: 0 }));
    autoUpdater.on('update-not-available', (i) => emit({ state: 'current', latest: i?.version || app.getVersion() }));
    autoUpdater.on('download-progress', (p) => emit({ state: 'downloading', percent: Math.round(p.percent || 0) }));
    autoUpdater.on('update-downloaded', (i) => emit({ state: 'ready', latest: i.version }));
    autoUpdater.on('error', (e) => emit({ state: 'error', error: friendly(e?.message) }));
  }

  async function checkManual() {
    emit({ state: 'checking', error: null });
    const t = token();
    const r = await fetchWithTimeout(`https://api.github.com/repos/${OWNER}/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', ...(t ? { Authorization: `Bearer ${t}` } : {}) }
    }, 15000);
    if (!r.ok) return emit({ state: 'error', error: friendly(String(r.status)) });
    const j = await r.json();
    const latest = String(j.tag_name || '').replace(/^v/, '');
    if (cmp(latest, app.getVersion()) > 0) emit({ state: 'available', latest, url: j.html_url });
    else emit({ state: 'current', latest });
  }

  async function check() {
    if (!app.isPackaged) return emit({ state: 'dev', error: 'aktualizacje działają tylko w zbudowanej aplikacji' });
    try {
      if (portable || !autoUpdater) return await checkManual();
      const t = token();
      autoUpdater.setFeedURL(t ? { provider: 'github', owner: OWNER, repo: REPO, private: true, token: t } : { provider: 'github', owner: OWNER, repo: REPO });
      await autoUpdater.checkForUpdates();
    } catch (e) { emit({ state: 'error', error: friendly(e?.message) }); }
  }

  ipcMain.handle('update:get', () => ({ ...state, auto: cfg().auto, hasToken: !!cfg().token, canEncrypt: safeStorage.isEncryptionAvailable() }));
  ipcMain.handle('update:check', () => { check(); return true; });
  ipcMain.handle('update:install', () => {
    if (state.state !== 'ready' || !autoUpdater) return false;
    markQuitting();
    setImmediate(() => autoUpdater.quitAndInstall(false, true));
    return true;
  });
  ipcMain.handle('update:config', (_e, patch) => {
    const s = getSettings();
    const u = { ...cfg() };
    if ('auto' in patch) u.auto = !!patch.auto;
    if ('token' in patch) {
      const v = String(patch.token || '').trim();
      if (!v) delete u.token;
      else if (safeStorage.isEncryptionAvailable()) u.token = safeStorage.encryptString(v).toString('base64');
      else return { error: 'Szyfrowanie Windows niedostępne — tokenu nie da się bezpiecznie zapisać' };
    }
    s.update = u; saveSettings();
    return { ok: true, auto: u.auto, hasToken: !!u.token };
  });

  // first check shortly after start, then every 4 hours
  setTimeout(() => { if (cfg().auto) check(); }, 30_000);
  setInterval(() => { if (cfg().auto) check(); }, 4 * 3600e3);
  return { check };
};
