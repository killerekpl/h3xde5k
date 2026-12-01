'use strict';
// Local terminals (PowerShell, cmd, WSL, Git Bash) via node-pty.
const { ipcMain, app } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

module.exports = function setupPty({ send }) {
  let pty = null;
  try { pty = require('node-pty'); } catch (e) { console.error('node-pty unavailable:', e.message); }
  const procs = new Map();
  let seq = 0;

  const exists = (p) => { try { return !!p && fs.existsSync(p); } catch { return false; } };

  function wslDistros(wsl) {
    return new Promise((resolve) => {
      execFile(wsl, ['-l', '-q'], { encoding: 'buffer', windowsHide: true, timeout: 5000 }, (err, out) => {
        if (err || !out) return resolve([]);
        // wsl.exe prints UTF-16LE
        const txt = out.includes(0) ? out.toString('utf16le') : out.toString('utf8');
        resolve(txt.split(/\r?\n/).map((s) => s.replace(/\0/g, '').trim()).filter(Boolean));
      });
    });
  }

  let shellsCache = null;
  async function shells() {
    if (shellsCache) return shellsCache;
    const list = [];
    if (process.platform === 'win32') {
      const sys = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
      const pf = process.env.ProgramFiles || 'C:\\Program Files';
      const pwsh = [path.join(pf, 'PowerShell', '7', 'pwsh.exe'), path.join(pf, 'PowerShell', '7-preview', 'pwsh.exe')].find(exists);
      if (pwsh) list.push({ id: 'pwsh', name: 'PowerShell 7', short: 'PS7', file: pwsh, args: ['-NoLogo'] });
      const ps = path.join(sys, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      if (exists(ps)) list.push({ id: 'powershell', name: 'Windows PowerShell', short: 'PS', file: ps, args: ['-NoLogo'] });
      const cmd = process.env.ComSpec || path.join(sys, 'cmd.exe');
      if (exists(cmd)) list.push({ id: 'cmd', name: 'Wiersz poleceń', short: 'CMD', file: cmd, args: [] });
      const wsl = path.join(sys, 'wsl.exe');
      if (exists(wsl)) {
        const distros = await wslDistros(wsl);
        for (const d of distros) list.push({ id: 'wsl:' + d, name: 'WSL: ' + d, short: d.split(/[-\s]/)[0].toUpperCase().slice(0, 10), file: wsl, args: ['-d', d, '--cd', '~'] });
      }
      const gitBash = [path.join(pf, 'Git', 'bin', 'bash.exe'), path.join(process.env['ProgramFiles(x86)'] || '', 'Git', 'bin', 'bash.exe')].find(exists);
      if (gitBash) list.push({ id: 'gitbash', name: 'Git Bash', short: 'GIT', file: gitBash, args: ['--login', '-i'] });
    } else {
      const sh = process.env.SHELL || '/bin/bash';
      list.push({ id: 'sh', name: path.basename(sh), short: path.basename(sh).toUpperCase(), file: sh, args: ['-l'] });
    }
    shellsCache = list;
    return list;
  }

  ipcMain.handle('pty:shells', async () => ({ available: !!pty, shells: (await shells()).map(({ id, name, short }) => ({ id, name, short })) }));

  ipcMain.handle('pty:spawn', async (_e, shellId, cols, rows) => {
    if (!pty) return { error: 'Moduł terminala (node-pty) jest niedostępny' };
    const sh = (await shells()).find((s) => s.id === shellId) || (await shells())[0];
    if (!sh) return { error: 'Nie znaleziono żadnej powłoki' };
    try {
      const p = pty.spawn(sh.file, sh.args, {
        name: 'xterm-256color',
        cols: Math.max(20, cols | 0 || 120), rows: Math.max(5, rows | 0 || 30),
        cwd: os.homedir(),
        env: { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' },
        useConpty: true
      });
      const id = 'p' + (++seq);
      procs.set(id, p);
      p.onData((data) => send('pty:data', { id, data }));
      p.onExit(({ exitCode }) => { procs.delete(id); send('pty:exit', { id, code: exitCode }); });
      return { id, name: sh.name, short: sh.short, pid: p.pid };
    } catch (e) {
      return { error: 'Nie udało się uruchomić ' + sh.name + ': ' + e.message };
    }
  });
  ipcMain.on('pty:write', (_e, id, data) => { try { procs.get(id)?.write(data); } catch { /* exited */ } });
  ipcMain.on('pty:resize', (_e, id, cols, rows) => { try { procs.get(id)?.resize(Math.max(20, cols), Math.max(5, rows)); } catch { /* exited */ } });
  ipcMain.handle('pty:kill', (_e, id) => { try { procs.get(id)?.kill(); } catch { /* ignore */ } procs.delete(id); return true; });

  app.on('before-quit', () => { for (const p of procs.values()) { try { p.kill(); } catch { /* ignore */ } } });
};
