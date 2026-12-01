'use strict';
/* global hx */
// Dashboard layout: panels in columns — hide, drag between columns, resize column widths.
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } }
  };
  const PANELS = {
    weather: { name: 'POGODA', min: 250, fixed: true },
    network: { name: 'SIEĆ', min: 250, fixed: true },
    rss: { name: 'RSS', min: 260 },
    notes: { name: 'NOTATKI', min: 150 },
    editor: { name: 'EDYTOR', min: 300 }
  };
  const DEFAULT = { cols: [{ w: 300, p: ['weather', 'network'] }, { w: 470, p: ['rss'] }, { w: 205, p: ['notes'] }, { w: 560, p: ['editor'] }], hidden: [] };
  const root = $('#view-dash');
  const els = Object.fromEntries(Object.keys(PANELS).map((k) => [k, document.getElementById(k)]));
  const parking = document.createElement('div'); parking.hidden = true; document.body.appendChild(parking);
  let L = null;
  let editing = false;

  function valid(l) {
    if (!l || !Array.isArray(l.cols) || !l.cols.length) return null;
    const seen = new Set();
    const cols = l.cols.slice(0, 6).map((c) => ({ w: Math.max(80, Number(c.w) || 300), p: (c.p || []).filter((id) => PANELS[id] && !seen.has(id) && seen.add(id)) }));
    const hidden = (l.hidden || []).filter((id) => PANELS[id] && !seen.has(id) && seen.add(id));
    for (const id of Object.keys(PANELS)) if (!seen.has(id)) cols[cols.length - 1].p.push(id); // panels added in newer versions
    return { cols, hidden };
  }
  const clone = (x) => JSON.parse(JSON.stringify(x));
  function save() { store.set('dashLayout', JSON.stringify(L)); hx.cfg.apply({ layout: L }).catch?.(() => {}); }

  function colMin(c) { return Math.max(120, ...c.p.map((id) => PANELS[id].min)); }
  function render() {
    // park every panel, rebuild the columns, put panels back
    Object.values(els).forEach((el) => parking.appendChild(el));
    root.innerHTML = '';
    const tpl = [];
    L.cols.forEach((c, i) => {
      if (i) {
        const sp = document.createElement('div');
        sp.className = 'dsplit'; sp.dataset.i = String(i - 1); sp.title = 'przeciągnij, aby zmienić szerokość';
        root.appendChild(sp); tpl.push('6px');
      }
      const col = document.createElement('div');
      col.className = 'col dcol scroll'; col.dataset.c = String(i);
      for (const id of c.p) {
        const el = els[id];
        el.classList.toggle('fixed', !!PANELS[id].fixed);
        el.classList.toggle('flex', !PANELS[id].fixed);
        col.appendChild(el);
      }
      if (!c.p.length) col.innerHTML = `<div class="dempty">${editing ? 'pusta kolumna — upuść tu panel' : ''}</div>`;
      root.appendChild(col);
      tpl.push(c.p.length || editing ? `minmax(${c.p.length ? colMin(c) : 120}px, ${c.w}fr)` : '0px');
    });
    root.style.gridTemplateColumns = tpl.join(' ');
    root.classList.toggle('editing', editing);
    renderBar();
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }

  // ---------------------------------------------------------------- edit bar
  function renderBar() {
    const bar = $('#dash-bar');
    bar.hidden = !editing;
    if (!editing) return;
    bar.innerHTML = `<span class="c-acc"><b>▦ EDYCJA UKŁADU</b></span>
      <span class="muted">przeciągnij panel za <b class="c-acc">⠿</b> · szerokość: krawędź między kolumnami</span>
      <span class="grow"></span>
      ${L.hidden.length ? '<span class="muted">ukryte:</span>' + L.hidden.map((id) => `<button type="button" class="sf-btn" data-show="${id}">+ ${PANELS[id].name}</button>`).join('') : ''}
      <button type="button" class="sf-btn" id="dl-addcol"${L.cols.length >= 6 ? ' disabled' : ''}>+ KOLUMNA</button>
      <button type="button" class="sf-btn" id="dl-reset">RESET</button>
      <button type="button" class="btn-primary sm" id="dl-done">✓ GOTOWE</button>`;
    // per-panel handles
    for (const [id, el] of Object.entries(els)) {
      el.querySelector(':scope > .dhandle')?.remove();
      if (!el.isConnected || el.parentElement === parking) continue;
      const h = document.createElement('div');
      h.className = 'dhandle'; h.draggable = true; h.dataset.id = id;
      h.innerHTML = `<span class="grip">⠿</span><b>${esc(PANELS[id].name)}</b><span class="grow"></span><button type="button" class="ln-tool" data-hide="${id}" aria-label="Ukryj panel ${esc(PANELS[id].name)}" title="Ukryj panel">✕</button>`;
      el.prepend(h);
    }
  }
  function cleanupHandles() { document.querySelectorAll('.dhandle').forEach((h) => h.remove()); }

  function setEditing(on) {
    editing = on;
    if (!on) {
      cleanupHandles();
      // drop empty columns when leaving edit mode
      if (L.cols.some((c) => !c.p.length) && L.cols.some((c) => c.p.length)) L.cols = L.cols.filter((c) => c.p.length);
      save();
    }
    $('#st-layout').classList.toggle('on', on);
    $('#ln-layout').classList.toggle('on', on);
    render();
  }
  const toggleLayout = () => { window.setView?.('dash'); setEditing(!editing); };
  $('#st-layout').onclick = toggleLayout;
  $('#ln-layout').onclick = toggleLayout;
  window.h3xEditLayout = () => { window.setView?.('dash'); if (!editing) setEditing(true); };
  // right-click on any dashboard panel header enters layout editing
  root.addEventListener('contextmenu', (e) => {
    const ph = e.target.closest('.panel > .ph');
    if (!ph || e.target.closest('input, textarea, button')) return;
    e.preventDefault();
    if (!editing) setEditing(true);
  });
  window.addEventListener('h3x-view', (e) => { $('#ln-layout').hidden = e.detail !== 'dash'; });
  $('#ln-layout').hidden = root.hidden;
  document.addEventListener('keydown', (e) => { if (editing && e.key === 'Escape' && !e.target.closest('.modal-bg')) setEditing(false); });
  window.addEventListener('h3x-view', (e) => { if (editing && e.detail !== 'dash') setEditing(false); });

  $('#dash-bar').addEventListener('click', async (e) => {
    const show = e.target.closest('[data-show]');
    if (show) {
      const id = show.dataset.show;
      L.hidden = L.hidden.filter((x) => x !== id);
      const target = L.cols.reduce((a, c) => (c.p.length < a.p.length ? c : a), L.cols[0]);
      target.p.push(id); save(); render(); return;
    }
    if (e.target.closest('#dl-addcol')) { L.cols.push({ w: 300, p: [] }); save(); render(); return; }
    if (e.target.closest('#dl-reset')) { if (await h3xConfirm('Przywrócić domyślny układ dashboardu?')) { L = clone(DEFAULT); save(); render(); } return; }
    if (e.target.closest('#dl-done')) setEditing(false);
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-hide]'); if (!b || !editing) return;
    const id = b.dataset.hide;
    L.cols.forEach((c) => { c.p = c.p.filter((x) => x !== id); });
    L.hidden.push(id); save(); render();
  });

  // ---------------------------------------------------------------- drag panels
  let dragId = null; let marker = null;
  root.addEventListener('dragstart', (e) => {
    const h = e.target.closest('.dhandle'); if (!h || !editing) return;
    dragId = h.dataset.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/x-panel', dragId);
    els[dragId].classList.add('dragging');
  });
  root.addEventListener('dragend', () => { if (dragId) els[dragId].classList.remove('dragging'); dragId = null; marker?.remove(); marker = null; });
  function dropPos(col, y) {
    const panels = [...col.querySelectorAll(':scope > .panel')].filter((p) => p.id !== dragId);
    let idx = panels.length;
    for (let i = 0; i < panels.length; i++) { const r = panels[i].getBoundingClientRect(); if (y < r.top + r.height / 2) { idx = i; break; } }
    return { idx, panels };
  }
  root.addEventListener('dragover', (e) => {
    if (!dragId) return;
    const col = e.target.closest('.dcol'); if (!col) return;
    e.preventDefault();
    const { idx, panels } = dropPos(col, e.clientY);
    if (!marker) { marker = document.createElement('div'); marker.className = 'dmarker'; }
    if (idx < panels.length) col.insertBefore(marker, panels[idx]); else col.appendChild(marker);
  });
  root.addEventListener('drop', (e) => {
    if (!dragId) return;
    const col = e.target.closest('.dcol'); if (!col) return;
    e.preventDefault();
    const ids = [...col.querySelectorAll(':scope > .panel, :scope > .dmarker')].map((x) => (x.classList.contains('dmarker') ? '§' : x.id)).filter((x) => x !== dragId);
    const at = ids.indexOf('§');
    L.cols.forEach((c) => { c.p = c.p.filter((x) => x !== dragId); });
    const list = ids.filter((x) => x !== '§');
    list.splice(at < 0 ? list.length : at, 0, dragId);
    L.cols[Number(col.dataset.c)].p = list;
    marker?.remove(); marker = null; els[dragId].classList.remove('dragging'); dragId = null;
    save(); render();
  });

  // ---------------------------------------------------------------- resize columns
  root.addEventListener('pointerdown', (e) => {
    const sp = e.target.closest('.dsplit'); if (!sp) return;
    e.preventDefault();
    const i = Number(sp.dataset.i);
    const cols = [...root.querySelectorAll(':scope > .dcol')];
    const widths = cols.map((c) => c.getBoundingClientRect().width);
    const mins = L.cols.map((c) => (c.p.length ? colMin(c) : 120));
    const x0 = e.clientX; const a = widths[i]; const b = widths[i + 1];
    sp.setPointerCapture(e.pointerId); sp.classList.add('drag');
    const move = (ev) => {
      let d = ev.clientX - x0;
      d = Math.max(mins[i] - a, Math.min(b - mins[i + 1], d));
      widths[i] = a + d; widths[i + 1] = b - d;
      L.cols.forEach((c, k) => { c.w = Math.round(widths[k]); });
      root.style.gridTemplateColumns = L.cols.map((c, k) => (k ? '6px ' : '') + (c.p.length || editing ? `minmax(${mins[k]}px, ${c.w}fr)` : '0px')).join(' ');
    };
    const up = () => {
      sp.classList.remove('drag');
      sp.removeEventListener('pointermove', move); sp.removeEventListener('pointerup', up);
      save(); window.dispatchEvent(new Event('resize'));
    };
    sp.addEventListener('pointermove', move); sp.addEventListener('pointerup', up);
  });
  root.addEventListener('dblclick', (e) => {
    const sp = e.target.closest('.dsplit'); if (!sp) return;
    const i = Number(sp.dataset.i); const s = L.cols[i].w + L.cols[i + 1].w;
    L.cols[i].w = L.cols[i + 1].w = Math.round(s / 2); save(); render();
  });

  // ---------------------------------------------------------------- init
  L = valid(JSON.parse(store.get('dashLayout', 'null'))) || clone(DEFAULT);
  render();
  hx.cfg.full().then((f) => { const fromCfg = valid(f.layout); if (fromCfg && !store.get('dashLayout', null)) { L = fromCfg; render(); } });
})();
