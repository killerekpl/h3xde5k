'use strict';
// Notes: Markdown files (with folders) in the notes directory + import from Obsidian / Joplin.
const { protocol, net, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const SKIP_DIRS = new Set(['.obsidian', '.trash', '.git', 'node_modules', '.stfolder']);
const WELCOME = '# Witaj w H3XDE5K\n\n## Skróty\n- Ctrl+N — nowa notatka\n- Ctrl+S — zapisz\n- Ctrl+M — tryb WYSIWYG / Markdown\n- Alt+1..9 — uruchom skrót z paska\n- Ctrl + / − — skala interfejsu\n- Ctrl+T — speedtest\n- F5 — odśwież RSS\n\n## Do zrobienia\n- [ ] Napisać pierwszą notatkę\n- [x] Zainstalować H3XDE5K\n\n> Notatki to zwykłe pliki .md w folderze Dokumenty\\H3XDE5K\\notes. Notatki z Obsidiana i Joplina zaimportujesz przyciskiem ⇩ nad listą.\n\n```\nipconfig /all\n```\n\n#start';

function slug(s) {
  const map = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };
  return (s || '').toLowerCase().replace(/[ąćęłńóśźż]/g, (c) => map[c])
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'notatka';
}
function titleOf(body) {
  const first = (body || '').split('\n').find((l) => l.trim()) || '';
  return first.replace(/^#+\s*/, '').trim() || 'bez tytułu';
}
const toPosix = (p) => p.split(path.sep).join('/');

module.exports = function setupNotes({ getDir, getWin }) {
  const root = () => { const d = getDir(); fs.mkdirSync(d, { recursive: true }); return d; };

  // id = path relative to the notes dir, with "/" separators
  function abs(id) {
    const rel = String(id || '').replace(/\\/g, '/');
    if (!rel.toLowerCase().endsWith('.md')) throw new Error('Nieprawidłowa nazwa pliku');
    const p = path.resolve(root(), rel);
    if (!p.startsWith(path.resolve(root()) + path.sep)) throw new Error('Ścieżka poza folderem notatek');
    return p;
  }
  function uniqueIn(dir, base, ext = '.md') {
    let name = base + ext; let i = 2;
    while (fs.existsSync(path.join(dir, name))) name = `${base}-${i++}${ext}`;
    return name;
  }
  function walk(dir, out, relBase = '') {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name.startsWith('.') && ent.isDirectory()) continue;
      if (ent.isDirectory()) { if (!SKIP_DIRS.has(ent.name) && ent.name !== '_resources') walk(path.join(dir, ent.name), out, relBase + ent.name + '/'); }
      else if (ent.name.toLowerCase().endsWith('.md')) out.push(relBase + ent.name);
    }
    return out;
  }

  function list() {
    const dir = root();
    let files = walk(dir, []);
    if (!files.length) { fs.writeFileSync(path.join(dir, 'witaj-w-h3xde5k.md'), WELCOME, 'utf8'); files = ['witaj-w-h3xde5k.md']; }
    return files.map((id) => {
      const p = path.join(dir, id);
      const st = fs.statSync(p);
      return { id, folder: id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '', body: fs.readFileSync(p, 'utf8'), mtime: st.mtimeMs };
    }).sort((a, b) => b.mtime - a.mtime);
  }
  function save(id, body) {
    const p = abs(id);
    fs.writeFileSync(p, body, 'utf8');
    // auto-generated names (slug-like) follow the title; imported names stay as they are
    const base = path.basename(p, '.md');
    const wanted = slug(titleOf(body));
    if (/^[a-z0-9-]+$/.test(base) && base.replace(/-\d+$/, '') !== wanted) {
      const name = uniqueIn(path.dirname(p), wanted);
      fs.renameSync(p, path.join(path.dirname(p), name));
      return { id: toPosix(path.relative(root(), path.join(path.dirname(p), name))), mtime: Date.now() };
    }
    return { id: toPosix(path.relative(root(), p)), mtime: Date.now() };
  }
  function create(folder) {
    const dir = folder ? path.dirname(abs(folder.replace(/\/$/, '') + '/x.md')) : root();
    fs.mkdirSync(dir, { recursive: true });
    const name = uniqueIn(dir, 'nowa-notatka');
    const body = '# Nowa notatka\n\n';
    fs.writeFileSync(path.join(dir, name), body, 'utf8');
    const id = toPosix(path.relative(root(), path.join(dir, name)));
    return { id, folder: id.includes('/') ? id.slice(0, id.lastIndexOf('/')) : '', body, mtime: Date.now() };
  }

  // ------------------------------------------------------------ h3x-note:// serves images/attachments from the notes dir
  function registerProtocol() {
    protocol.handle('h3x-note', (req) => {
      try {
        const u = new URL(req.url);
        const rel = decodeURIComponent(u.pathname.replace(/^\/+/, ''));
        const p = path.resolve(root(), rel);
        if (!p.startsWith(path.resolve(root()) + path.sep) || !fs.existsSync(p)) return new Response('not found', { status: 404 });
        return net.fetch(pathToFileURL(p).toString());
      } catch { return new Response('bad request', { status: 400 }); }
    });
  }

  // ------------------------------------------------------------ import (Obsidian vault / Joplin MD export / any folder of .md)
  function frontMatter(text) {
    const m = text.match(/^﻿?---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    if (!m) return { meta: {}, body: text };
    const meta = {}; let key = null;
    for (const line of m[1].split(/\r?\n/)) {
      const kv = line.match(/^([\w-]+):\s*(.*)$/);
      if (kv) { key = kv[1].toLowerCase(); meta[key] = kv[2].trim(); continue; }
      const li = line.match(/^\s*-\s+(.*)$/);
      if (li && key) { meta[key] = (Array.isArray(meta[key]) ? meta[key] : meta[key] ? [meta[key]] : []).concat(li[1].trim()); }
    }
    return { meta, body: text.slice(m[0].length) };
  }
  const asList = (v) => (Array.isArray(v) ? v : String(v || '').replace(/^\[|\]$/g, '').split(',')).map((s) => String(s).trim().replace(/^["']|["']$/g, '').replace(/^#/, '')).filter(Boolean);
  const encPath = (p) => p.split('/').map((s) => encodeURIComponent(s)).join('/');

  function convert(text, fileRel, srcIndex, stats) {
    const { meta, body: b0 } = frontMatter(text);
    let body = b0;
    const fromDir = path.posix.dirname(fileRel);
    const relTo = (target) => { const r = path.posix.relative(fromDir, target); return r || path.posix.basename(target); };
    // Obsidian embeds: ![[image.png|300]]  /  ![[Note]]
    body = body.replace(/!\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (all, target, alt) => {
      const t = target.trim();
      const hit = srcIndex.find(t);
      if (!hit) return all;
      stats.links++;
      if (hit.endsWith('.md')) return `[${alt || path.posix.basename(t, '.md')}](${encPath(relTo(hit))})`;
      return `![${/^\d+(x\d+)?$/.test(alt || '') ? path.posix.basename(t) : (alt || path.posix.basename(t))}](${encPath(relTo(hit))})`;
    });
    // wikilinks: [[Note]], [[Note|alias]], [[Note#heading]]
    body = body.replace(/\[\[([^\]|#]+)(#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (all, target, heading, alias) => {
      const t = target.trim();
      const hit = srcIndex.find(t.endsWith('.md') ? t : t + '.md') || srcIndex.find(t);
      const label = alias || (heading ? `${t} ${heading.replace('#', '› ')}` : t);
      if (!hit) return label;
      stats.links++;
      return `[${label}](${encPath(relTo(hit))})`;
    });
    const tags = asList(meta.tags || meta.tag);
    const title = (meta.title || '').replace(/^["']|["']$/g, '') || path.posix.basename(fileRel, '.md');
    const first = body.split('\n').find((l) => l.trim()) || '';
    let out = body.replace(/^\s+/, '');
    if (!/^#\s/.test(first)) out = `# ${title}\n\n${out}`;
    const missing = tags.filter((t) => !new RegExp(`(^|\\s)#${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(out));
    if (missing.length) out = out.replace(/\s*$/, '') + '\n\n' + missing.map((t) => '#' + t.replace(/\s+/g, '-')).join(' ') + '\n';
    return out;
  }

  function scanSource(src) {
    const files = [];
    (function rec(dir, rel) {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (ent.isDirectory()) { if (!ent.name.startsWith('.') && !SKIP_DIRS.has(ent.name)) rec(path.join(dir, ent.name), rel + ent.name + '/'); }
        else if (ent.isFile()) files.push(rel + ent.name);
      }
    })(src, '');
    const byName = new Map(); const byPath = new Set(files);
    for (const f of files) { const n = path.posix.basename(f).toLowerCase(); if (!byName.has(n)) byName.set(n, f); }
    return {
      files,
      find(t) {
        const clean = t.replace(/\\/g, '/').replace(/^\.?\//, '');
        if (byPath.has(clean)) return clean;
        return byName.get(path.posix.basename(clean).toLowerCase()) || null;
      }
    };
  }

  async function importFolder(src) {
    if (!src) {
      const r = await dialog.showOpenDialog(getWin(), { title: 'Wskaż vault Obsidiana albo folder eksportu Joplina (MD)', properties: ['openDirectory'] });
      if (r.canceled) return { canceled: true };
      src = r.filePaths[0];
    }
    if (!fs.existsSync(src) || !fs.statSync(src).isDirectory()) return { error: 'To nie jest folder' };
    const kind = fs.existsSync(path.join(src, '.obsidian')) ? 'Obsidian' : fs.existsSync(path.join(src, '_resources')) ? 'Joplin' : 'Markdown';
    const idx = scanSource(src);
    const notes = idx.files.filter((f) => f.toLowerCase().endsWith('.md'));
    if (!notes.length) return { error: 'W tym folderze nie ma plików .md. Z Joplina wyeksportuj: Plik → Eksportuj wszystko → MD - Markdown (+ Front Matter).' };
    const targetName = uniqueIn(root(), path.basename(src).replace(/[<>:"|?*]/g, '_') || kind, '');
    const target = path.join(root(), targetName);
    const stats = { notes: 0, files: 0, links: 0, kind, folder: targetName };
    for (const f of idx.files) {
      const from = path.join(src, ...f.split('/'));
      const to = path.join(target, ...f.split('/'));
      fs.mkdirSync(path.dirname(to), { recursive: true });
      const st = fs.statSync(from);
      if (f.toLowerCase().endsWith('.md')) {
        fs.writeFileSync(to, convert(fs.readFileSync(from, 'utf8'), f, idx, stats), 'utf8');
        stats.notes++;
      } else { fs.copyFileSync(from, to); stats.files++; }
      try { fs.utimesSync(to, st.atime, st.mtime); } catch { /* ignore */ }
    }
    return { ok: true, ...stats };
  }

  // pasted / dropped images land in <note folder>/attachments/
  function saveImage(noteId, bytes, mime) {
    const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp', 'image/svg+xml': 'svg' }[mime] || 'png';
    const buf = Buffer.from(bytes);
    if (!buf.length || buf.length > 50 * 1024 * 1024) throw new Error('Obrazek jest pusty albo większy niż 50 MB');
    const noteDir = path.dirname(abs(noteId));
    const dir = path.join(noteDir, 'attachments');
    fs.mkdirSync(dir, { recursive: true });
    const d = new Date(); const p2 = (n) => String(n).padStart(2, '0');
    const base = `obraz-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
    const name = uniqueIn(dir, base, '.' + ext);
    fs.writeFileSync(path.join(dir, name), buf);
    return { rel: toPosix(path.relative(root(), path.join(dir, name))), name };
  }

  return { list, save, create, abs, root, registerProtocol, importFolder, convert, scanSource, saveImage };
};
