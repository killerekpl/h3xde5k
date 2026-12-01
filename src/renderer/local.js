'use strict';
/* global hx, Terminal, FitAddon, WebLinksAddon */
// TERMINAL view: local shells (PowerShell, cmd, WSL, Git Bash) in tabs.
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } }
  };
  const setCmd = (t) => { $('#cmd-line').textContent = t; };

  let shells = [];
  const tabs = [];
  let active = null;
  let seq = 0;
  let fs = Number(store.get('termFs', 14));
  const theme = () => (window.h3xTermTheme ? window.h3xTermTheme() : {});
  const act = () => tabs.find((t) => t.tid === active);
  const byPid = (id) => tabs.find((t) => t.pid === id);

  async function init() {
    const r = await hx.pty.shells();
    shells = r.shells || [];
    $('#pt-new').innerHTML = r.available
      ? shells.map((s) => `<button type="button" data-shell="${esc(s.id)}" title="Nowa karta: ${esc(s.name)}">+ ${esc(s.short)}</button>`).join('')
      : '<span class="muted small">terminal lokalny niedostępny</span>';
  }
  $('#pt-new').addEventListener('click', (e) => { const b = e.target.closest('[data-shell]'); if (b) open(b.dataset.shell); });

  function fit() {
    const t = act(); if (!t || $('#view-term').hidden) return;
    try { t.fit.fit(); } catch { /* hidden */ }
  }
  new ResizeObserver(fit).observe($('#pt-terms'));
  window.addEventListener('h3x-view', (e) => { if (e.detail === 'term') requestAnimationFrame(() => { fit(); act()?.term.focus(); if (!tabs.length && shells.length) open(shells[0].id); }); });
  window.addEventListener('h3x-theme', () => tabs.forEach((t) => { t.term.options.theme = theme(); }));

  function render() {
    $('#pt-tabs').innerHTML = tabs.map((t) => `<div class="stab${t.tid === active ? ' on' : ''}" role="tab" tabindex="0" aria-selected="${t.tid === active}" data-tid="${t.tid}" title="${esc(t.name)}">
      <span class="st ${t.alive ? 'ready' : 'closed'}"></span><span>${esc(t.title)}</span>
      <button type="button" class="x" data-close="${t.tid}" aria-label="Zamknij kartę">✕</button></div>`).join('');
    $('#pt-empty').hidden = tabs.length > 0;
    const b = $('#pty-badge'); const n = tabs.filter((t) => t.alive).length;
    b.hidden = !n; b.textContent = n;
    const t = act();
    $('#pt-st').textContent = t ? `${t.alive ? '● działa' : '✕ zakończony'} · ${t.name}${t.procId ? ' · PID ' + t.procId : ''}` : '—';
  }
  function activate(tid) {
    active = tid;
    tabs.forEach((t) => { t.el.hidden = t.tid !== tid; });
    render();
    requestAnimationFrame(() => { fit(); act()?.term.focus(); });
  }
  function cycle(d) { if (!tabs.length) return; const i = tabs.findIndex((t) => t.tid === active); activate(tabs[(i + d + tabs.length) % tabs.length].tid); }
  async function close(tid) {
    const i = tabs.findIndex((t) => t.tid === tid); if (i < 0) return;
    const t = tabs[i];
    if (t.pid) await hx.pty.kill(t.pid);
    t.term.dispose(); t.el.remove(); tabs.splice(i, 1);
    if (active === tid) active = tabs[Math.min(i, tabs.length - 1)]?.tid ?? null;
    if (active) activate(active); else render();
  }
  $('#pt-tabs').addEventListener('click', (e) => {
    const c = e.target.closest('[data-close]'); if (c) { e.stopPropagation(); close(Number(c.dataset.close)); return; }
    const t = e.target.closest('.stab'); if (t) activate(Number(t.dataset.tid));
  });
  $('#pt-tabs').addEventListener('auxclick', (e) => { const t = e.target.closest('.stab'); if (t && e.button === 1) close(Number(t.dataset.tid)); });

  async function paste(t) { const x = await navigator.clipboard.readText(); if (x) t.term.paste(x); }

  async function start(t) {
    const r = await hx.pty.spawn(t.shellId, t.term.cols, t.term.rows);
    if (r.error) { t.term.writeln(`\x1b[31m[błąd] ${r.error}\x1b[0m`); t.alive = false; render(); return; }
    t.pid = r.id; t.procId = r.pid; t.alive = true; t.name = r.name;
    render();
    setCmd(`${r.name} (PID ${r.pid})`);
  }

  async function open(shellId) {
    window.setView?.('term');
    const sh = shells.find((s) => s.id === shellId) || shells[0];
    if (!sh) return;
    const el = document.createElement('div');
    el.className = 'term';
    $('#pt-terms').appendChild(el);
    const term = new Terminal({ fontFamily: "'JetBrains Mono', Consolas, monospace", fontSize: fs, lineHeight: 1.15, cursorBlink: true, scrollback: 10000, theme: theme() });
    const fitA = new FitAddon.FitAddon();
    term.loadAddon(fitA);
    term.loadAddon(new WebLinksAddon.WebLinksAddon((ev, uri) => { if (ev.ctrlKey) hx.openExternal(uri); }));
    term.open(el);
    const t = { tid: ++seq, shellId: sh.id, pid: null, procId: null, term, fit: fitA, el, alive: false, name: sh.name, title: sh.short };
    const same = tabs.filter((x) => x.shellId === sh.id).length;
    if (same) t.title = `${sh.short} ${same + 1}`;
    tabs.push(t);
    term.onData((d) => { if (t.alive && t.pid) hx.pty.write(t.pid, d); else if (!t.alive && d === '\r') { term.reset(); start(t); } });
    term.onResize(({ cols, rows }) => { if (t.pid) hx.pty.resize(t.pid, cols, rows); });
    term.onTitleChange((title) => { if (title) { t.title = title.replace(/^.*[\\/]/, '').slice(0, 28); render(); } });
    term.onSelectionChange(() => { if (term.hasSelection()) navigator.clipboard.writeText(term.getSelection()).catch(() => {}); });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); paste(t); });
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== 'keydown') return true;
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyC') { if (term.hasSelection()) navigator.clipboard.writeText(term.getSelection()); return false; }
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyV') { paste(t); return false; }
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyT') { open(t.shellId); return false; }
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyW') { close(t.tid); return false; }
      if (e.ctrlKey && e.key === 'Tab') { cycle(e.shiftKey ? -1 : 1); return false; }
      if (e.ctrlKey && !e.shiftKey && ['1', '2', '3', '4'].includes(e.key)) return false;
      // Ctrl+C copies when something is selected, otherwise it is SIGINT as usual
      if (e.ctrlKey && !e.shiftKey && e.code === 'KeyC' && term.hasSelection()) { navigator.clipboard.writeText(term.getSelection()); term.clearSelection(); return false; }
      if (e.ctrlKey && !e.shiftKey && e.code === 'KeyV') { paste(t); return false; }
      return true;
    });
    activate(t.tid);
    await document.fonts.load(`${fs}px "JetBrains Mono"`).catch(() => {});
    fit();
    start(t);
  }

  hx.pty.onData(({ id, data }) => byPid(id)?.term.write(data));
  hx.pty.onExit(({ id, code }) => {
    const t = byPid(id); if (!t) return;
    t.alive = false; t.pid = null;
    t.term.writeln(`\r\n\x1b[33m[proces zakończony, kod ${code}] Enter = uruchom ponownie · Ctrl+Shift+W = zamknij kartę\x1b[0m`);
    render();
  });

  // Ctrl+Shift+T anywhere in the TERMINAL view (also when no tab has focus)
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.code === 'KeyT' && !$('#view-term').hidden && !e.target.closest('.xterm')) { e.preventDefault(); open(shells[0]?.id); }
  });

  const applyFs = () => { store.set('termFs', String(fs)); tabs.forEach((t) => { t.term.options.fontSize = fs; }); fit(); };
  $('#pt-fs-up').onclick = () => { fs = Math.min(28, fs + 1); applyFs(); };
  $('#pt-fs-down').onclick = () => { fs = Math.max(9, fs - 1); applyFs(); };

  init().then(() => { if (!$('#view-term').hidden && !tabs.length && shells.length) open(shells[0].id); });
})();
