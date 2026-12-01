'use strict';
// SSH module for the main process: saved sessions, encrypted secrets,
// known_hosts verification and live shell connections (ssh2).
const { ipcMain, dialog, safeStorage, app, shell, Menu } = require('electron');
const { Client } = require('ssh2');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const os = require('os');

module.exports = function setupSsh({ getWin, send, userDir }) {
  const SESSIONS_FILE = path.join(userDir, 'ssh-sessions.json');
  const SECRETS_FILE = path.join(userDir, 'ssh-secrets.json');
  const KNOWN_FILE = path.join(userDir, 'ssh-known-hosts.json');

  const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
  const writeJson = (f, data) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(data, null, 2), 'utf8'); };

  // ------------------------------------------------------------ sessions
  let sessions = readJson(SESSIONS_FILE, []);
  if (!Array.isArray(sessions)) sessions = [];
  const saveSessions = () => writeJson(SESSIONS_FILE, sessions);
  const AUTHS = ['password', 'key', 'agent', 'pageant'];

  function cleanSession(s) {
    return {
      id: String(s.id || 's' + Date.now() + Math.random().toString(36).slice(2, 6)),
      name: String(s.name || s.host || 'sesja').slice(0, 60),
      folder: String(s.folder || '').slice(0, 40),
      host: String(s.host || '').trim(),
      port: Math.max(1, Math.min(65535, parseInt(s.port, 10) || 22)),
      username: String(s.username || '').trim(),
      auth: AUTHS.includes(s.auth) ? s.auth : 'password',
      keyPath: String(s.keyPath || '').trim(),
      color: /^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : '',
      startup: String(s.startup || '').slice(0, 500),
      keepalive: s.keepalive !== false
    };
  }

  // ------------------------------------------------------------ secrets (DPAPI via safeStorage)
  let secrets = readJson(SECRETS_FILE, {});
  const canEncrypt = () => { try { return safeStorage.isEncryptionAvailable(); } catch { return false; } };
  function setSecret(id, kind, value) {
    if (!canEncrypt()) return false;
    secrets[id] = secrets[id] || {};
    if (value) secrets[id][kind] = safeStorage.encryptString(String(value)).toString('base64');
    else delete secrets[id][kind];
    writeJson(SECRETS_FILE, secrets);
    return true;
  }
  function getSecret(id, kind) {
    const v = secrets[id]?.[kind];
    if (!v || !canEncrypt()) return null;
    try { return safeStorage.decryptString(Buffer.from(v, 'base64')); } catch { return null; }
  }
  function dropSecrets(id) { delete secrets[id]; writeJson(SECRETS_FILE, secrets); }

  // ------------------------------------------------------------ known hosts
  let known = readJson(KNOWN_FILE, {});
  const fingerprint = (key) => 'SHA256:' + crypto.createHash('sha256').update(key).digest('base64').replace(/=+$/, '');

  async function verifyHost(hostPort, key) {
    const fp = fingerprint(key);
    const entry = known[hostPort];
    if (entry && entry.fp === fp) return true;
    const win = getWin();
    if (!entry) {
      const r = await dialog.showMessageBox(win, {
        type: 'question',
        title: 'Nowy serwer SSH',
        message: `Pierwsze połączenie z ${hostPort}`,
        detail: `Odcisk klucza serwera:\n${fp}\n\nJeśli zgadza się z tym, czego się spodziewasz, zaufaj serwerowi. Odcisk zostanie zapamiętany.`,
        buttons: ['Ufam, połącz', 'Anuluj'],
        defaultId: 0, cancelId: 1, noLink: true
      });
      if (r.response !== 0) return false;
    } else {
      const r = await dialog.showMessageBox(win, {
        type: 'warning',
        title: 'UWAGA: zmienił się klucz serwera',
        message: `Klucz serwera ${hostPort} jest INNY niż zapamiętany!`,
        detail: `Zapamiętany: ${entry.fp}\nTeraz:        ${fp}\n\nMoże to oznaczać przeinstalowany serwer albo atak man-in-the-middle. Połącz tylko, jeśli wiesz, dlaczego klucz się zmienił.`,
        buttons: ['Przerwij', 'Zaktualizuj klucz i połącz'],
        defaultId: 0, cancelId: 0, noLink: true
      });
      if (r.response !== 1) return false;
    }
    known[hostPort] = { fp, added: new Date().toISOString() };
    writeJson(KNOWN_FILE, known);
    return true;
  }

  // ------------------------------------------------------------ connections
  const conns = new Map(); // connId -> { client, stream, sessionId }
  let seq = 0;

  function agentPath(kind) {
    if (kind === 'pageant') return 'pageant';
    if (process.env.SSH_AUTH_SOCK) return process.env.SSH_AUTH_SOCK;
    return process.platform === 'win32' ? '\\\\.\\pipe\\openssh-ssh-agent' : undefined;
  }

  function connect(sessionId, opts = {}) {
    const s = sessions.find((x) => x.id === sessionId);
    if (!s) return Promise.resolve({ error: 'Nie ma takiej sesji' });
    if (!s.host) return Promise.resolve({ error: 'Brak adresu hosta' });

    const cfg = {
      host: s.host, port: s.port, username: s.username || os.userInfo().username,
      readyTimeout: 20000,
      keepaliveInterval: s.keepalive ? 15000 : 0,
      tryKeyboard: true,
      hostVerifier: (key, cb) => { verifyHost(`${s.host}:${s.port}`, key).then(cb, () => cb(false)); }
    };

    let password = opts.password ?? null;
    if (s.auth === 'password') {
      password = password ?? getSecret(s.id, 'password');
      if (!password) return Promise.resolve({ need: 'password' });
      cfg.password = password;
    } else if (s.auth === 'key') {
      if (!s.keyPath) return Promise.resolve({ error: 'Nie wskazano pliku klucza' });
      try { cfg.privateKey = fs.readFileSync(s.keyPath); } catch (e) { return Promise.resolve({ error: 'Nie można odczytać klucza: ' + e.message }); }
      const pass = opts.passphrase ?? getSecret(s.id, 'passphrase');
      if (pass) cfg.passphrase = pass;
    } else {
      cfg.agent = agentPath(s.auth);
      if (s.auth === 'agent' && !cfg.agent) return Promise.resolve({ error: 'Brak agenta SSH (SSH_AUTH_SOCK)' });
    }

    const connId = 'c' + (++seq);
    const client = new Client();
    const status = (state, message) => send('ssh:status', { connId, state, message });

    return new Promise((resolve) => {
      let settled = false;
      const done = (r) => { if (!settled) { settled = true; resolve(r); } };

      client.on('keyboard-interactive', (_name, _instr, _lang, prompts, finish) => {
        // typical servers ask once for the password
        finish(prompts.map(() => password || ''));
      });

      client.on('ready', () => {
        client.shell({ term: 'xterm-256color', cols: opts.cols || 120, rows: opts.rows || 32 }, (err, stream) => {
          if (err) { status('error', err.message); client.end(); return done({ error: err.message }); }
          conns.set(connId, { client, stream, sessionId });
          // remember secrets only after a successful login
          if (opts.remember && s.auth === 'password' && opts.password) setSecret(s.id, 'password', opts.password);
          if (opts.remember && s.auth === 'key' && opts.passphrase) setSecret(s.id, 'passphrase', opts.passphrase);
          stream.on('data', (d) => send('ssh:data', { connId, data: d }));
          stream.stderr?.on('data', (d) => send('ssh:data', { connId, data: d }));
          stream.on('close', () => { conns.delete(connId); client.end(); status('closed', 'sesja zakończona'); });
          if (s.startup) stream.write(s.startup.replace(/\r?\n/g, '\r') + '\r');
          status('ready', `${cfg.username}@${s.host}:${s.port}`);
          done({ connId, fingerprint: known[`${s.host}:${s.port}`]?.fp || '' });
        });
      });

      client.on('error', (err) => {
        const msg = String(err.message || err);
        conns.delete(connId);
        status('error', msg);
        if (/authentication methods failed/i.test(msg)) {
          if (s.auth === 'password') { setSecret(s.id, 'password', null); return done({ need: 'password', error: 'Nieprawidłowe hasło' }); }
          return done({ error: 'Logowanie odrzucone przez serwer (' + s.auth + ')' });
        }
        if (/encrypted private key|passphrase/i.test(msg)) return done({ need: 'passphrase', error: opts.passphrase ? 'Nieprawidłowe hasło do klucza' : null });
        if (/host denied|verification failed/i.test(msg)) return done({ error: 'Połączenie przerwane: klucz serwera nie został zaakceptowany' });
        done({ error: msg });
      });
      client.on('close', () => { if (conns.has(connId)) { conns.delete(connId); status('closed', 'połączenie zamknięte'); } done({ error: 'Połączenie zamknięte' }); });

      try { client.connect(cfg); } catch (e) { done({ error: String(e.message || e) }); }
    });
  }

  // ------------------------------------------------------------ IPC
  ipcMain.handle('ssh:sessions', () => sessions.map((s) => ({ ...s, hasPassword: !!secrets[s.id]?.password, hasPassphrase: !!secrets[s.id]?.passphrase })));
  ipcMain.handle('ssh:save', (_e, raw, secret) => {
    const s = cleanSession(raw || {});
    if (!s.host) return { error: 'Podaj adres hosta' };
    const i = sessions.findIndex((x) => x.id === s.id);
    if (i >= 0) sessions[i] = s; else sessions.push(s);
    saveSessions();
    if (secret) {
      if ('password' in secret) setSecret(s.id, 'password', secret.password || null);
      if ('passphrase' in secret) setSecret(s.id, 'passphrase', secret.passphrase || null);
    }
    return { ok: true, id: s.id, encryption: canEncrypt() };
  });
  ipcMain.handle('ssh:delete', (_e, id) => { sessions = sessions.filter((x) => x.id !== id); saveSessions(); dropSecrets(id); return true; });
  ipcMain.handle('ssh:duplicate', (_e, id) => {
    const s = sessions.find((x) => x.id === id); if (!s) return null;
    const copy = cleanSession({ ...s, id: null, name: s.name + ' (kopia)' });
    sessions.push(copy); saveSessions(); return copy.id;
  });
  ipcMain.handle('ssh:forget', (_e, id) => { dropSecrets(id); return true; });
  ipcMain.handle('ssh:pickKey', async () => {
    const r = await dialog.showOpenDialog(getWin(), {
      title: 'Wybierz klucz prywatny', defaultPath: path.join(os.homedir(), '.ssh'),
      properties: ['openFile', 'showHiddenFiles'],
      filters: [{ name: 'Klucze', extensions: ['*'] }]
    });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('ssh:connect', (_e, id, opts) => connect(id, opts || {}));
  ipcMain.on('ssh:write', (_e, connId, data) => { conns.get(connId)?.stream.write(data); });
  ipcMain.on('ssh:resize', (_e, connId, cols, rows) => { conns.get(connId)?.stream.setWindow(rows, cols, 0, 0); });
  ipcMain.handle('ssh:close', (_e, connId) => { const c = conns.get(connId); if (c) { c.stream.close(); c.client.end(); conns.delete(connId); } return true; });
  ipcMain.handle('ssh:encryption', () => canEncrypt());

  app.on('before-quit', () => { for (const c of conns.values()) { try { c.client.end(); } catch { /* ignore */ } } });

  // ================================================================ SFTP
  const posix = path.posix;
  function sftpOf(connId) {
    const c = conns.get(connId);
    if (!c) return Promise.reject(new Error('Brak połączenia'));
    if (c.sftp) return Promise.resolve(c.sftp);
    if (c.sftpP) return c.sftpP;
    c.sftpP = new Promise((resolve, reject) => {
      c.client.sftp((err, sftp) => {
        c.sftpP = null;
        if (err) return reject(new Error('SFTP niedostępne na serwerze: ' + err.message));
        c.sftp = sftp;
        sftp.on('close', () => { c.sftp = null; });
        resolve(sftp);
      });
    });
    return c.sftpP;
  }
  const p = (fn) => new Promise((resolve, reject) => fn((err, v) => (err ? reject(err) : resolve(v))));
  const isDir = (mode) => (mode & 0o170000) === 0o040000;
  const isLink = (mode) => (mode & 0o170000) === 0o120000;
  function permStr(mode) {
    const t = isDir(mode) ? 'd' : isLink(mode) ? 'l' : '-';
    const r = (m, s) => ((m & 4) ? 'r' : '-') + ((m & 2) ? 'w' : '-') + ((m & 1) ? (s ? 's' : 'x') : (s ? 'S' : '-'));
    return t + r(mode >> 6 & 7, mode & 0o4000) + r(mode >> 3 & 7, mode & 0o2000) + r(mode & 7, false);
  }
  const errMsg = (e) => {
    const m = String(e?.message || e);
    if (/permission denied/i.test(m) || e?.code === 3) return 'Brak uprawnień';
    if (/no such file/i.test(m) || e?.code === 2) return 'Nie ma takiego pliku/katalogu';
    return m;
  };
  const wrap = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { return { error: errMsg(e) }; } };

  async function list(connId, dir) {
    const sftp = await sftpOf(connId);
    const real = await p((cb) => sftp.realpath(dir || '.', cb));
    const raw = await p((cb) => sftp.readdir(real, cb));
    const entries = await Promise.all(raw.map(async (e) => {
      let mode = e.attrs.mode; let target = null; let linkDir = false;
      if (isLink(mode)) {
        try { target = await p((cb) => sftp.readlink(posix.join(real, e.filename), cb)); } catch { /* ignore */ }
        try { const st = await p((cb) => sftp.stat(posix.join(real, e.filename), cb)); linkDir = isDir(st.mode); } catch { /* broken link */ }
      }
      return {
        name: e.filename,
        type: isDir(mode) ? 'd' : isLink(mode) ? (linkDir ? 'ld' : 'l') : 'f',
        size: e.attrs.size, mtime: e.attrs.mtime * 1000, mode: mode & 0o7777, perms: permStr(mode), target
      };
    }));
    return { path: real, entries };
  }

  async function removeRec(sftp, target) {
    const st = await p((cb) => sftp.lstat(target, cb));
    if (isDir(st.mode)) {
      const items = await p((cb) => sftp.readdir(target, cb));
      for (const it of items) await removeRec(sftp, posix.join(target, it.filename));
      await p((cb) => sftp.rmdir(target, cb));
    } else await p((cb) => sftp.unlink(target, cb));
  }

  // ---------------- transfers
  let xferSeq = 0;
  const progress = (x) => send('sftp:progress', x);
  function fastGet(sftp, remote, local, onStep) { return p((cb) => sftp.fastGet(remote, local, { step: (done, _c, total) => onStep(done, total) }, cb)); }
  function fastPut(sftp, local, remote, onStep) { return p((cb) => sftp.fastPut(local, remote, { step: (done, _c, total) => onStep(done, total) }, cb)); }

  async function plannedDownload(sftp, remote, localDir, out) {
    const st = await p((cb) => sftp.stat(remote, cb));
    const local = path.join(localDir, posix.basename(remote));
    if (isDir(st.mode)) {
      out.push({ dir: true, local });
      const items = await p((cb) => sftp.readdir(remote, cb));
      for (const it of items) await plannedDownload(sftp, posix.join(remote, it.filename), local, out);
    } else out.push({ remote, local, size: st.size });
  }
  function plannedUpload(local, remoteDir, out) {
    const st = fs.statSync(local);
    const remote = posix.join(remoteDir, path.basename(local));
    if (st.isDirectory()) {
      out.push({ dir: true, remote });
      for (const f of fs.readdirSync(local)) plannedUpload(path.join(local, f), remote, out);
    } else out.push({ local, remote, size: st.size });
  }
  async function runBatch(kind, label, plan, exec) {
    const id = 'x' + (++xferSeq);
    const files = plan.filter((x) => !x.dir);
    const total = files.reduce((s, x) => s + (x.size || 0), 0);
    let base = 0; const t0 = Date.now(); let last = 0;
    progress({ id, kind, label, done: 0, total, files: files.length, state: 'run' });
    try {
      for (const item of plan) {
        await exec(item, (done) => {
          const now = Date.now();
          if (now - last > 120) { last = now; progress({ id, kind, label, done: base + done, total, files: files.length, state: 'run', rate: (base + done) / Math.max(0.2, (now - t0) / 1000) }); }
        });
        if (!item.dir) base += item.size || 0;
      }
      progress({ id, kind, label, done: total, total, files: files.length, state: 'done', rate: total / Math.max(0.2, (Date.now() - t0) / 1000) });
      return { ok: true, id };
    } catch (e) {
      progress({ id, kind, label, done: base, total, files: files.length, state: 'error', error: errMsg(e) });
      return { error: errMsg(e) };
    }
  }

  async function download(connId, remotes, localDir) {
    const sftp = await sftpOf(connId);
    if (!localDir) {
      const r = await dialog.showOpenDialog(getWin(), { title: 'Pobierz do folderu', defaultPath: app.getPath('downloads'), properties: ['openDirectory', 'createDirectory'] });
      if (r.canceled) return { canceled: true };
      localDir = r.filePaths[0];
    }
    const plan = [];
    for (const r of remotes) await plannedDownload(sftp, r, localDir, plan);
    const label = remotes.length === 1 ? posix.basename(remotes[0]) : `${remotes.length} elementów`;
    const res = await runBatch('down', label, plan, async (it, step) => {
      if (it.dir) fs.mkdirSync(it.local, { recursive: true });
      else await fastGet(sftp, it.remote, it.local, step);
    });
    if (res.ok) res.localDir = localDir;
    return res;
  }

  async function upload(connId, locals, remoteDir) {
    const sftp = await sftpOf(connId);
    const existing = [];
    for (const l of locals) {
      try { await p((cb) => sftp.stat(posix.join(remoteDir, path.basename(l)), cb)); existing.push(path.basename(l)); } catch { /* not there */ }
    }
    if (existing.length) {
      const r = await dialog.showMessageBox(getWin(), {
        type: 'question', title: 'Pliki już istnieją',
        message: `${existing.length} ${existing.length === 1 ? 'element już istnieje' : 'elementów już istnieje'} w ${remoteDir}`,
        detail: existing.slice(0, 12).join('\n') + (existing.length > 12 ? '\n…' : ''),
        buttons: ['Nadpisz', 'Anuluj'], defaultId: 0, cancelId: 1, noLink: true
      });
      if (r.response !== 0) return { canceled: true };
    }
    const plan = [];
    for (const l of locals) plannedUpload(l, remoteDir, plan);
    const label = locals.length === 1 ? path.basename(locals[0]) : `${locals.length} elementów`;
    return runBatch('up', label, plan, async (it, step) => {
      if (it.dir) { try { await p((cb) => sftp.mkdir(it.remote, cb)); } catch { /* exists */ } }
      else await fastPut(sftp, it.local, it.remote, step);
    });
  }

  // ---------------- edit with a local program (auto upload on save)
  const watchers = new Map();
  async function openExternal(connId, remote) {
    const sftp = await sftpOf(connId);
    const dir = path.join(app.getPath('temp'), 'h3xde5k-sftp', crypto.createHash('md5').update(connId + remote).digest('hex').slice(0, 10));
    fs.mkdirSync(dir, { recursive: true });
    const local = path.join(dir, posix.basename(remote));
    await fastGet(sftp, remote, local, () => {});
    watchers.get(local)?.close();
    let timer = null; let lastMtime = fs.statSync(local).mtimeMs;
    const w = fs.watch(local, () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const m = fs.statSync(local).mtimeMs;
          if (m === lastMtime) return;
          lastMtime = m;
          const s2 = await sftpOf(connId);
          await fastPut(s2, local, remote, () => {});
          send('sftp:synced', { connId, remote, ok: true });
        } catch (e) { send('sftp:synced', { connId, remote, error: errMsg(e) }); }
      }, 400);
    });
    watchers.set(local, w);
    const err = await shell.openPath(local);
    return err ? { error: err } : { ok: true, local };
  }

  ipcMain.handle('sftp:list', wrap((_e, connId, dir) => list(connId, dir)));
  ipcMain.handle('sftp:mkdir', wrap(async (_e, connId, target) => { const s = await sftpOf(connId); await p((cb) => s.mkdir(target, cb)); return { ok: true }; }));
  ipcMain.handle('sftp:touch', wrap(async (_e, connId, target) => {
    const s = await sftpOf(connId);
    try { await p((cb) => s.stat(target, cb)); return { error: 'Plik już istnieje' }; } catch { /* ok */ }
    await p((cb) => s.writeFile(target, '', cb)); return { ok: true };
  }));
  ipcMain.handle('sftp:rename', wrap(async (_e, connId, from, to) => { const s = await sftpOf(connId); await p((cb) => s.rename(from, to, cb)); return { ok: true }; }));
  ipcMain.handle('sftp:delete', wrap(async (_e, connId, targets) => { const s = await sftpOf(connId); for (const t of targets) await removeRec(s, t); return { ok: true }; }));
  ipcMain.handle('sftp:chmod', wrap(async (_e, connId, targets, mode) => { const s = await sftpOf(connId); for (const t of targets) await p((cb) => s.chmod(t, mode, cb)); return { ok: true }; }));
  ipcMain.handle('sftp:readText', wrap(async (_e, connId, target) => {
    const s = await sftpOf(connId);
    const st = await p((cb) => s.stat(target, cb));
    if (st.size > 3 * 1024 * 1024) return { error: 'Plik jest większy niż 3 MB — użyj „Otwórz w programie”' };
    const buf = await p((cb) => s.readFile(target, cb));
    if (buf.includes(0)) return { error: 'To wygląda na plik binarny — użyj „Pobierz” albo „Otwórz w programie”' };
    return { text: buf.toString('utf8'), mode: st.mode & 0o7777 };
  }));
  ipcMain.handle('sftp:writeText', wrap(async (_e, connId, target, text) => { const s = await sftpOf(connId); await p((cb) => s.writeFile(target, Buffer.from(String(text), 'utf8'), cb)); return { ok: true }; }));
  ipcMain.handle('sftp:download', wrap((_e, connId, remotes, localDir) => download(connId, remotes, localDir || null)));
  ipcMain.handle('sftp:upload', wrap((_e, connId, locals, remoteDir) => upload(connId, locals, remoteDir)));
  ipcMain.handle('sftp:pickUpload', async (_e, folders) => {
    const r = await dialog.showOpenDialog(getWin(), { title: folders ? 'Wyślij folder' : 'Wyślij pliki', properties: folders ? ['openDirectory', 'multiSelections'] : ['openFile', 'multiSelections'] });
    return r.canceled ? [] : r.filePaths;
  });
  ipcMain.handle('sftp:openExternal', wrap((_e, connId, remote) => openExternal(connId, remote)));
  ipcMain.handle('sftp:showLocal', (_e, dir) => { if (dir) shell.openPath(dir); });
  ipcMain.handle('sftp:menu', (_e, token, items) => {
    const tpl = (items || []).map((it) => (it === '-' ? { type: 'separator' } : { label: String(it.label), enabled: it.enabled !== false, click: () => send('sftp:menu-action', { token, action: it.action }) }));
    Menu.buildFromTemplate(tpl).popup({ window: getWin() });
  });
  app.on('before-quit', () => { for (const w of watchers.values()) { try { w.close(); } catch { /* ignore */ } } });

  // ================================================================ server stats (Linux, read-only, via exec)
  const STATS_CMD = [
    'export LC_ALL=C',
    'echo @@load; cat /proc/loadavg',
    'echo @@cpu; head -1 /proc/stat; nproc 2>/dev/null',
    'echo @@mem; grep -E "^(MemTotal|MemAvailable|SwapTotal|SwapFree):" /proc/meminfo',
    'echo @@disk; df -P -k -x tmpfs -x devtmpfs -x squashfs -x overlay -x efivarfs 2>/dev/null | tail -n +2',
    'echo @@up; cat /proc/uptime',
    'echo @@net; tail -n +3 /proc/net/dev',
    'echo @@os; hostname; (. /etc/os-release 2>/dev/null; echo "$PRETTY_NAME"); uname -sr',
    'echo @@end'
  ].join('; ');
  function execOut(client, cmd, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      client.exec(cmd, (err, stream) => {
        if (err) { clearTimeout(t); return reject(err); }
        let out = '';
        stream.on('data', (d) => { out += d; });
        stream.stderr.on('data', () => {});
        stream.on('close', () => { clearTimeout(t); resolve(out); });
      });
    });
  }
  const prevStats = new Map(); // connId -> { cpu:[idle,total], net:{rx,tx}, at }
  async function serverStats(connId) {
    const c = conns.get(connId);
    if (!c) return { error: 'Brak połączenia' };
    const raw = await execOut(c.client, STATS_CMD);
    if (!raw.includes('@@end') || !raw.includes('@@load')) return { error: 'Statystyki dostępne tylko dla serwerów Linux' };
    const sec = {};
    let cur = null;
    for (const line of raw.split('\n')) {
      const m = line.match(/^@@(\w+)/);
      if (m) { cur = m[1]; sec[cur] = []; } else if (cur && line.trim()) sec[cur].push(line.trim());
    }
    const now = Date.now();
    const prev = prevStats.get(connId);
    const out = {};
    const ld = (sec.load?.[0] || '').split(/\s+/);
    out.load = ld.slice(0, 3).map(Number);
    const cpuF = (sec.cpu?.[0] || '').split(/\s+/).slice(1).map(Number);
    out.cores = Number(sec.cpu?.[1]) || null;
    const idle = (cpuF[3] || 0) + (cpuF[4] || 0); const total = cpuF.slice(0, 8).reduce((a, b) => a + b, 0);
    if (prev?.cpu && total > prev.cpu[1]) out.cpu = Math.max(0, Math.min(100, Math.round(100 * (1 - (idle - prev.cpu[0]) / (total - prev.cpu[1])))));
    const mem = Object.fromEntries((sec.mem || []).map((l) => { const [k, v] = l.split(/:\s+/); return [k, Number(v.split(' ')[0]) * 1024]; }));
    out.mem = { total: mem.MemTotal || 0, used: (mem.MemTotal || 0) - (mem.MemAvailable || 0) };
    out.swap = { total: mem.SwapTotal || 0, used: (mem.SwapTotal || 0) - (mem.SwapFree || 0) };
    out.disks = (sec.disk || []).map((l) => {
      const f = l.split(/\s+/);
      return { fs: f[0], size: Number(f[1]) * 1024, used: Number(f[2]) * 1024, pct: parseInt(f[4], 10) || 0, mount: f.slice(5).join(' ') };
    }).filter((d) => d.size > 0 && !/^\/(boot|snap|run)(\/|$)/.test(d.mount)).sort((a, b) => b.pct - a.pct).slice(0, 4);
    out.uptime = Number((sec.up?.[0] || '0').split(' ')[0]);
    let rx = 0; let tx = 0;
    for (const l of sec.net || []) {
      const [ifc, rest] = l.split(':'); if (!rest || /^(lo|docker|veth|br-|virbr)/.test(ifc.trim())) continue;
      const f = rest.trim().split(/\s+/).map(Number); rx += f[0] || 0; tx += f[8] || 0;
    }
    if (prev?.net && now > prev.at) { const dt = (now - prev.at) / 1000; out.net = { rx: Math.max(0, (rx - prev.net.rx) / dt), tx: Math.max(0, (tx - prev.net.tx) / dt) }; }
    out.host = sec.os?.[0] || ''; out.os = sec.os?.[1] || sec.os?.[2] || '';
    prevStats.set(connId, { cpu: [idle, total], net: { rx, tx }, at: now });
    return out;
  }
  ipcMain.handle('ssh:stats', async (_e, connId) => { try { return await serverStats(connId); } catch (e) { return { error: String(e.message || e) }; } });

  return {
    sessionName: (id) => sessions.find((x) => x.id === id)?.name || null,
    activeCount: () => conns.size
  };
};
