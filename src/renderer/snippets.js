'use strict';
/* global hx */
// Command snippets: insert into the active SSH session or broadcast to all connected ones.
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const setCmd = (t) => { $('#cmd-line').textContent = t; };
  let list = [];
  const pop = $('#snip-pop');

  async function load() { list = await hx.snippets.list(); render(); }
  async function persist() { list = await hx.snippets.save(list); render(); }

  function render() {
    const q = $('#snip-q').value.trim().toLowerCase();
    const items = list.filter((x) => !q || `${x.name} ${x.cmd} ${x.folder}`.toLowerCase().includes(q));
    const groups = new Map();
    for (const x of items) { const f = x.folder || ''; if (!groups.has(f)) groups.set(f, []); groups.get(f).push(x); }
    const folders = [...groups.keys()].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'pl')));
    $('#snip-list').innerHTML = folders.map((f) => `<div class="snip-fold">${esc((f || 'inne').toUpperCase())}</div>` + groups.get(f).map((x) => `
      <div class="snip" tabindex="0" data-id="${esc(x.id)}" title="${esc(x.cmd)}">
        <span class="nm">${esc(x.name)}${x.run ? '' : ' <span class="muted small">(bez Enter)</span>'}</span>
        <span class="cm">$ ${esc(x.cmd.split('\n')[0])}${x.cmd.includes('\n') ? ' …' : ''}</span>
        <span class="tools">
          <button type="button" class="ln-tool all" data-act="all" aria-label="Wyślij do wszystkich połączonych sesji" title="Wyślij do WSZYSTKICH połączonych sesji">⇉</button>
          <button type="button" class="ln-tool" data-act="edit" aria-label="Edytuj snippet">✎</button>
        </span>
      </div>`).join('')).join('') || '<div class="empty">brak snippetów — kliknij +</div>';
    $('#sn-folders').innerHTML = [...new Set(list.map((x) => x.folder).filter(Boolean))].map((f) => `<option value="${esc(f)}">`).join('');
  }

  const payload = (x) => x.cmd.replace(/\r?\n/g, '\r') + (x.run ? '\r' : '');
  function sendActive(x) {
    const t = window.sshBridge?.activeTab();
    if (!t || t.state !== 'ready') { setCmd('snippet: brak aktywnej, połączonej sesji SSH'); return; }
    hx.ssh.write(t.connId, payload(x));
    t.term.focus();
    setCmd(`snippet → ${t.name}: ${x.name}`);
  }
  async function sendAll(x) {
    const targets = window.sshBridge?.readyTabs() || [];
    if (!targets.length) { setCmd('snippet: brak połączonych sesji'); return; }
    const names = targets.map((t) => t.name).join(', ');
    if (!await h3xConfirm(`Wysłać „${x.name}” do ${targets.length} sesji?\n\n${names}\n\n$ ${x.cmd}`)) return;
    window.sshBridge.sendAll(payload(x));
    setCmd(`snippet ⇉ ${targets.length} sesji: ${x.name}`);
  }

  function toggle(force) {
    pop.hidden = force === undefined ? !pop.hidden : !force;
    $('#snip-toggle').classList.toggle('on', !pop.hidden);
    if (!pop.hidden) { $('#snip-q').value = ''; render(); $('#snip-q').focus(); }
  }
  window.toggleSnippets = () => { window.setView?.('ssh'); toggle(); };
  $('#snip-toggle').onclick = (e) => { e.stopPropagation(); toggle(); };
  document.addEventListener('mousedown', (e) => { if (!pop.hidden && !e.target.closest('#snip-wrap') && !e.target.closest('#sn-modal')) toggle(false); });
  $('#snip-q').addEventListener('input', render);
  $('#snip-q').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { toggle(false); window.sshBridge?.activeTab()?.term.focus(); }
    if (e.key === 'Enter') { const first = $('#snip-list .snip'); if (first) { e.preventDefault(); const x = list.find((s) => s.id === first.dataset.id); toggle(false); sendActive(x); } }
    if (e.key === 'ArrowDown') { e.preventDefault(); $('#snip-list .snip')?.focus(); }
  });
  $('#snip-list').addEventListener('keydown', (e) => {
    const row = e.target.closest('.snip'); if (!row) return;
    if (e.key === 'Enter') { e.preventDefault(); row.click(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); let n = row.nextElementSibling; while (n && !n.classList.contains('snip')) n = n.nextElementSibling; n?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); let n = row.previousElementSibling; while (n && !n.classList.contains('snip')) n = n.previousElementSibling; (n || $('#snip-q')).focus(); }
    if (e.key === 'Escape') toggle(false);
  });
  $('#snip-list').addEventListener('click', (e) => {
    const row = e.target.closest('.snip'); if (!row) return;
    const x = list.find((s) => s.id === row.dataset.id); if (!x) return;
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'edit') return openEditor(x);
    toggle(false);
    if (act === 'all') sendAll(x); else sendActive(x);
  });

  // editor dialog
  const modal = $('#sn-modal');
  let editing = null;
  function openEditor(x) {
    editing = x || null;
    $('#sn-title').textContent = x ? '// EDYTUJ SNIPPET' : '// NOWY SNIPPET';
    $('#sn-name').value = x?.name || '';
    $('#sn-folder').value = x?.folder || '';
    $('#sn-cmd').value = x?.cmd || '';
    $('#sn-run').checked = x ? x.run : true;
    $('#sn-delete').hidden = !x;
    modal.hidden = false;
    $('#sn-name').focus();
  }
  const close = () => { modal.hidden = true; };
  $('#snip-add').onclick = () => openEditor(null);
  $('#sn-cancel').onclick = close;
  modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  $('#sn-delete').onclick = async () => {
    if (!await h3xConfirm(`Usunąć snippet „${editing.name}”?`)) return;
    list = list.filter((x) => x !== editing); close(); await persist();
  };
  $('#sn-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const item = { id: editing?.id, name: $('#sn-name').value.trim(), folder: $('#sn-folder').value.trim(), cmd: $('#sn-cmd').value.replace(/\s+$/, ''), run: $('#sn-run').checked };
    if (!item.name || !item.cmd) return;
    if (editing) Object.assign(editing, item); else list.push(item);
    close(); await persist();
    pop.hidden = false; $('#snip-toggle').classList.add('on');
  });

  load();
})();
