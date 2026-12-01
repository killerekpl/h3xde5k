'use strict';
/* global hx */
// SFTP panel next to the terminal: browse, transfer, edit remote files.
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } }
  };
  const setCmd = (t) => { $('#cmd-line').textContent = t; };
  const pad = (n) => String(n).padStart(2, '0');
  const pjoin = (a, b) => (a.endsWith('/') ? a + b : a + '/' + b);
  const parent = (p) => (p === '/' ? '/' : p.replace(/\/[^/]+\/?$/, '') || '/');
  const shq = (p) => "'" + p.replace(/'/g, "'\\''") + "'";
  function human(n) {
    if (n == null) return '';
    const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i ? n.toFixed(n < 10 ? 1 : 0) : n) + ' ' + u[i];
  }
  function when(ms) {
    const d = new Date(ms); const now = new Date();
    return d.getFullYear() === now.getFullYear()
      ? `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
      : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  }

  // ================================================================ generic input dialog
  const askModal = $('#ask-modal');
  let askResolve = null;
  function ask({ title, label, value = '', hint = '', ok = 'OK', selectBase = false }) {
    return new Promise((resolve) => {
      askResolve = resolve;
      $('#ask-title').textContent = title;
      $('#ask-label').textContent = label;
      $('#ask-hint').textContent = hint;
      $('#ask-ok').textContent = ok;
      const inp = $('#ask-in');
      inp.value = value;
      askModal.hidden = false;
      inp.focus();
      const dot = value.lastIndexOf('.');
      if (selectBase && dot > 0) inp.setSelectionRange(0, dot); else inp.select();
    });
  }
  const closeAsk = (v) => { askModal.hidden = true; const r = askResolve; askResolve = null; r?.(v); };
  $('#ask-cancel').onclick = () => closeAsk(null);
  askModal.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAsk(null); });
  $('#ask-form').addEventListener('submit', (e) => { e.preventDefault(); closeAsk($('#ask-in').value.trim()); });

  // ================================================================ state
  const panel = $('#sftp');
  const listEl = $('#sf-list');
  const per = new Map(); // tid -> { path, sel:Set<name>, cursor }
  let tab = null;        // active terminal tab (from ssh.js)
  let entries = [];
  let view = [];         // sorted + filtered rows
  let sortKey = store.get('sfSort', 'name');
  let sortDir = Number(store.get('sfSortDir', 1));
  let loading = false;
  $('#sf-hidden').checked = store.get('sfHidden', '0') === '1';
  $('#sf-follow').checked = store.get('sfFollow', '1') === '1';

  const st = () => {
    if (!tab) return null;
    if (!per.has(tab.tid)) per.set(tab.tid, { path: null, sel: new Set(), cursor: null });
    return per.get(tab.tid);
  };
  const ready = () => tab && tab.state === 'ready' && tab.connId;
  const conn = () => tab.connId;

  // ================================================================ panel toggle + splitter
  function setOpen(on) {
    panel.hidden = !on; $('#sftp-split').hidden = !on;
    $('#sftp-toggle').classList.toggle('on', on);
    $('#sftp-toggle').setAttribute('aria-pressed', String(on));
    store.set('sftpOpen', on ? '1' : '0');
    window.dispatchEvent(new Event('resize'));
    if (on) refreshForTab();
  }
  window.toggleSftp = () => setOpen(panel.hidden);
  $('#sftp-toggle').onclick = () => setOpen(panel.hidden);
  panel.style.setProperty('--sftp-w', store.get('sftpW', '420') + 'px');
  const split = $('#sftp-split');
  split.addEventListener('pointerdown', (e) => {
    split.setPointerCapture(e.pointerId); split.classList.add('drag');
    const body = $('.ssh-body').getBoundingClientRect();
    const move = (ev) => {
      const w = Math.max(300, Math.min(body.width * 0.7, body.right - ev.clientX));
      panel.style.setProperty('--sftp-w', w + 'px');
    };
    const up = () => {
      split.classList.remove('drag');
      split.removeEventListener('pointermove', move); split.removeEventListener('pointerup', up);
      store.set('sftpW', String(parseInt(getComputedStyle(panel).width, 10)));
      window.dispatchEvent(new Event('resize'));
    };
    split.addEventListener('pointermove', move); split.addEventListener('pointerup', up);
  });

  // ================================================================ listing
  async function load(dir, keepSel) {
    if (!ready()) return renderOffline();
    const s = st();
    loading = true; $('#sf-refresh').classList.add('spin');
    const r = await hx.sftp.list(conn(), dir || s.path || '.');
    loading = false; $('#sf-refresh').classList.remove('spin');
    if (r.error) { $('#sf-st').textContent = '✕ ' + r.error; if (!s.path) renderOffline(r.error); return; }
    const changed = s.path !== r.path;
    s.path = r.path;
    if (changed && !keepSel) { s.sel.clear(); s.cursor = null; }
    entries = r.entries;
    $('#sf-path').value = r.path;
    render();
  }
  function renderOffline(msg) {
    entries = []; view = [];
    listEl.innerHTML = `<div class="sf-empty">${msg ? esc(msg) : tab ? 'brak połączenia — połącz sesję w tej zakładce' : 'otwórz sesję SSH, aby przeglądać pliki'}</div>`;
    $('#sf-path').value = '';
    $('#sf-st').textContent = '—'; $('#sf-sel').textContent = '';
  }
  function sorted() {
    const hidden = $('#sf-hidden').checked;
    const list = entries.filter((e) => hidden || !e.name.startsWith('.'));
    const isD = (e) => e.type === 'd' || e.type === 'ld';
    list.sort((a, b) => {
      if (isD(a) !== isD(b)) return isD(a) ? -1 : 1;
      let r = 0;
      if (sortKey === 'size') r = a.size - b.size;
      else if (sortKey === 'mtime') r = a.mtime - b.mtime;
      else r = a.name.localeCompare(b.name, 'pl', { numeric: true, sensitivity: 'base' });
      return r * sortDir;
    });
    return list;
  }
  function render() {
    const s = st(); if (!s) return;
    view = sorted();
    const up = s.path !== '/' ? `<div class="sf-row d" data-name=".."><span class="nm"><span class="ic">↰</span><span>..</span></span><span class="sz"></span><span class="mt"></span><span class="pm"></span></div>` : '';
    listEl.innerHTML = up + view.map((e) => {
      const icon = e.type === 'd' ? '▸' : e.type === 'ld' ? '⇢' : e.type === 'l' ? '↪' : '·';
      return `<div class="sf-row ${e.type}${s.sel.has(e.name) ? ' sel' : ''}${s.cursor === e.name ? ' cur' : ''}" data-name="${esc(e.name)}" draggable="false" title="${esc(e.name)}${e.target ? ' → ' + esc(e.target) : ''}">
        <span class="nm"><span class="ic">${icon}</span><span>${esc(e.name)}</span>${e.target ? `<span class="lk">→ ${esc(e.target)}</span>` : ''}</span>
        <span class="sz">${e.type === 'f' || e.type === 'l' ? human(e.size) : ''}</span>
        <span class="mt">${when(e.mtime)}</span>
        <span class="pm">${e.perms}</span>
      </div>`;
    }).join('') + (view.length ? '' : '<div class="sf-empty">pusty katalog — przeciągnij tu pliki, aby wysłać</div>');
    document.querySelectorAll('.sf-cols [data-sort]').forEach((b) => {
      b.classList.toggle('on', b.dataset.sort === sortKey);
      b.textContent = b.textContent.replace(/ [▲▼]$/, '') + (b.dataset.sort === sortKey ? (sortDir > 0 ? ' ▲' : ' ▼') : '');
    });
    const dirs = view.filter((e) => e.type === 'd' || e.type === 'ld').length;
    const files = view.length - dirs;
    $('#sf-st').textContent = `${dirs} folderów · ${files} plików · ${human(view.filter((e) => e.type === 'f').reduce((a, e) => a + e.size, 0))}`;
    renderSel();
  }
  function renderSel() {
    const s = st(); if (!s) return;
    const sel = selected();
    $('#sf-sel').textContent = sel.length ? `zaznaczono ${sel.length}${sel.some((e) => e.type === 'f') ? ' · ' + human(sel.filter((e) => e.type === 'f').reduce((a, e) => a + e.size, 0)) : ''}` : '';
    $('#sf-download').disabled = !sel.length;
  }
  const selected = () => { const s = st(); return s ? view.filter((e) => s.sel.has(e.name)) : []; };
  const full = (name) => pjoin(st().path, name);

  function refreshForTab() {
    if (panel.hidden) return;
    if (!ready()) return renderOffline();
    const s = st();
    load(s.path || '.', true);
  }

  window.addEventListener('ssh-active', (e) => { tab = e.detail; if (!panel.hidden) refreshForTab(); });
  window.addEventListener('ssh-cwd', (e) => {
    if (!tab || e.detail.tid !== tab.tid || panel.hidden || !$('#sf-follow').checked) return;
    if (st().path !== e.detail.cwd) load(e.detail.cwd);
  });

  // ================================================================ selection + navigation
  let anchor = null;
  function selectRow(name, ev) {
    const s = st();
    if (name === '..') { s.sel.clear(); s.cursor = null; paintSel(); return; }
    if (ev?.shiftKey && anchor) {
      const names = view.map((e) => e.name);
      const [a, b] = [names.indexOf(anchor), names.indexOf(name)].sort((x, y) => x - y);
      if (!ev.ctrlKey) s.sel.clear();
      names.slice(a, b + 1).forEach((n) => s.sel.add(n));
    } else if (ev?.ctrlKey) {
      s.sel.has(name) ? s.sel.delete(name) : s.sel.add(name);
      anchor = name;
    } else {
      s.sel.clear(); s.sel.add(name); anchor = name;
    }
    s.cursor = name;
    paintSel();
  }
  // update selection classes in place (re-rendering would break dblclick / focus)
  function paintSel() {
    const s = st();
    listEl.querySelectorAll('.sf-row').forEach((r) => {
      r.classList.toggle('sel', s.sel.has(r.dataset.name));
      r.classList.toggle('cur', s.cursor === r.dataset.name);
    });
    renderSel();
  }
  async function openEntry(name) {
    if (name === '..') return load(parent(st().path));
    const e = entries.find((x) => x.name === name); if (!e) return;
    if (e.type === 'd' || e.type === 'ld') return load(full(name));
    editRemote(full(name));
  }
  listEl.addEventListener('mousedown', (ev) => {
    const row = ev.target.closest('.sf-row'); if (!row) return;
    if (ev.button === 2 && st().sel.has(row.dataset.name)) return; // keep multi-selection for the menu
    selectRow(row.dataset.name, ev);
    if (ev.shiftKey) ev.preventDefault(); // no text selection on shift-click
    listEl.focus({ preventScroll: true });
  });
  listEl.addEventListener('dblclick', (ev) => { const row = ev.target.closest('.sf-row'); if (row) openEntry(row.dataset.name); });
  listEl.addEventListener('keydown', (ev) => {
    if (!ready()) return;
    const s = st();
    const names = view.map((e) => e.name);
    const i = names.indexOf(s.cursor);
    const k = ev.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      ev.preventDefault();
      const n = names[Math.max(0, Math.min(names.length - 1, i + (k === 'ArrowDown' ? 1 : -1)))];
      if (n) { selectRow(n, ev.shiftKey ? { shiftKey: true } : null); listEl.querySelector('.sf-row.cur')?.scrollIntoView({ block: 'nearest' }); }
    } else if (k === 'Enter' && s.cursor) { ev.preventDefault(); openEntry(s.cursor); }
    else if (k === 'Backspace') { ev.preventDefault(); load(parent(s.path)); }
    else if (k === 'Delete') { ev.preventDefault(); action('delete'); }
    else if (k === 'F2') { ev.preventDefault(); action('rename'); }
    else if (k === 'F5') { ev.preventDefault(); load(); }
    else if (ev.ctrlKey && k.toLowerCase() === 'a') { ev.preventDefault(); view.forEach((e) => s.sel.add(e.name)); paintSel(); }
    else if (ev.ctrlKey && k.toLowerCase() === 'd') { ev.preventDefault(); action('download'); }
  });
  document.querySelectorAll('.sf-cols [data-sort]').forEach((b) => {
    b.onclick = () => {
      if (sortKey === b.dataset.sort) sortDir = -sortDir; else { sortKey = b.dataset.sort; sortDir = 1; }
      store.set('sfSort', sortKey); store.set('sfSortDir', String(sortDir));
      render();
    };
  });
  $('#sf-hidden').onchange = () => { store.set('sfHidden', $('#sf-hidden').checked ? '1' : '0'); render(); };
  $('#sf-follow').onchange = () => store.set('sfFollow', $('#sf-follow').checked ? '1' : '0');
  $('#sf-up').onclick = () => ready() && load(parent(st().path));
  $('#sf-home').onclick = () => ready() && load('.');
  $('#sf-refresh').onclick = () => ready() && load();
  $('#sf-path-form').addEventListener('submit', (e) => { e.preventDefault(); if (ready()) load($('#sf-path').value.trim() || '/'); });

  // ================================================================ actions
  async function action(a) {
    if (!ready()) return;
    const s = st();
    const sel = selected();
    const one = sel.length === 1 ? sel[0] : null;
    const c = conn();
    let r;
    switch (a) {
      case 'download': {
        if (!sel.length) return;
        r = await downloadTracked(c, sel.map((e) => full(e.name)));
        break;
      }
      case 'upload':
      case 'uploadDir': {
        const files = await hx.sftp.pickUpload(a === 'uploadDir');
        if (!files.length) return;
        r = await hx.sftp.upload(c, files, s.path);
        break;
      }
      case 'mkdir': {
        const name = await ask({ title: '// NOWY FOLDER', label: `w ${s.path}`, value: 'nowy-folder', ok: 'UTWÓRZ' });
        if (!name) return;
        r = await hx.sftp.mkdir(c, full(name));
        if (!r.error) { s.sel = new Set([name]); s.cursor = name; }
        break;
      }
      case 'touch': {
        const name = await ask({ title: '// NOWY PLIK', label: `w ${s.path}`, value: 'nowy.txt', ok: 'UTWÓRZ', selectBase: true });
        if (!name) return;
        r = await hx.sftp.touch(c, full(name));
        if (!r.error) { await load(); return editRemote(full(name)); }
        break;
      }
      case 'rename': {
        if (!one) return;
        const name = await ask({ title: '// ZMIEŃ NAZWĘ', label: one.name, value: one.name, ok: 'ZMIEŃ', selectBase: one.type === 'f' });
        if (!name || name === one.name) return;
        r = await hx.sftp.rename(c, full(one.name), name.startsWith('/') ? name : full(name));
        if (!r.error) { s.sel = new Set([name]); s.cursor = name; }
        break;
      }
      case 'chmod': {
        if (!sel.length) return;
        const cur = (sel[0].mode & 0o777).toString(8).padStart(3, '0');
        const v = await ask({ title: '// UPRAWNIENIA (chmod)', label: sel.length === 1 ? sel[0].name : `${sel.length} elementów`, value: cur, hint: '644 = rw-r--r--   755 = rwxr-xr-x   600 = rw-------', ok: 'ZASTOSUJ' });
        if (!v) return;
        if (!/^[0-7]{3,4}$/.test(v)) { setCmd('chmod: podaj liczbę ósemkową, np. 644'); return; }
        r = await hx.sftp.chmod(c, sel.map((e) => full(e.name)), parseInt(v, 8));
        break;
      }
      case 'delete': {
        if (!sel.length) return;
        const dirs = sel.filter((e) => e.type === 'd').length;
        if (!await h3xConfirm(`Usunąć na serwerze ${sel.length === 1 ? `„${sel[0].name}”` : sel.length + ' elementów'}?${dirs ? '\nFoldery zostaną usunięte razem z zawartością!' : ''}\nTej operacji nie da się cofnąć.`)) return;
        r = await hx.sftp.remove(c, sel.map((e) => full(e.name)));
        if (!r.error) s.sel.clear();
        break;
      }
      case 'edit': if (one && one.type !== 'd') editRemote(full(one.name)); return;
      case 'external': {
        if (!one || one.type === 'd') return;
        r = await hx.sftp.openExternal(c, full(one.name));
        if (!r.error) setCmd(`sftp: otwarto ${one.name} — zmiany zapisane w programie wrócą na serwer automatycznie`);
        break;
      }
      case 'copyPath': await navigator.clipboard.writeText(one ? full(one.name) : s.path); setCmd('skopiowano ścieżkę'); return;
      case 'cd': {
        const target = one && (one.type === 'd' || one.type === 'ld') ? full(one.name) : s.path;
        window.sshBridge?.sendToTerminal(`cd ${shq(target)}\r`);
        return;
      }
      case 'refresh': return load();
      default: return;
    }
    if (r?.error) { setCmd('sftp: ' + r.error); $('#sf-st').textContent = '✕ ' + r.error; }
    if (!r?.canceled) load(null, true);
  }
  $('#sf-upload').onclick = () => action('upload');
  $('#sf-download').onclick = () => action('download');
  $('#sf-mkdir').onclick = () => action('mkdir');

  let menuToken = 0;
  function showMenu() {
    if (!ready()) return;
    const sel = selected();
    const one = sel.length === 1 ? sel[0] : null;
    const isFile = one && one.type !== 'd' && one.type !== 'ld';
    hx.sftp.menu(++menuToken, [
      { label: 'Edytuj w H3XDE5K', action: 'edit', enabled: !!isFile },
      { label: 'Otwórz w programie (auto-zapis na serwer)', action: 'external', enabled: !!isFile },
      '-',
      { label: 'Pobierz…', action: 'download', enabled: sel.length > 0 },
      { label: 'Wyślij pliki…', action: 'upload' },
      { label: 'Wyślij folder…', action: 'uploadDir' },
      '-',
      { label: 'Nowy folder…', action: 'mkdir' },
      { label: 'Nowy plik…', action: 'touch' },
      { label: 'Zmień nazwę… (F2)', action: 'rename', enabled: !!one },
      { label: 'Uprawnienia (chmod)…', action: 'chmod', enabled: sel.length > 0 },
      '-',
      { label: 'Kopiuj ścieżkę', action: 'copyPath' },
      { label: 'cd tutaj w terminalu', action: 'cd' },
      { label: 'Odśwież (F5)', action: 'refresh' },
      '-',
      { label: 'Usuń… (Del)', action: 'delete', enabled: sel.length > 0 }
    ]);
  }
  hx.sftp.onMenu(({ token, action: a }) => { if (token === menuToken) action(a); });
  $('#sf-more').onclick = showMenu;
  listEl.addEventListener('contextmenu', (e) => { e.preventDefault(); showMenu(); });

  // drag & drop from Explorer → upload (onto a folder row = into that folder)
  let dropRow = null;
  listEl.addEventListener('dragover', (e) => {
    if (!ready() || !e.dataTransfer.types.includes('Files')) return;
    e.preventDefault(); e.stopPropagation();
    listEl.classList.add('drop');
    const row = e.target.closest('.sf-row.d, .sf-row.ld');
    if (row !== dropRow) { dropRow?.classList.remove('droptarget'); dropRow = row && row.dataset.name !== '..' ? row : null; dropRow?.classList.add('droptarget'); }
  });
  listEl.addEventListener('dragleave', (e) => { if (!listEl.contains(e.relatedTarget)) { listEl.classList.remove('drop'); dropRow?.classList.remove('droptarget'); dropRow = null; } });
  listEl.addEventListener('drop', async (e) => {
    e.preventDefault(); e.stopPropagation();
    listEl.classList.remove('drop');
    const dir = dropRow ? full(dropRow.dataset.name) : st().path;
    dropRow?.classList.remove('droptarget'); dropRow = null;
    const files = [...e.dataTransfer.files].map((f) => hx.launcher.pathForFile(f)).filter(Boolean);
    if (!files.length || !ready()) return;
    const r = await hx.sftp.upload(conn(), files, dir);
    if (r?.error) setCmd('sftp: ' + r.error);
    load(null, true);
  });

  // ================================================================ transfers
  const xfers = new Map();
  function renderXfers() {
    const list = [...xfers.values()].slice(-8).reverse();
    $('#sf-xfers').innerHTML = list.map((x) => {
      const pct = x.total ? Math.round((x.done / x.total) * 100) : (x.state === 'done' ? 100 : 0);
      const meta = x.state === 'error' ? x.error : x.state === 'done'
        ? `${human(x.total)} · gotowe${x.localDir ? ' · <button type="button" class="x" data-open="' + esc(x.id) + '">pokaż ▸</button>' : ''}`
        : `${pct}% · ${human(x.rate || 0)}/s`;
      return `<div class="xf ${x.state}"><span>${x.kind === 'up' ? '⬆' : '⬇'}</span><span class="nm" title="${esc(x.label)}">${esc(x.label)}${x.files > 1 ? ` (${x.files})` : ''}</span><span class="meta">${meta}</span><div class="bar"><div style="width:${pct}%"></div></div></div>`;
    }).join('');
  }
  $('#sf-xfers').addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) hx.sftp.showLocal(xfers.get(b.dataset.open)?.localDir); });
  hx.sftp.onProgress((x) => {
    const prev = xfers.get(x.id) || {};
    xfers.set(x.id, { ...prev, ...x });
    if (x.state !== 'run') setCmd(`sftp ${x.kind === 'up' ? 'put' : 'get'} ${x.label}: ${x.state === 'done' ? 'OK' : x.error}`);
    renderXfers();
  });
  // remember where downloads went (for "pokaż")
  async function downloadTracked(c, remotes) {
    const r = await hx.sftp.download(c, remotes);
    if (r?.id && r.localDir) { const x = xfers.get(r.id); if (x) { x.localDir = r.localDir; renderXfers(); } }
    return r;
  }
  hx.sftp.onSynced(({ remote, error }) => setCmd(error ? `sftp: błąd zapisu ${remote}: ${error}` : `sftp: zapisano zmiany → ${remote}`));

  // ================================================================ remote file editor
  const fe = $('#fe-modal');
  const ta = $('#fe-ta');
  let feFile = null; let feConn = null; let feOrig = '';
  async function editRemote(remote) {
    if (!ready()) return;
    setCmd(`sftp get ${remote}`);
    const r = await hx.sftp.readText(conn(), remote);
    if (r.error) {
      if (await h3xConfirm(`${r.error}\n\nOtworzyć plik w domyślnym programie Windows? Zapisane zmiany wrócą na serwer automatycznie.`)) {
        const x = await hx.sftp.openExternal(conn(), remote);
        if (x?.error) setCmd('sftp: ' + x.error);
      }
      return;
    }
    feFile = remote; feConn = conn(); feOrig = r.text;
    ta.value = r.text;
    $('#fe-title').textContent = `// ${tab.label}:${remote}`;
    $('#fe-state').textContent = '';
    $('#fe-info').textContent = `${r.text.split('\n').length} linii · ${human(new Blob([r.text]).size)} · UTF-8`;
    fe.hidden = false;
    ta.focus(); ta.setSelectionRange(0, 0); ta.scrollTop = 0;
    setCmd(`vim ${remote}`);
  }
  const dirty = () => ta.value !== feOrig;
  ta.addEventListener('input', () => { $('#fe-state').textContent = dirty() ? '○ niezapisane' : ''; });
  async function feSave() {
    if (!feFile) return;
    $('#fe-state').textContent = 'zapisywanie…';
    const r = await hx.sftp.writeText(feConn, feFile, ta.value);
    if (r.error) { $('#fe-state').textContent = '✕ ' + r.error; return; }
    feOrig = ta.value;
    const t = new Date();
    $('#fe-state').textContent = `● zapisano ${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`;
    setCmd(`sftp put ${feFile}: OK`);
    if (!panel.hidden) load(null, true);
  }
  async function feClose() {
    if (dirty() && !await h3xConfirm('Masz niezapisane zmiany. Zamknąć bez zapisywania?')) return;
    fe.hidden = true; feFile = null;
    window.sshBridge?.activeTab()?.term.focus();
  }
  $('#fe-save').onclick = feSave;
  $('#fe-close').onclick = feClose;
  fe.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); feClose(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); feSave(); }
    else if (e.key === 'Tab' && e.target === ta) { e.preventDefault(); document.execCommand('insertText', false, '  '); }
  });

  // ================================================================ init
  renderOffline();
  if (store.get('sftpOpen', '0') === '1') setOpen(true);
})();
