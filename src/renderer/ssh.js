'use strict';
/* global hx, Terminal, FitAddon, WebLinksAddon */
// SSH view: session manager, terminal tabs (xterm.js), dialogs.
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } }
  };
  const setCmd = (t) => { $('#cmd-line').textContent = t; };
  const pad = (n) => String(n).padStart(2, '0');

  // ================================================================ views
  function setView(v) {
    if (!['dash', 'ssh', 'cyber', 'term'].includes(v)) v = 'dash';
    const ssh = v === 'ssh';
    ['dash', 'ssh', 'cyber', 'term'].forEach((x) => { $('#view-' + x).hidden = x !== v; });
    window.dispatchEvent(new CustomEvent('h3x-view', { detail: v }));
    document.querySelectorAll('.view-btn').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
    store.set('view', v);
    if (ssh) requestAnimationFrame(() => { fitActive(); activeTab()?.term.focus(); });
  }
  window.setView = setView;
  document.querySelectorAll('.view-btn').forEach((b) => { b.onclick = () => setView(b.dataset.view); });

  // ================================================================ sessions
  let sessions = [];
  let collapsed = new Set(JSON.parse(store.get('sshCollapsed', '[]')));
  const ICON = {
    play: '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>',
    edit: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    copy: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><rect x="8" y="8" width="13" height="13"/><path d="M16 8V3H3v13h5"/></svg>',
    pin: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5M8 3h8l-1 7 3 3H6l3-3z"/></svg>',
    del: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>'
  };

  async function loadSessions() {
    sessions = await hx.ssh.sessions();
    renderTree();
    $('#ss-folders').innerHTML = [...new Set(sessions.map((s) => s.folder).filter(Boolean))].map((f) => `<option value="${esc(f)}">`).join('');
  }
  function renderTree() {
    const q = $('#ssh-q').value.trim().toLowerCase();
    const list = sessions.filter((s) => !q || `${s.name} ${s.host} ${s.username} ${s.folder}`.toLowerCase().includes(q));
    const groups = new Map();
    list.forEach((s) => { const f = s.folder || ''; if (!groups.has(f)) groups.set(f, []); groups.get(f).push(s); });
    const folders = [...groups.keys()].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'pl')));
    const openCount = (id) => tabs.filter((t) => t.sessionId === id).length;
    $('#ssh-tree').innerHTML = folders.map((f) => {
      const items = groups.get(f).sort((a, b) => a.name.localeCompare(b.name, 'pl'));
      const isCol = collapsed.has(f) && !q;
      const head = `<button type="button" class="fold" data-fold="${esc(f)}" aria-expanded="${!isCol}">${isCol ? '▸' : '▾'} ${esc(f ? f.toUpperCase() : 'BEZ FOLDERU')}<span class="n">${items.length}</span></button>`;
      if (isCol) return head;
      return head + items.map((s) => {
        const n = openCount(s.id);
        return `<div class="sess" tabindex="0" data-id="${esc(s.id)}" title="podwójny klik / Enter = połącz">
          <span class="dot" style="${s.color ? `background:${esc(s.color)}` : ''}"></span>
          <span class="txt"><span class="nm">${esc(s.name)}</span><span class="hs">${esc(s.username ? s.username + '@' : '')}${esc(s.host)}${s.port !== 22 ? ':' + s.port : ''}</span></span>
          ${n ? `<span class="open">●${n > 1 ? n : ''}</span>` : ''}
          <span class="tools">
            <button type="button" class="ln-tool" data-act="go" aria-label="Połącz">${ICON.play}</button>
            <button type="button" class="ln-tool" data-act="edit" aria-label="Edytuj sesję">${ICON.edit}</button>
            <button type="button" class="ln-tool" data-act="dup" aria-label="Duplikuj sesję">${ICON.copy}</button>
            <button type="button" class="ln-tool" data-act="pin" aria-label="Przypnij do paska skrótów">${ICON.pin}</button>
            <button type="button" class="ln-tool del" data-act="del" aria-label="Usuń sesję">${ICON.del}</button>
          </span>
        </div>`;
      }).join('');
    }).join('') || `<div class="empty">${sessions.length ? 'brak wyników' : 'brak zapisanych sesji — kliknij <b class="c-acc">+</b>'}</div>`;
    $('#ssh-count').textContent = `${sessions.length} sesji`;
  }
  $('#ssh-q').addEventListener('input', renderTree);
  $('#ssh-tree').addEventListener('click', async (e) => {
    const fold = e.target.closest('[data-fold]');
    if (fold) {
      const f = fold.dataset.fold;
      collapsed.has(f) ? collapsed.delete(f) : collapsed.add(f);
      store.set('sshCollapsed', JSON.stringify([...collapsed]));
      return renderTree();
    }
    const row = e.target.closest('.sess'); if (!row) return;
    const id = row.dataset.id;
    const act = e.target.closest('[data-act]')?.dataset.act;
    const s = sessions.find((x) => x.id === id);
    if (act === 'go') openSession(id);
    else if (act === 'edit') openSessionDialog(s);
    else if (act === 'dup') { await hx.ssh.duplicate(id); loadSessions(); }
    else if (act === 'pin') {
      await hx.launcher.save({ name: s.name, path: 'ssh-session:' + id, args: '' });
      window.reloadLaunchers?.();
      setCmd(`pin "${s.name}" → pasek skrótów`);
    } else if (act === 'del') {
      if (!await h3xConfirm(`Usunąć sesję „${s.name}”? Zapisane hasło też zostanie usunięte.`)) return;
      await hx.ssh.remove(id); loadSessions();
    }
  });
  $('#ssh-tree').addEventListener('dblclick', (e) => {
    const row = e.target.closest('.sess'); if (row && !e.target.closest('[data-act]')) openSession(row.dataset.id);
  });
  $('#ssh-tree').addEventListener('keydown', (e) => {
    const row = e.target.closest('.sess'); if (!row || e.target !== row) return;
    if (e.key === 'Enter') { e.preventDefault(); openSession(row.dataset.id); }
    if (e.key === 'F2') { e.preventDefault(); openSessionDialog(sessions.find((x) => x.id === row.dataset.id)); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const rows = [...document.querySelectorAll('.sess')];
      rows[rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
    }
  });

  // ================================================================ session dialog
  const COLORS = ['', '#3dff9a', '#34e0e8', '#4db2ff', '#b9a3ff', '#ff4fd8', '#ff4458', '#ffa33a', '#fcee0a'];
  const ssModal = $('#ss-modal');
  let ssEditing = null;
  let ssColor = '';
  function renderColors() {
    $('#ss-colors').innerHTML = COLORS.map((c) => `<button type="button" role="radio" aria-checked="${c === ssColor}" class="${c === ssColor ? 'on' : ''}" data-c="${c}" aria-label="${c || 'brak koloru'}" style="${c ? `background:${c}` : ''}">${c ? '' : '∅'}</button>`).join('');
  }
  $('#ss-colors').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) { ssColor = b.dataset.c; renderColors(); } });
  function syncAuth() {
    const a = $('#ss-auth').value;
    $('#ss-pw-pane').hidden = a !== 'password';
    $('#ss-key-pane').hidden = a !== 'key';
  }
  $('#ss-auth').addEventListener('change', syncAuth);
  function openSessionDialog(s, preset) {
    ssEditing = s || null;
    const v = s || preset || {};
    $('#ss-title').textContent = s ? `// EDYTUJ SESJĘ: ${s.name}` : '// NOWA SESJA SSH';
    $('#ss-name').value = v.name || '';
    $('#ss-folder').value = v.folder || '';
    $('#ss-host').value = v.host || '';
    $('#ss-user').value = v.username || '';
    $('#ss-port').value = v.port || 22;
    $('#ss-auth').value = v.auth || 'password';
    $('#ss-pw').value = '';
    $('#ss-pp').value = '';
    $('#ss-key').value = v.keyPath || '';
    $('#ss-startup').value = v.startup || '';
    $('#ss-keepalive').checked = v.keepalive !== false;
    renderTunRows(v.tunnels || []);
    $('#ss-pw-state').textContent = s?.hasPassword ? '· zapisane ✓' : '';
    $('#ss-pp-state').textContent = s?.hasPassphrase ? '· zapisane ✓' : '';
    $('#ss-pw-forget').hidden = !s?.hasPassword;
    ssColor = v.color || '';
    renderColors(); syncAuth();
    ssModal.hidden = false;
    $('#ss-host').value ? $('#ss-name').focus() : $('#ss-host').focus();
  }
  const closeSs = () => { ssModal.hidden = true; };
  $('#ssh-new').onclick = () => openSessionDialog(null);

  // tunnels editor
  const TUN_HINT = { L: 'lokalny port → host:port widziany z serwera', R: 'port na serwerze → host:port u Ciebie', D: 'SOCKS5 proxy na lokalnym porcie (przeglądarka, curl)' };
  function tunRow(t = { type: 'L', bindPort: '', destHost: '', destPort: '' }) {
    return `<div class="tun-row">
      <select class="qk-sel" data-f="type" aria-label="Typ tunelu">
        <option value="L"${t.type === 'L' ? ' selected' : ''}>-L lokalny</option>
        <option value="R"${t.type === 'R' ? ' selected' : ''}>-R zdalny</option>
        <option value="D"${t.type === 'D' ? ' selected' : ''}>-D SOCKS</option>
      </select>
      <input type="number" data-f="bindPort" min="1" max="65535" placeholder="port" value="${esc(t.bindPort || '')}" aria-label="Port nasłuchu">
      <span class="arrow">→</span>
      <input type="text" data-f="destHost" placeholder="host docelowy" value="${esc(t.destHost || '')}" aria-label="Host docelowy" spellcheck="false">
      <input type="number" data-f="destPort" min="1" max="65535" placeholder="port" value="${esc(t.destPort || '')}" aria-label="Port docelowy">
      <button type="button" class="ln-tool del" data-tdel aria-label="Usuń tunel">✕</button>
      <span class="tun-hint">${TUN_HINT[t.type] || ''}</span>
    </div>`;
  }
  function syncTunRow(row) {
    const type = row.querySelector('[data-f=type]').value;
    row.classList.toggle('socks', type === 'D');
    row.querySelector('.tun-hint').textContent = TUN_HINT[type];
  }
  function renderTunRows(list) {
    $('#ss-tun').innerHTML = list.map(tunRow).join('');
    $('#ss-tun').querySelectorAll('.tun-row').forEach(syncTunRow);
  }
  function readTunRows() {
    return [...$('#ss-tun').querySelectorAll('.tun-row')].map((r) => {
      const g = (f) => r.querySelector(`[data-f=${f}]`).value.trim();
      return { type: g('type'), bindPort: g('bindPort'), destHost: g('destHost'), destPort: g('destPort'), bindHost: '127.0.0.1' };
    }).filter((t) => t.bindPort && (t.type === 'D' || (t.destHost && t.destPort)));
  }
  $('#ss-tun-add').onclick = () => { $('#ss-tun').insertAdjacentHTML('beforeend', tunRow()); syncTunRow($('#ss-tun').lastElementChild); $('#ss-tun').lastElementChild.querySelector('[data-f=bindPort]').focus(); };
  $('#ss-tun').addEventListener('click', (e) => { if (e.target.closest('[data-tdel]')) e.target.closest('.tun-row').remove(); });
  $('#ss-tun').addEventListener('change', (e) => { const r = e.target.closest('.tun-row'); if (r) syncTunRow(r); });
  $('#ss-cancel').onclick = closeSs;
  ssModal.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSs(); });
  ssModal.addEventListener('mousedown', (e) => { if (e.target === ssModal) closeSs(); });
  $('#ss-key-browse').onclick = async () => { const p = await hx.ssh.pickKey(); if (p) $('#ss-key').value = p; };
  $('#ss-pw-forget').onclick = async () => {
    await hx.ssh.forget(ssEditing.id);
    $('#ss-pw-state').textContent = ''; $('#ss-pw-forget').hidden = true;
    setCmd('ssh: zapisane hasło usunięte');
  };
  $('#ss-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const go = e.submitter?.dataset.go === '1';
    const host = $('#ss-host').value.trim();
    const session = {
      id: ssEditing?.id,
      name: $('#ss-name').value.trim() || host,
      folder: $('#ss-folder').value.trim(),
      host,
      port: $('#ss-port').value,
      username: $('#ss-user').value.trim(),
      auth: $('#ss-auth').value,
      keyPath: $('#ss-key').value.trim(),
      color: ssColor,
      startup: $('#ss-startup').value,
      keepalive: $('#ss-keepalive').checked,
      tunnels: readTunRows()
    };
    const secret = {};
    if (session.auth === 'password' && $('#ss-pw').value && $('#ss-pw-save').checked) secret.password = $('#ss-pw').value;
    if (session.auth === 'key' && $('#ss-pp').value) secret.passphrase = $('#ss-pp').value;
    const typedPw = session.auth === 'password' ? $('#ss-pw').value : '';
    const r = await hx.ssh.save(session, secret);
    if (r?.error) { setCmd('błąd: ' + r.error); return; }
    closeSs();
    await loadSessions();
    if (go) openSession(r.id, typedPw && !secret.password ? { password: typedPw } : {});
  });

  // ================================================================ password prompt
  const pwModal = $('#pw-modal');
  let pwResolve = null;
  function askSecret(kind, s, error) {
    return new Promise((resolve) => {
      pwResolve = resolve;
      $('#pw-title').textContent = kind === 'passphrase' ? `// HASŁO DO KLUCZA — ${s.name}` : `// HASŁO — ${s.username ? s.username + '@' : ''}${s.host}`;
      $('#pw-label').textContent = kind === 'passphrase' ? 'Hasło do klucza prywatnego' : 'Hasło';
      $('#pw-err').hidden = !error; $('#pw-err').textContent = error || '';
      $('#pw-in').value = '';
      pwModal.hidden = false;
      $('#pw-in').focus();
    });
  }
  function closePw(val) { pwModal.hidden = true; const r = pwResolve; pwResolve = null; r?.(val); }
  $('#pw-cancel').onclick = () => closePw(null);
  pwModal.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePw(null); });
  $('#pw-form').addEventListener('submit', (e) => { e.preventDefault(); closePw({ value: $('#pw-in').value, remember: $('#pw-save').checked }); });

  // ================================================================ terminals
  const tabs = [];
  let activeTid = null;
  let tidSeq = 0;
  let termFs = Number(store.get('termFs', 14));
  const activeTab = () => tabs.find((t) => t.tid === activeTid);
  const byConn = (connId) => tabs.find((t) => t.connId === connId);

  function cssVar(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  function termTheme() {
    return {
      background: cssVar('--well'), foreground: cssVar('--text'),
      cursor: cssVar('--acc'), cursorAccent: cssVar('--ink'),
      selectionBackground: cssVar('--acc') + '55', selectionForeground: cssVar('--text-hi'),
      black: '#1b1f24', red: '#ff5470', green: '#3dff9a', yellow: '#ffd23d', blue: '#4db2ff', magenta: '#ff4fd8', cyan: '#34e0e8', white: '#d6dde0',
      brightBlack: '#5c6773', brightRed: '#ff7a8f', brightGreen: '#7dffbe', brightYellow: '#ffe27a', brightBlue: '#82c8ff', brightMagenta: '#ff85e4', brightCyan: '#8af3ff', brightWhite: '#ffffff'
    };
  }
  window.addEventListener('h3x-theme', () => { tabs.forEach((t) => { t.term.options.theme = termTheme(); }); });
  window.h3xTermTheme = termTheme;

  // split view: two panes (L/R); the focused pane receives newly activated tabs
  let split = false; let paneL = null; let paneR = null; let focusPane = 'L';
  const visibleTabs = () => tabs.filter((t) => (split ? t.tid === paneL || t.tid === paneR : t.tid === activeTid));
  function fitActive() {
    if ($('#view-ssh').hidden) return;
    for (const t of visibleTabs()) { try { t.fit.fit(); } catch { /* not visible yet */ } }
  }
  function layout() {
    const terms = $('#ssh-terms');
    terms.classList.toggle('split', split);
    for (const t of tabs) {
      const side = split ? (t.tid === paneL ? 'left' : t.tid === paneR ? 'right' : null) : (t.tid === activeTid ? 'full' : null);
      t.el.hidden = !side;
      t.el.classList.toggle('left', side === 'left');
      t.el.classList.toggle('right', side === 'right');
      t.el.classList.toggle('focus', split && t.tid === activeTid);
    }
    $('#ssh-pane-hint').hidden = !(split && tabs.length && !paneR);
    $('#split-toggle').classList.toggle('on', split);
    $('#split-toggle').setAttribute('aria-pressed', String(split));
  }
  function setSplit(on) {
    split = on;
    if (on) {
      paneL = activeTid;
      paneR = tabs.find((t) => t.tid !== activeTid)?.tid ?? null;
      focusPane = paneR ? 'L' : 'R';
    } else { paneL = paneR = null; }
    store.set('sshSplit', on ? '1' : '0');
    layout(); renderTabs();
    requestAnimationFrame(() => { fitActive(); activeTab()?.term.focus(); });
  }
  new ResizeObserver(() => fitActive()).observe($('#ssh-terms'));

  function renderTabs() {
    $('#ssh-tabs').innerHTML = tabs.map((t) =>
      `<div class="stab${t.tid === activeTid ? ' on' : ''}${split && (t.tid === paneL || t.tid === paneR) && t.tid !== activeTid ? ' vis' : ''}" role="tab" aria-selected="${t.tid === activeTid}" tabindex="0" data-tid="${t.tid}" style="${t.color ? `--tabc:${esc(t.color)}` : ''}" title="${esc(t.label)}">
        <span class="st ${t.state}"></span><span>${esc(t.name)}</span>
        <button type="button" class="x" data-close="${t.tid}" aria-label="Zamknij zakładkę">✕</button>
      </div>`).join('');
    $('#ssh-empty').hidden = tabs.length > 0;
    const ready = tabs.filter((t) => t.state === 'ready').length;
    const badge = $('#ssh-badge');
    badge.hidden = !ready; badge.textContent = ready;
    renderStatus();
    renderTree();
  }
  function renderStatus() {
    const t = activeTab();
    if (!t) { $('#ssh-st').textContent = '—'; return; }
    const st = { ready: '● połączono', connecting: '○ łączenie…', closed: '✕ rozłączono' }[t.state] || t.state;
    let since = '';
    if (t.state === 'ready' && t.since) {
      const s = Math.floor((Date.now() - t.since) / 1000);
      since = ` · ${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
    }
    const tun = (t.tunnels || []).map((x) => `${x.state === 'ok' ? '⇄' : x.state === 'error' ? '✕' : '…'} ${x.spec}${x.active ? ` (${x.active})` : ''}${x.error ? ' — ' + x.error : ''}`).join('   ');
    $('#ssh-st').textContent = `${st} · ${t.label}${since}${tun ? ' · ' + tun : t.fp ? ' · ' + t.fp : ''}`;
    $('#ssh-st').title = [t.fp, ...(t.tunnels || []).map((x) => x.spec + (x.error ? ' — ' + x.error : ''))].filter(Boolean).join('\n');
  }
  setInterval(() => { if (!$('#view-ssh').hidden) renderStatus(); }, 1000);

  const emitActive = () => window.dispatchEvent(new CustomEvent('ssh-active', { detail: activeTab() || null }));
  const readyTabs = () => tabs.filter((x) => x.state === 'ready' && x.connId);
  window.sshBridge = {
    readyTabs,
    sendAll: (text) => { const r = readyTabs(); r.forEach((x) => hx.ssh.write(x.connId, text)); activeTab()?.term.focus(); return r.length; },
    activeTab: () => activeTab() || null,
    sendToTerminal: (text) => { const t = activeTab(); if (t?.connId && t.state === 'ready') { hx.ssh.write(t.connId, text); t.term.focus(); } }
  };
  function activate(tid) {
    if (split) {
      if (tid === paneL) focusPane = 'L';
      else if (tid === paneR) focusPane = 'R';
      else if (paneL == null) { paneL = tid; focusPane = 'L'; }
      else if (paneR == null || focusPane === 'R') { paneR = tid; focusPane = 'R'; }
      else paneL = tid;
    }
    activeTid = tid;
    layout();
    renderTabs();
    requestAnimationFrame(() => { fitActive(); activeTab()?.term.focus(); });
    const t = activeTab();
    if (t) setCmd(`ssh ${t.label}`);
    emitActive();
  }
  async function closeTab(tid) {
    const i = tabs.findIndex((t) => t.tid === tid); if (i < 0) return;
    const t = tabs[i];
    if (t.state === 'ready' && !await h3xConfirm(`Zamknąć połączenie „${t.name}”?`)) return;
    if (t.connId) await hx.ssh.close(t.connId);
    t.term.dispose(); t.el.remove();
    tabs.splice(i, 1);
    if (paneR === tid) { paneR = null; focusPane = 'L'; }
    if (paneL === tid) { paneL = paneR; paneR = null; focusPane = 'L'; }
    if (activeTid === tid) activeTid = (split ? paneL : null) ?? tabs[Math.min(i, tabs.length - 1)]?.tid ?? null;
    if (activeTid) activate(activeTid); else { layout(); renderTabs(); emitActive(); }
  }
  $('#ssh-tabs').addEventListener('click', (e) => {
    const c = e.target.closest('[data-close]');
    if (c) { e.stopPropagation(); closeTab(Number(c.dataset.close)); return; }
    const tab = e.target.closest('.stab'); if (tab) activate(Number(tab.dataset.tid));
  });
  $('#ssh-tabs').addEventListener('auxclick', (e) => { const tab = e.target.closest('.stab'); if (tab && e.button === 1) closeTab(Number(tab.dataset.tid)); });
  $('#ssh-tabs').addEventListener('keydown', (e) => { const tab = e.target.closest('.stab'); if (tab && e.key === 'Enter') activate(Number(tab.dataset.tid)); });

  function cycleTab(d) {
    if (!tabs.length) return;
    const i = tabs.findIndex((t) => t.tid === activeTid);
    activate(tabs[(i + d + tabs.length) % tabs.length].tid);
  }

  async function paste(t) {
    const text = await navigator.clipboard.readText();
    if (text) t.term.paste(text);
  }

  function openSession(id, opts = {}) {
    const s = sessions.find((x) => x.id === id);
    if (!s) return;
    setView('ssh');
    const el = document.createElement('div');
    el.className = 'term';
    $('#ssh-terms').appendChild(el);
    const term = new Terminal({
      fontFamily: "'JetBrains Mono', Consolas, monospace",
      fontSize: termFs,
      lineHeight: 1.15,
      cursorBlink: true,
      cursorStyle: 'block',
      scrollback: 10000,
      theme: termTheme(),
      allowProposedApi: false,
      rightClickSelectsWord: false,
      macOptionIsMeta: true
    });
    const fit = new FitAddon.FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon.WebLinksAddon((ev, uri) => { if (ev.ctrlKey) hx.openExternal(uri); }));
    term.open(el);
    term.textarea?.addEventListener('focus', () => { if (split && activeTid !== t.tid) activate(t.tid); });
    const label = `${s.username ? s.username + '@' : ''}${s.host}${s.port !== 22 ? ':' + s.port : ''}`;
    const t = { tid: ++tidSeq, sessionId: id, connId: null, term, fit, el, state: 'connecting', name: s.name, color: s.color, label, since: 0, fp: '' };
    tabs.push(t);

    term.onData((d) => {
      if (multi && t.state === 'ready' && t.connId) { readyTabs().forEach((x) => hx.ssh.write(x.connId, d)); return; }
      if (t.state === 'ready' && t.connId) hx.ssh.write(t.connId, d);
      else if (t.state === 'closed' && (d === '\r' || d === ' ')) connectTab(t);
    });
    // OSC 7 (file://host/path) — shells that report their cwd let SFTP follow the terminal
    term.parser.registerOscHandler(7, (data) => {
      try { const u = new URL(data); t.cwd = decodeURIComponent(u.pathname); window.dispatchEvent(new CustomEvent('ssh-cwd', { detail: { tid: t.tid, cwd: t.cwd } })); } catch { /* ignore */ }
      return true;
    });
    term.onResize(({ cols, rows }) => { if (t.connId) hx.ssh.resize(t.connId, cols, rows); });
    term.onSelectionChange(() => { if (term.hasSelection()) navigator.clipboard.writeText(term.getSelection()).catch(() => {}); });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); paste(t); });
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== 'keydown') return true;
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyC') { if (term.hasSelection()) navigator.clipboard.writeText(term.getSelection()); return false; }
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyV') { paste(t); return false; }
      if (e.ctrlKey && e.key === 'Tab') { cycleTab(e.shiftKey ? -1 : 1); return false; }
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyW') { closeTab(t.tid); return false; }
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyF') { window.toggleSftp?.(); return false; }
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyD') { setSplit(!split); return false; }
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyM') { setMulti(!multi); return false; }
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyS') { window.toggleSnippets?.(); return false; }
      if (e.ctrlKey && !e.shiftKey && ['1', '2', '3', '4'].includes(e.key)) return false;
      return true;
    });
    activate(t.tid);
    document.fonts.load(`${termFs}px "JetBrains Mono"`).finally(() => { fitActive(); connectTab(t, opts); });
  }

  async function connectTab(t, opts = {}) {
    const s = sessions.find((x) => x.id === t.sessionId);
    if (!s) { t.term.writeln('\x1b[31m[sesja została usunięta]\x1b[0m'); return; }
    t.state = 'connecting'; renderTabs();
    t.term.writeln(`\x1b[2m> ssh ${t.label} (${{ password: 'hasło', key: 'klucz', agent: 'agent', pageant: 'pageant' }[s.auth]}) …\x1b[0m`);
    setCmd(`ssh ${t.label}`);
    const r = await hx.ssh.connect(t.sessionId, { cols: t.term.cols, rows: t.term.rows, ...opts });
    if (!tabs.includes(t)) { if (r.connId) hx.ssh.close(r.connId); return; }
    if (r.need) {
      const ans = await askSecret(r.need, s, r.error);
      if (!ans) { t.state = 'closed'; t.term.writeln('\x1b[33m[anulowano] Enter = połącz ponownie\x1b[0m'); renderTabs(); return; }
      return connectTab(t, r.need === 'password' ? { password: ans.value, remember: ans.remember } : { passphrase: ans.value, remember: ans.remember });
    }
    if (r.error) {
      t.state = 'closed';
      t.term.writeln(`\x1b[31m[błąd] ${r.error}\x1b[0m`);
      t.term.writeln('\x1b[2mEnter = spróbuj ponownie\x1b[0m');
      renderTabs();
      return;
    }
    t.connId = r.connId; t.fp = r.fingerprint; t.state = 'ready'; t.since = Date.now();
    renderTabs();
    if (t.tid === activeTid) emitActive();
    fitActive();
    hx.ssh.resize(t.connId, t.term.cols, t.term.rows);
    if (t.tid === activeTid) t.term.focus();
    if (opts.remember === false || (opts.password && !opts.remember)) { /* not stored */ }
    loadSessions(); // refresh "hasło zapisane" state
  }

  hx.ssh.onData(({ connId, data }) => { byConn(connId)?.term.write(data); });
  hx.ssh.onStatus(({ connId, state, message }) => {
    const t = byConn(connId); if (!t) return;
    if (state === 'closed' || state === 'error') {
      const was = t.state;
      t.state = 'closed'; t.connId = null;
      if (was === 'ready') t.term.writeln(`\r\n\x1b[33m[rozłączono: ${message}] Enter = połącz ponownie\x1b[0m`);
      renderTabs();
      if (t.tid === activeTid) emitActive();
    }
  });
  hx.ssh.onTunnels(({ connId, list }) => { const t = byConn(connId); if (t) { t.tunnels = list; renderStatus(); } });
  $('#split-toggle').onclick = () => setSplit(!split);

  // MULTI: mirror keystrokes to every connected session
  let multi = false;
  function setMulti(on) {
    multi = on && readyTabs().length > 0;
    $('#multi-toggle').classList.toggle('on', multi);
    $('#multi-toggle').setAttribute('aria-pressed', String(multi));
    $('#multi-bar').hidden = !multi;
    $('#multi-n').textContent = readyTabs().length;
    if (on && !multi) setCmd('MULTI: brak połączonych sesji');
    requestAnimationFrame(() => { fitActive(); activeTab()?.term.focus(); });
  }
  $('#multi-toggle').onclick = () => setMulti(!multi);
  setInterval(() => { if (multi) { const n = readyTabs().length; $('#multi-n').textContent = n; if (!n) setMulti(false); } }, 1000);
  $('#ssh-pane-hint').onclick = () => { focusPane = 'R'; };

  // import sessions from PuTTY / MobaXterm
  const impPop = $('#ssh-imp-pop');
  $('#ssh-import').onclick = (e) => { e.stopPropagation(); impPop.hidden = !impPop.hidden; };
  document.addEventListener('mousedown', (e) => { if (!impPop.hidden && !e.target.closest('#ssh-imp-wrap')) impPop.hidden = true; });
  impPop.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-imp]'); if (!b) return;
    impPop.hidden = true;
    setCmd('import sesji: ' + b.textContent);
    const r = await hx.ssh.importSessions(b.dataset.imp);
    if (r?.canceled) return;
    if (r?.error) { await h3xAlert('Import nie powiódł się: ' + r.error); return; }
    await loadSessions();
    await h3xAlert(r.found ? `${r.source}: znaleziono ${r.found} sesji SSH\n• dodano: ${r.added}\n• pominięto (już istnieją): ${r.skipped}\n\nHasła nie są importowane — aplikacja zapyta o nie przy pierwszym połączeniu.` : `${r.source}: nie znaleziono sesji SSH.${b.dataset.imp === 'moba' ? '\n\nW MobaXterm możesz też wyeksportować sesje: Sessions → Export sessions (.mxtsessions) i użyć opcji „Z pliku…”.' : ''}`);
  });

  hx.ssh.onOpen((id) => { const s = sessions.find((x) => x.id === id); if (s) openSession(id); else loadSessions().then(() => openSession(id)); });

  // quick connect: user@host[:port]
  $('#ssh-quick').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = $('#ssh-quick-in').value.trim();
    const m = v.match(/^(?:([^@\s]+)@)?([^:\s]+)(?::(\d+))?$/);
    if (!m) { setCmd('ssh: format user@host[:port]'); return; }
    const [, username = '', host, port = '22'] = m;
    let s = sessions.find((x) => x.host === host && String(x.port) === port && x.username === username);
    if (!s) {
      const r = await hx.ssh.save({ name: v, folder: 'Szybkie', host, port, username, auth: 'password' });
      await loadSessions();
      s = sessions.find((x) => x.id === r.id);
    }
    $('#ssh-quick-in').value = '';
    openSession(s.id);
  });

  // font size
  function applyTermFs() {
    store.set('termFs', String(termFs));
    tabs.forEach((t) => { t.term.options.fontSize = termFs; });
    fitActive();
  }
  $('#term-fs-up').onclick = () => { termFs = Math.min(28, termFs + 1); applyTermFs(); };
  $('#term-fs-down').onclick = () => { termFs = Math.max(9, termFs - 1); applyTermFs(); };

  // ================================================================ server stats bar
  const statsEl = $('#srv-stats');
  let statsOn = store.get('sshStats', '1') === '1';
  const human = (n) => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1024 && i < 4) { n /= 1024; i++; } return (i ? n.toFixed(n < 10 ? 1 : 0) : Math.round(n)) + ' ' + u[i]; };
  const lvl = (p) => (p >= 90 ? 'crit' : p >= 75 ? 'warn' : '');
  const meter = (label, pct, text, title = '') => `<span class="m ${lvl(pct)}" title="${esc(title)}"><span class="k">${label}</span><span class="mini"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></span><b>${text}</b></span>`;
  const statsCache = new Map();
  function upStr(s) { const d = Math.floor(s / 86400); const h = Math.floor(s / 3600) % 24; const m = Math.floor(s / 60) % 60; return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`; }
  function renderStats() {
    const t = activeTab();
    $('#stats-toggle').classList.toggle('on', statsOn);
    $('#stats-toggle').setAttribute('aria-pressed', String(statsOn));
    if (!statsOn || !t || t.state !== 'ready') { statsEl.hidden = true; return; }
    const st = statsCache.get(t.connId);
    statsEl.hidden = false;
    if (!st) { statsEl.innerHTML = '<span class="k">statystyki: pobieranie…</span>'; return; }
    if (st.error) { statsEl.innerHTML = `<span class="k">statystyki: ${esc(st.error)}</span>`; return; }
    const memPct = st.mem.total ? (st.mem.used / st.mem.total) * 100 : 0;
    const parts = [
      st.cpu != null ? meter('CPU', st.cpu, st.cpu + '%', st.cores ? `${st.cores} rdzeni` : '') : '<span class="m"><span class="k">CPU</span><b>…</b></span>',
      `<span class="m ${st.cores && st.load[0] > st.cores ? 'warn' : ''}"><span class="k">LOAD</span><b>${st.load.map((x) => x.toFixed(2)).join(' ')}</b></span>`,
      meter('RAM', memPct, `${human(st.mem.used)}/${human(st.mem.total)}`),
      st.swap.total ? meter('SWAP', (st.swap.used / st.swap.total) * 100, human(st.swap.used)) : '',
      ...st.disks.map((d) => meter(d.mount === '/' ? 'DISK /' : d.mount.length > 14 ? '…' + d.mount.slice(-12) : d.mount, d.pct, d.pct + '%', `${d.fs}: ${human(d.used)} z ${human(d.size)}`)),
      st.net ? `<span class="m"><span class="k">NET</span><b>↓${human(st.net.rx)}/s ↑${human(st.net.tx)}/s</b></span>` : '',
      `<span class="m"><span class="k">UP</span><b>${upStr(st.uptime)}</b></span>`,
      `<span class="os">${esc(st.host)} · ${esc(st.os)}</span>`
    ];
    statsEl.innerHTML = parts.join('');
  }
  let statsBusy = false;
  async function pollStats() {
    const t = activeTab();
    if (statsBusy || !statsOn || !t || t.state !== 'ready' || $('#view-ssh').hidden || document.hidden) return renderStats();
    statsBusy = true;
    const connId = t.connId;
    const r = await hx.ssh.stats(connId);
    statsBusy = false;
    statsCache.set(connId, r);
    renderStats();
  }
  $('#stats-toggle').onclick = () => { statsOn = !statsOn; store.set('sshStats', statsOn ? '1' : '0'); renderStats(); pollStats(); requestAnimationFrame(fitActive); };
  window.addEventListener('ssh-active', () => { renderStats(); pollStats(); requestAnimationFrame(fitActive); });
  setInterval(pollStats, 4000);

  hx.ssh.encryption().then((ok) => {
    const el = $('#ssh-enc');
    el.textContent = ok ? 'DPAPI ✓' : '⚠ bez szyfrowania';
    el.title = ok ? 'Hasła są szyfrowane przez Windows (DPAPI) i działają tylko na tym koncie' : 'Szyfrowanie systemowe niedostępne — hasła nie będą zapisywane';
    if (!ok) { $('#ss-pw-save').checked = false; $('#ss-pw-save').disabled = true; $('#pw-save').checked = false; $('#pw-save').disabled = true; }
  });

  window.addEventListener('beforeunload', (e) => { if (tabs.some((t) => t.state === 'ready')) { /* sessions die with the window */ } });

  loadSessions();
  if (store.get('sshSplit', '0') === '1') setSplit(true);
  setView(store.get('view', 'dash'));
})();
