'use strict';
/* global hx */
// IMGW warnings in the weather panel, NBP/crypto ticker, Quake hotkey settings.
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const store = {
    get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } }
  };
  const fmtDate = (s) => {
    if (!s) return '?';
    const d = new Date(String(s).replace(' ', 'T'));
    if (isNaN(d)) return String(s);
    return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  // ================================================================ IMGW
  let warnings = [];
  let region = '02';
  const REGIONS = { '02': 'dolnośląskie', '04': 'kujawsko-pomorskie', '06': 'lubelskie', '08': 'lubuskie', 10: 'łódzkie', 12: 'małopolskie', 14: 'mazowieckie', 16: 'opolskie', 18: 'podkarpackie', 20: 'podlaskie', 22: 'pomorskie', 24: 'śląskie', 26: 'świętokrzyskie', 28: 'warmińsko-mazurskie', 30: 'wielkopolskie', 32: 'zachodniopomorskie' };
  window.h3xRegions = REGIONS;
  const seen = new Set(JSON.parse(store.get('imgwSeen', '[]')));
  const LVL = { 1: 'ŻÓŁTE (1°)', 2: 'POMARAŃCZOWE (2°)', 3: 'CZERWONE (3°)' };
  async function loadImgw() {
    const r = await hx.imgw();
    const btn = $('#w-alert');
    if (r.error) { btn.hidden = true; return; }
    warnings = r.warnings; region = r.region || '02';
    if (!warnings.length) { btn.hidden = true; return; }
    const local = warnings.filter((w) => w.local);
    const top = (local.length ? local : warnings)[0];
    const max = Math.max(...warnings.map((w) => w.level));
    btn.className = `w-alert lvl-${Math.min(3, top.level)}${local.some((w) => w.level >= 2) ? ' blink' : ''}`;
    btn.innerHTML = `⚠ ${warnings.length} ${warnings.length === 1 ? 'OSTRZEŻENIE' : warnings.length < 5 ? 'OSTRZEŻENIA' : 'OSTRZEŻEŃ'} <span class="t">· ${esc(top.event)} ${top.level}°${top.local ? ' · Wrocław' : ''}</span>`;
    btn.title = `Najwyższy stopień: ${max}. Kliknij, aby zobaczyć szczegóły.`;
    btn.hidden = false;
    renderImgw(r.fetchedAt);
    // desktop notification for new warnings covering Wrocław
    for (const w of local) {
      if (seen.has(w.id)) continue;
      seen.add(w.id);
      try { new Notification(`IMGW: ${w.event} — ${LVL[w.level] || w.level + '°'}`, { body: `Wrocław · ${fmtDate(w.from)} → ${fmtDate(w.to)}`, silent: w.level < 2 }); } catch { /* ignore */ }
    }
    store.set('imgwSeen', JSON.stringify([...seen].slice(-200)));
  }
  function renderImgw(at) {
    $('#imgw-list').innerHTML = warnings.map((w) => `
      <div class="wn lvl-${Math.min(3, w.level)}">
        <div class="hd">⚠ ${esc(w.event.toUpperCase())} · ${LVL[w.level] || w.level + '°'}${w.local ? '<span class="loc">WROCŁAW</span>' : ''}</div>
        <div class="tm">${fmtDate(w.from)} → ${fmtDate(w.to)}${w.probability ? ` · prawdopodobieństwo ${w.probability}%` : ''} · ${w.areas} ${w.areas === 1 ? 'powiat' : 'powiatów'}</div>
        ${w.text ? `<div class="tx">${esc(w.text)}</div>` : ''}
        ${w.comment ? `<div class="tx muted">${esc(w.comment)}</div>` : ''}
      </div>`).join('');
    const d = new Date(at);
    $('#imgw-title').textContent = '// OSTRZEŻENIA IMGW — ' + (REGIONS[region] || 'region').toUpperCase();
    $('#imgw-meta').textContent = `${warnings.length} ostrzeżeń · pobrano ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  const imgwModal = $('#imgw-modal');
  $('#w-alert').onclick = () => { imgwModal.hidden = false; $('#imgw-close').focus(); };
  $('#imgw-close').onclick = () => { imgwModal.hidden = true; };
  imgwModal.addEventListener('mousedown', (e) => { if (e.target === imgwModal) imgwModal.hidden = true; });
  imgwModal.addEventListener('keydown', (e) => { if (e.key === 'Escape') imgwModal.hidden = true; });
  loadImgw();
  setInterval(loadImgw, 10 * 60_000);
  window.h3xReloadImgw = loadImgw;

  // ================================================================ rates ticker
  const num = (v, d) => v.toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d });
  const chg = (c) => (c == null ? '' : `<span class="${c >= 0 ? 'up' : 'dn'}">${c >= 0 ? '▲' : '▼'}${Math.abs(c).toFixed(2)}%</span>`);
  async function loadRates() {
    const r = await hx.rates();
    const parts = [
      ...r.fiat.map((f) => `<span class="r"><span class="c">${f.code}</span><b>${num(f.mid, 4)}</b> ${chg(f.change)}</span>`),
      ...(r.crypto.length ? ['<span class="sep">│</span>'] : []),
      ...r.crypto.map((c) => `<span class="r"><span class="c">${c.code}</span><b>${num(Math.round(c.pln), 0)} zł</b> ${chg(c.change)}</span>`)
    ];
    const el = $('#rates');
    el.innerHTML = parts.join('') || '<span class="muted">kursy niedostępne</span>';
    const nbpDate = r.fiat[0]?.date || '—';
    el.title = `Kursy średnie NBP (tabela A, ${nbpDate}), zmiana wobec poprzedniej tabeli\nKrypto: CoinGecko, zmiana 24 h` +
      (r.crypto.length ? '\n' + r.crypto.map((c) => `${c.code}: ${num(c.pln, 0)} zł / $${num(c.usd, 0)}`).join('\n') : '') +
      (r.errors.length ? '\n⚠ ' + r.errors.join('\n⚠ ') : '');
  }
  loadRates();
  setInterval(loadRates, 3 * 60_000);

  // ================================================================ Quake settings
  let quake = null;
  const pretty = (acc) => acc.replace(/Control/g, 'Ctrl').replace(/\+/g, '+');
  function renderQuake(q) {
    quake = q;
    $('#qk-on').checked = q.enabled;
    $('#qk-key').textContent = pretty(q.hotkey);
    $('#qk-h').value = String(q.height);
    $('#qk-blur').checked = q.hideOnBlur;
  }
  async function saveQuake(patch) {
    const r = await hx.settings.set({ quake: patch });
    renderQuake(r.quake);
    const err = $('#qk-err');
    err.hidden = !r.quakeError; err.textContent = r.quakeError || '';
  }
  hx.settings.get().then((s) => renderQuake(s.quake));
  $('#qk-on').onchange = () => saveQuake({ enabled: $('#qk-on').checked });
  $('#qk-h').onchange = () => saveQuake({ height: Number($('#qk-h').value) });
  $('#qk-blur').onchange = () => saveQuake({ hideOnBlur: $('#qk-blur').checked });

  const KEYMAP = { Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backslash: '\\', Comma: ',', Period: '.', Slash: '/', Space: 'Space', Enter: 'Enter', Tab: 'Tab' };
  let recording = false;
  $('#qk-key').onclick = () => {
    recording = !recording;
    $('#qk-key').classList.toggle('rec', recording);
    $('#qk-key').textContent = recording ? 'naciśnij skrót…' : pretty(quake.hotkey);
  };
  document.addEventListener('keydown', (e) => {
    if (!recording) return;
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { $('#qk-key').click(); return; }
    let key = null;
    if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
    else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
    else if (/^F\d{1,2}$/.test(e.code)) key = e.code;
    else if (KEYMAP[e.code]) key = KEYMAP[e.code];
    if (!key) return; // modifier only — wait for the real key
    const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
    if (!mods.length && !/^F\d/.test(key)) { $('#qk-err').hidden = false; $('#qk-err').textContent = 'Dodaj Ctrl, Alt lub Shift (albo użyj klawisza F1–F12)'; return; }
    recording = false;
    $('#qk-key').classList.remove('rec');
    saveQuake({ hotkey: [...mods, key].join('+') });
  }, true);

  hx.onQuake((on) => {
    document.body.classList.toggle('quake', on);
    if (on) window.sshBridge?.activeTab()?.term.focus();
  });
})();
