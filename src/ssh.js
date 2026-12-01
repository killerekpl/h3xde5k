'use strict';
// SSH module for the main process: saved sessions, encrypted secrets,
// known_hosts verification and live shell connections (ssh2).
const { ipcMain, dialog, safeStorage, app } = require('electron');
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

  return {
    sessionName: (id) => sessions.find((x) => x.id === id)?.name || null,
    activeCount: () => conns.size
  };
};
