'use strict';
/* global hx, md5 */
// CYBER view: offline toolbox (encoders, hashes, JWT, time, CIDR, passwords, UUID) + CVE watcher.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const store = {
    get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } }
  };
  const setCmd = (t) => { $('#cmd-line').textContent = t; };
  const enc = new TextEncoder();
  const dec = new TextDecoder('utf-8', { fatal: true });

  async function copy(text, btn) {
    await navigator.clipboard.writeText(String(text));
    if (btn) { const o = btn.textContent; btn.textContent = 'OK ✓'; setTimeout(() => { btn.textContent = o; }, 900); }
  }
  // any [data-copy] button copies the text of its target (or its own data value)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.tbx-work [data-copy]'); if (!b) return;
    const src = b.dataset.copy.startsWith('#') ? $(b.dataset.copy) : null;
    copy(src ? (src.value ?? src.textContent) : b.dataset.copy, b);
  });

  // ================================================================ byte helpers
  const toB64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
  const fromB64 = (b64) => {
    const clean = b64.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    const padded = clean + '='.repeat((4 - (clean.length % 4)) % 4);
    const bin = atob(padded); const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };
  const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  const fromHex = (h) => {
    const c = h.replace(/0x|[\s:,-]/gi, '');
    if (!/^[0-9a-f]*$/i.test(c) || c.length % 2) throw new Error('to nie jest poprawny hex');
    return new Uint8Array(c.match(/../g)?.map((x) => parseInt(x, 16)) || []);
  };
  const bytesToText = (b) => { try { return dec.decode(b); } catch { return '[dane binarne] ' + toHex(b); } };

  // ================================================================ tools
  const TOOLS = {};
  let current = null;

  // ---- encoders
  TOOLS.codec = {
    html: `<h3>ENKODERY / DEKODERY</h3>
      <textarea id="cd-in" placeholder="wklej tekst…" spellcheck="false"></textarea>
      <div class="tbx-row">
        ${[['b64e', 'Base64 →'], ['b64d', '← Base64'], ['b64ue', 'Base64URL →'], ['hexe', 'Hex →'], ['hexd', '← Hex'], ['urle', 'URL →'], ['urld', '← URL'], ['htmle', 'HTML →'], ['htmld', '← HTML'], ['rot13', 'ROT13'], ['bin', 'Binarnie']]
          .map(([k, l]) => `<button type="button" class="sf-btn" data-op="${k}">${l}</button>`).join('')}
        <button type="button" class="sf-btn" id="cd-swap" title="Wynik → wejście">⇅</button>
      </div>
      <textarea id="cd-out" readonly placeholder="wynik"></textarea>
      <div class="tbx-row"><button type="button" class="cp" data-copy="#cd-out">KOPIUJ WYNIK</button><span class="hint" id="cd-info"></span></div>`,
    init() {
      let last = store.get('cdOp', 'b64e');
      const run = () => {
        const v = $('#cd-in').value; let out = ''; let err = '';
        try {
          switch (last) {
            case 'b64e': out = toB64(enc.encode(v)); break;
            case 'b64d': out = bytesToText(fromB64(v)); break;
            case 'b64ue': out = toB64(enc.encode(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); break;
            case 'hexe': out = toHex(enc.encode(v)); break;
            case 'hexd': out = bytesToText(fromHex(v)); break;
            case 'urle': out = encodeURIComponent(v); break;
            case 'urld': out = decodeURIComponent(v.replace(/\+/g, ' ')); break;
            case 'htmle': out = esc(v); break;
            case 'htmld': { const t = document.createElement('textarea'); t.innerHTML = v; out = t.value; break; }
            case 'rot13': out = v.replace(/[a-z]/gi, (c) => String.fromCharCode((c <= 'Z' ? 90 : 122) >= (c = c.charCodeAt(0) + 13) ? c : c - 26)); break;
            case 'bin': out = [...enc.encode(v)].map((b) => b.toString(2).padStart(8, '0')).join(' '); break;
          }
        } catch (e) { err = '✕ ' + (e.message || 'nieprawidłowe dane wejściowe'); }
        $('#cd-out').value = out;
        $('#cd-info').innerHTML = err ? `<span class="bad">${esc(err)}</span>` : `${$(`[data-op="${last}"]`).textContent} · ${v.length} → ${out.length} znaków`;
        document.querySelectorAll('[data-op]').forEach((b) => b.classList.toggle('on', b.dataset.op === last));
      };
      document.querySelectorAll('[data-op]').forEach((b) => { b.onclick = () => { last = b.dataset.op; store.set('cdOp', last); run(); }; });
      $('#cd-in').oninput = run;
      $('#cd-swap').onclick = () => { $('#cd-in').value = $('#cd-out').value; run(); };
      run();
    }
  };

  // ---- hashes
  const ALGS = [['MD5', null], ['SHA-1', 'SHA-1'], ['SHA-256', 'SHA-256'], ['SHA-384', 'SHA-384'], ['SHA-512', 'SHA-512']];
  async function hashAll(bytes) {
    const out = {};
    for (const [name, alg] of ALGS) out[name] = alg ? toHex(new Uint8Array(await crypto.subtle.digest(alg, bytes))) : md5(bytes);
    return out;
  }
  TOOLS.hash = {
    html: `<h3>HASHE</h3>
      <textarea id="hs-in" placeholder="tekst do zahashowania (UTF-8)…" spellcheck="false"></textarea>
      <div class="dropz" id="hs-drop">albo upuść tu plik — hash liczony lokalnie <span id="hs-file"></span></div>
      <div class="out" id="hs-out"></div>
      <input type="text" id="hs-cmp" placeholder="porównaj: wklej oczekiwany hash" spellcheck="false">`,
    init() {
      let res = {};
      const render = () => {
        const cmp = $('#hs-cmp').value.trim().toLowerCase();
        $('#hs-out').innerHTML = ALGS.map(([n]) => {
          const v = res[n] || '';
          const hit = cmp && v && v === cmp;
          return `<span class="k">${n}${hit ? ' <span class="ok">✓</span>' : ''}</span><span class="v${hit ? ' hi' : ''}">${v}</span><button type="button" class="cp" data-copy="${v}">KOPIUJ</button>`;
        }).join('');
      };
      const fromText = async () => { $('#hs-file').textContent = ''; res = await hashAll(enc.encode($('#hs-in').value)); render(); };
      $('#hs-in').oninput = fromText;
      $('#hs-cmp').oninput = render;
      const dz = $('#hs-drop');
      dz.ondragover = (e) => { e.preventDefault(); e.stopPropagation(); dz.classList.add('drop'); };
      dz.ondragleave = () => dz.classList.remove('drop');
      dz.ondrop = async (e) => {
        e.preventDefault(); e.stopPropagation(); dz.classList.remove('drop');
        const f = e.dataTransfer.files[0]; if (!f) return;
        if (f.size > 1024 * 1024 * 1024) { $('#hs-file').textContent = '— plik większy niż 1 GB'; return; }
        $('#hs-file').textContent = `— liczenie: ${f.name}…`;
        res = await hashAll(new Uint8Array(await f.arrayBuffer()));
        $('#hs-file').innerHTML = `— <b class="c-acc">${esc(f.name)}</b> (${f.size.toLocaleString('pl-PL')} B)`;
        render();
      };
      fromText();
    }
  };

  // ---- JWT
  TOOLS.jwt = {
    html: `<h3>DEKODER JWT</h3>
      <textarea id="jw-in" placeholder="eyJhbGciOi…" spellcheck="false"></textarea>
      <p class="hint">Tylko dekodowanie — podpis NIE jest weryfikowany. Token nie opuszcza komputera.</p>
      <div class="out" id="jw-claims"></div>
      <div class="tbx-row"><span class="hint">HEADER</span></div><pre class="pre" id="jw-h"></pre>
      <div class="tbx-row"><span class="hint">PAYLOAD</span></div><pre class="pre" id="jw-p"></pre>`,
    init() {
      const fmt = (t) => { const d = new Date(t * 1000); return `${d.toLocaleString('pl-PL')} (${rel(d)})`; };
      const run = () => {
        const tok = $('#jw-in').value.trim().replace(/^Bearer\s+/i, '');
        if (!tok) { $('#jw-h').textContent = ''; $('#jw-p').textContent = ''; $('#jw-claims').innerHTML = ''; return; }
        try {
          const [h, p, sig] = tok.split('.');
          if (!h || !p) throw new Error('token powinien mieć postać header.payload.signature');
          const H = JSON.parse(bytesToText(fromB64(h))); const P = JSON.parse(bytesToText(fromB64(p)));
          $('#jw-h').textContent = JSON.stringify(H, null, 2);
          $('#jw-p').textContent = JSON.stringify(P, null, 2);
          const now = Date.now() / 1000;
          const rows = [['alg', H.alg], ['typ', H.typ], ['kid', H.kid], ['iss', P.iss], ['sub', P.sub], ['aud', Array.isArray(P.aud) ? P.aud.join(', ') : P.aud],
            ['iat', P.iat && fmt(P.iat)], ['nbf', P.nbf && fmt(P.nbf)], ['exp', P.exp && fmt(P.exp)], ['podpis', sig ? `${sig.length} znaków (niezweryfikowany)` : 'brak (alg none?)']].filter(([, v]) => v != null && v !== '');
          let status = '<span class="ok">ważny</span>';
          if (P.exp && P.exp < now) status = '<span class="bad">WYGASŁ</span>';
          else if (P.nbf && P.nbf > now) status = '<span class="bad">jeszcze nieaktywny (nbf)</span>';
          if (String(H.alg).toLowerCase() === 'none') status += ' <span class="bad">· alg=none!</span>';
          $('#jw-claims').innerHTML = `<span class="k">status</span><span class="v hi">${status}</span><span></span>` +
            rows.map(([k, v]) => `<span class="k">${k}</span><span class="v">${esc(v)}</span><button type="button" class="cp" data-copy="${esc(v)}">KOPIUJ</button>`).join('');
        } catch (e) {
          $('#jw-claims').innerHTML = `<span class="k">błąd</span><span class="v bad">${esc(e.message)}</span><span></span>`;
          $('#jw-h').textContent = ''; $('#jw-p').textContent = '';
        }
      };
      $('#jw-in').oninput = run;
    }
  };

  // ---- timestamps
  function rel(d) {
    const s = Math.round((d.getTime() - Date.now()) / 1000);
    const a = Math.abs(s);
    const [v, u] = a < 60 ? [a, 's'] : a < 3600 ? [Math.round(a / 60), 'min'] : a < 86400 ? [Math.round(a / 3600), 'h'] : a < 86400 * 365 ? [Math.round(a / 86400), 'dni'] : [(a / 86400 / 365).toFixed(1), 'lat'];
    return s >= 0 ? `za ${v} ${u}` : `${v} ${u} temu`;
  }
  TOOLS.time = {
    html: `<h3>KONWERTER TIMESTAMPÓW</h3>
      <div class="tbx-row"><input type="text" id="tm-in" placeholder="1764590400 · 1764590400000 · 2026-12-01T12:00:00Z · 01.12.2026 12:00" spellcheck="false"><button type="button" class="sf-btn" id="tm-now">TERAZ</button></div>
      <div class="out" id="tm-out"></div>
      <p class="hint">Teraz: <b class="c-acc" id="tm-live"></b> (unix, s)</p>`,
    init() {
      const parse = (v) => {
        v = v.trim(); if (!v) return null;
        if (/^-?\d+(\.\d+)?$/.test(v)) { const n = Number(v); return new Date(Math.abs(n) > 1e11 ? n : n * 1000); }
        const pl = v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
        if (pl) return new Date(+pl[3], pl[2] - 1, +pl[1], +(pl[4] || 0), +(pl[5] || 0), +(pl[6] || 0));
        const d = new Date(v); return isNaN(d) ? undefined : d;
      };
      const run = () => {
        const d = parse($('#tm-in').value);
        if (d === null) { $('#tm-out').innerHTML = ''; return; }
        if (!d || isNaN(d)) { $('#tm-out').innerHTML = '<span class="k">błąd</span><span class="v bad">nie rozpoznano formatu</span><span></span>'; return; }
        const days = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
        const rows = [['unix (s)', Math.floor(d.getTime() / 1000)], ['unix (ms)', d.getTime()], ['ISO 8601 UTC', d.toISOString()],
          ['lokalnie', `${d.toLocaleString('pl-PL')} · ${days[d.getDay()]}`], ['RFC 2822', d.toUTCString()], ['względnie', rel(d)]];
        $('#tm-out').innerHTML = rows.map(([k, v]) => `<span class="k">${k}</span><span class="v">${esc(v)}</span><button type="button" class="cp" data-copy="${esc(v)}">KOPIUJ</button>`).join('');
      };
      $('#tm-in').oninput = run;
      $('#tm-now').onclick = () => { $('#tm-in').value = String(Math.floor(Date.now() / 1000)); run(); };
      const live = () => { const el = $('#tm-live'); if (el) el.textContent = Math.floor(Date.now() / 1000); };
      live(); this.timer = setInterval(live, 1000);
    },
    destroy() { clearInterval(this.timer); }
  };

  // ---- CIDR
  const ipToInt = (ip) => {
    const p = ip.split('.'); if (p.length !== 4) throw new Error('adres IPv4 ma 4 oktety');
    return p.reduce((a, o) => { const n = Number(o); if (!/^\d{1,3}$/.test(o) || n > 255) throw new Error(`zły oktet: ${o}`); return ((a << 8) | n) >>> 0; }, 0);
  };
  const intToIp = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.');
  const maskOf = (prefix) => (prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0);
  function ipType(n) {
    const inR = (base, bits) => (n & maskOf(bits)) >>> 0 === ipToInt(base);
    if (inR('10.0.0.0', 8) || inR('172.16.0.0', 12) || inR('192.168.0.0', 16)) return 'prywatny (RFC 1918)';
    if (inR('100.64.0.0', 10)) return 'CGNAT (RFC 6598)';
    if (inR('127.0.0.0', 8)) return 'loopback';
    if (inR('169.254.0.0', 16)) return 'link-local (APIPA)';
    if (inR('224.0.0.0', 4)) return 'multicast';
    if (inR('240.0.0.0', 4)) return 'zarezerwowany';
    return 'publiczny';
  }
  TOOLS.cidr = {
    html: `<h3>KALKULATOR PODSIECI (IPv4)</h3>
      <div class="tbx-row"><input type="text" id="cr-in" placeholder="192.168.1.10/24 · 10.0.0.0 255.255.252.0" spellcheck="false"></div>
      <div class="out" id="cr-out"></div>
      <div class="tbx-row"><span class="hint">Podziel na podsieci /</span><input type="number" id="cr-split" min="1" max="32" style="width:80px"></div>
      <pre class="pre" id="cr-subs" hidden></pre>`,
    init() {
      const run = () => {
        const v = $('#cr-in').value.trim();
        $('#cr-subs').hidden = true;
        if (!v) { $('#cr-out').innerHTML = ''; return; }
        try {
          let [ip, rest] = v.split(/[\s/]+/);
          const n = ipToInt(ip);
          let prefix;
          if (rest == null || rest === '') prefix = 32;
          else if (/^\d{1,2}$/.test(rest)) prefix = Number(rest);
          else { const m = ipToInt(rest); const b = m.toString(2).padStart(32, '0'); if (!/^1*0*$/.test(b)) throw new Error('maska nie jest ciągła'); prefix = b.indexOf('0') === -1 ? 32 : b.indexOf('0'); }
          if (prefix < 0 || prefix > 32) throw new Error('prefiks 0–32');
          const mask = maskOf(prefix); const net = (n & mask) >>> 0; const bc = (net | ~mask) >>> 0;
          const total = 2 ** (32 - prefix);
          const usable = prefix >= 31 ? total : total - 2;
          const first = prefix >= 31 ? net : net + 1; const last = prefix >= 31 ? bc : bc - 1;
          const rows = [['sieć', `${intToIp(net)}/${prefix}`], ['maska', intToIp(mask)], ['wildcard', intToIp(~mask >>> 0)], ['broadcast', prefix >= 31 ? '— (RFC 3021)' : intToIp(bc)],
            ['pierwszy host', intToIp(first)], ['ostatni host', intToIp(last)], ['hosty', usable.toLocaleString('pl-PL') + ` (adresów: ${total.toLocaleString('pl-PL')})`],
            ['typ', ipType(n)], ['maska bin.', mask.toString(2).padStart(32, '0').match(/.{8}/g).join('.')], ['adres bin.', n.toString(2).padStart(32, '0').match(/.{8}/g).join('.')]];
          $('#cr-out').innerHTML = rows.map(([k, val]) => `<span class="k">${k}</span><span class="v">${esc(val)}</span><button type="button" class="cp" data-copy="${esc(val)}">KOPIUJ</button>`).join('');
          const sp = Number($('#cr-split').value);
          if (sp > prefix && sp <= 32) {
            const count = 2 ** (sp - prefix); const size = 2 ** (32 - sp);
            const lines = [];
            for (let i = 0; i < Math.min(count, 256); i++) {
              const s = (net + i * size) >>> 0; const e = (s + size - 1) >>> 0;
              lines.push(`${(intToIp(s) + '/' + sp).padEnd(19)} ${intToIp(s)} – ${intToIp(e)}`);
            }
            if (count > 256) lines.push(`… i ${count - 256} kolejnych`);
            $('#cr-subs').textContent = `${count} podsieci /${sp} po ${size} adresów\n` + lines.join('\n');
            $('#cr-subs').hidden = false;
          }
        } catch (e) {
          $('#cr-out').innerHTML = `<span class="k">błąd</span><span class="v bad">${esc(e.message)}</span><span></span>`;
        }
      };
      $('#cr-in').oninput = run; $('#cr-split').oninput = run;
    }
  };

  // ---- passwords
  const SETS = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: '!@#$%^&*()-_=+[]{};:,.<>/?~' };
  function randIndex(n) { // unbiased (rejection sampling)
    const lim = Math.floor(0x100000000 / n) * n; const buf = new Uint32Array(1);
    do crypto.getRandomValues(buf); while (buf[0] >= lim);
    return buf[0] % n;
  }
  TOOLS.pass = {
    html: `<h3>GENERATOR HASEŁ</h3>
      <div class="tbx-row"><span class="hint">długość</span><input type="range" class="range" id="pw-len" min="8" max="64"><b class="c-acc" id="pw-len-v"></b></div>
      <div class="tbx-row">
        <label class="check"><input type="checkbox" id="pw-lower"> a–z</label>
        <label class="check"><input type="checkbox" id="pw-upper"> A–Z</label>
        <label class="check"><input type="checkbox" id="pw-digits"> 0–9</label>
        <label class="check"><input type="checkbox" id="pw-symbols"> !@#…</label>
        <label class="check"><input type="checkbox" id="pw-amb"> bez Il1O0</label>
      </div>
      <div class="tbx-row"><button type="button" class="btn-primary sm" id="pw-gen">▶ GENERUJ</button><span class="hint" id="pw-ent"></span></div>
      <div id="pw-list" style="display:flex;flex-direction:column;gap:6px"></div>`,
    init() {
      const cfg = JSON.parse(store.get('pwCfg', '{"len":20,"lower":true,"upper":true,"digits":true,"symbols":true,"amb":true}'));
      $('#pw-len').value = cfg.len;
      ['lower', 'upper', 'digits', 'symbols', 'amb'].forEach((k) => { $('#pw-' + k).checked = cfg[k]; });
      const gen = () => {
        const c = { len: Number($('#pw-len').value) };
        ['lower', 'upper', 'digits', 'symbols', 'amb'].forEach((k) => { c[k] = $('#pw-' + k).checked; });
        store.set('pwCfg', JSON.stringify(c));
        $('#pw-len-v').textContent = c.len;
        const groups = ['lower', 'upper', 'digits', 'symbols'].filter((k) => c[k]).map((k) => (c.amb ? SETS[k].replace(/[Il1O0o]/g, '') : SETS[k]));
        if (!groups.length) { $('#pw-list').innerHTML = '<span class="bad">wybierz co najmniej jeden zestaw znaków</span>'; return; }
        const all = groups.join('');
        const one = () => {
          for (;;) { // ensure every chosen group appears
            let s = ''; for (let i = 0; i < c.len; i++) s += all[randIndex(all.length)];
            if (groups.every((g) => [...s].some((ch) => g.includes(ch)))) return s;
          }
        };
        const bits = Math.round(c.len * Math.log2(all.length));
        const label = bits >= 100 ? '<span class="ok">bardzo silne</span>' : bits >= 75 ? '<span class="ok">silne</span>' : bits >= 55 ? 'średnie' : '<span class="bad">słabe</span>';
        $('#pw-ent').innerHTML = `entropia ≈ ${bits} bitów · ${label} · alfabet ${all.length} znaków`;
        $('#pw-list').innerHTML = Array.from({ length: 6 }, one).map((p) => `<div class="pw-out"><span>${esc(p)}</span><button type="button" class="cp" data-copy="${esc(p)}">KOPIUJ</button></div>`).join('');
      };
      $('#pw-gen').onclick = gen;
      document.querySelectorAll('#tbx-work input').forEach((i) => { i.oninput = gen; });
      gen();
    }
  };

  // ---- UUID
  TOOLS.uuid = {
    html: `<h3>UUID v4</h3>
      <div class="tbx-row">
        <span class="hint">ile</span><input type="number" id="uu-n" min="1" max="100" value="5" style="width:80px">
        <label class="check"><input type="checkbox" id="uu-up"> WIELKIE</label>
        <label class="check"><input type="checkbox" id="uu-nh"> bez myślników</label>
        <label class="check"><input type="checkbox" id="uu-br"> {klamry}</label>
        <button type="button" class="btn-primary sm" id="uu-gen">▶ GENERUJ</button>
      </div>
      <textarea id="uu-out" readonly></textarea>
      <div class="tbx-row"><button type="button" class="cp" data-copy="#uu-out">KOPIUJ WSZYSTKIE</button></div>`,
    init() {
      const gen = () => {
        const n = Math.max(1, Math.min(100, Number($('#uu-n').value) || 1));
        $('#uu-out').value = Array.from({ length: n }, () => {
          let u = crypto.randomUUID();
          if ($('#uu-nh').checked) u = u.replace(/-/g, '');
          if ($('#uu-up').checked) u = u.toUpperCase();
          if ($('#uu-br').checked) u = `{${u}}`;
          return u;
        }).join('\n');
      };
      $('#uu-gen').onclick = gen;
      ['#uu-n', '#uu-up', '#uu-nh', '#uu-br'].forEach((s) => { $(s).oninput = gen; });
      gen();
    }
  };

  function openTool(name) {
    if (!TOOLS[name]) name = 'codec';
    current?.destroy?.();
    current = TOOLS[name];
    store.set('tbxTool', name);
    document.querySelectorAll('#tbx-nav [data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === name));
    $('#tbx-work').innerHTML = current.html;
    current.init();
    $('#tbx-work').querySelector('textarea:not([readonly]), input[type=text]')?.focus();
  }
  $('#tbx-nav').addEventListener('click', (e) => { const b = e.target.closest('[data-tool]'); if (b) openTool(b.dataset.tool); });
  openTool(store.get('tbxTool', 'codec'));

  // ================================================================ CVE watcher
  let data = null;
  let keywords = JSON.parse(store.get('cveKw', '["proxmox","fortinet","openssh","nginx","vmware"]'));
  let scope = store.get('cveScope', 'mine');
  let minSev = Number(store.get('cveSev', '0'));
  let days = Number(store.get('cveDays', '7'));
  const seen = new Set(JSON.parse(store.get('cveSeen', '[]')));
  let openId = null;
  $('#cve-days').value = String(days);

  function renderChips() {
    $('#cve-chips').innerHTML = keywords.map((k) => `<span class="chip">${esc(k)}<button type="button" data-kw="${esc(k)}" aria-label="Usuń ${esc(k)}">✕</button></span>`).join('') || '<span class="muted small">dodaj słowa: nazwy sprzętu i oprogramowania, którego używasz</span>';
  }
  $('#cve-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kw]'); if (!b) return;
    keywords = keywords.filter((k) => k !== b.dataset.kw); store.set('cveKw', JSON.stringify(keywords));
    renderChips(); renderCves();
  });
  $('#cve-kw-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#cve-kw-in').value.trim().toLowerCase();
    if (v && !keywords.includes(v)) { keywords.push(v); store.set('cveKw', JSON.stringify(keywords)); }
    $('#cve-kw-in').value = ''; renderChips(); renderCves();
  });

  const SEV_ORDER = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1, NONE: 0 };
  function build() {
    if (!data) return [];
    const kevMap = new Map((data.kev || []).map((k) => [k.id, k]));
    const since = Date.now() - days * 864e5;
    const kevSince = Date.now() - Math.max(days, 30) * 864e5;
    const match = (text) => keywords.filter((k) => text.includes(k));
    const nvdIds = new Set();
    const items = (data.nvd || []).map((v) => {
      nvdIds.add(v.id);
      const kev = kevMap.get(v.id);
      const hay = `${v.id} ${v.desc} ${v.products.join(' ')} ${kev ? kev.vendor + ' ' + kev.product : ''}`.toLowerCase();
      return { ...v, date: v.published, kev, kw: match(hay) };
    });
    for (const k of data.kev || []) {
      if (nvdIds.has(k.id)) continue;
      const hay = `${k.id} ${k.vendor} ${k.product} ${k.name} ${k.desc}`.toLowerCase();
      const kw = match(hay);
      const recent = Date.parse(k.added) >= kevSince;
      if (!kw.length && !recent) continue;
      items.push({ id: k.id, date: k.added, desc: `${k.name}. ${k.desc}`, score: null, severity: 'CRITICAL', vector: '', products: [`${k.vendor}:${k.product}`], refs: [], kev: k, kw, kevOnly: true });
    }
    return items.filter((i) => {
      if (scope === 'mine' && !i.kw.length) return false;
      if (scope === 'kev' && !i.kev) return false;
      if (!i.kevOnly && Date.parse(i.date) < since) return false;
      if (minSev && !i.kev && (i.score == null || i.score < minSev)) return false;
      return true;
    }).sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  }

  function renderCves() {
    document.querySelectorAll('[data-scope]').forEach((b) => b.classList.toggle('on', b.dataset.scope === scope));
    document.querySelectorAll('[data-sev]').forEach((b) => b.classList.toggle('on', Number(b.dataset.sev) === minSev));
    if (!data) return;
    const q = $('#cve-q').value.trim().toLowerCase();
    const list = build().filter((i) => !q || `${i.id} ${i.desc} ${i.products.join(' ')}`.toLowerCase().includes(q));
    const fmt = (d) => { const x = new Date(d); return isNaN(x) ? '' : `${pad(x.getDate())}.${pad(x.getMonth() + 1)}.${x.getFullYear()}`; };
    $('#cve-list').innerHTML = list.slice(0, 400).map((i) => {
      const sev = i.kev && !i.score ? 'CRITICAL' : (SEV_ORDER[i.severity] != null ? i.severity : 'NONE');
      return `<button type="button" class="cv sev-${sev}${openId === i.id ? ' open' : ''}" data-id="${esc(i.id)}">
        <span class="r1">
          <span class="id">${esc(i.id)}</span>
          ${i.score != null ? `<span class="sc">${i.score.toFixed(1)} ${esc(i.severity)}</span>` : ''}
          ${i.kev ? '<span class="kev">AKTYWNIE WYKORZYSTYWANA</span>' : ''}
          ${i.kev?.ransomware ? '<span class="rw">ransomware</span>' : ''}
          ${i.kw.length ? `<span class="kw">#${i.kw.map(esc).join(' #')}</span>` : ''}
          <span class="dt">${fmt(i.date)}</span>
        </span>
        <span class="ds">${esc(i.desc)}</span>
        <span class="more">
          ${i.products.length ? `produkty: ${esc(i.products.join(', '))}<br>` : ''}
          ${i.vector ? `wektor: ${esc(i.vector)}<br>` : ''}
          ${i.kev ? `CISA KEV: dodano ${esc(i.kev.added)}, termin ${esc(i.kev.due)} — ${esc(i.kev.action)}<br>` : ''}
          <a href="https://nvd.nist.gov/vuln/detail/${encodeURIComponent(i.id)}">NVD ↗</a>${i.refs.map((r) => `<a href="${esc(r)}">${esc(r.replace(/^https?:\/\//, '').slice(0, 60))} ↗</a>`).join('')}
        </span>
      </button>`;
    }).join('') || `<div class="empty">${scope === 'mine' ? 'brak podatności dla Twoich słów kluczowych w wybranym okresie' : 'brak wyników'}</div>`;
    const crit = list.filter((i) => i.kev || (i.score ?? 0) >= 9).length;
    $('#cve-count').textContent = `${list.length} podatności${crit ? ` · ${crit} krytycznych/KEV` : ''} · NVD ${data.nvd?.length || 0} z ${days} dni · KEV ${data.kev?.length || 0}`;
    updateBadge();
  }
  function myImportant() {
    if (!data) return [];
    const save = { scope, minSev };
    scope = 'mine'; minSev = 0;
    const r = build().filter((i) => i.kev || (i.score ?? 0) >= 9);
    scope = save.scope; minSev = save.minSev;
    return r;
  }
  function updateBadge() {
    const fresh = myImportant().filter((i) => !seen.has(i.id));
    const b = $('#cve-badge');
    b.hidden = !fresh.length; b.textContent = fresh.length;
    return fresh;
  }
  function markSeen() {
    myImportant().forEach((i) => seen.add(i.id));
    store.set('cveSeen', JSON.stringify([...seen].slice(-3000)));
    updateBadge();
  }
  window.addEventListener('h3x-view', (e) => { if (e.detail === 'cyber') setTimeout(markSeen, 1500); });

  $('#cve-list').addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (a) { e.preventDefault(); hx.openExternal(a.href); return; }
    const c = e.target.closest('.cv'); if (!c) return;
    openId = openId === c.dataset.id ? null : c.dataset.id;
    c.classList.toggle('open', openId === c.dataset.id);
    document.querySelectorAll('.cv.open').forEach((x) => { if (x !== c) x.classList.remove('open'); });
  });
  document.querySelectorAll('[data-scope]').forEach((b) => { b.onclick = () => { scope = b.dataset.scope; store.set('cveScope', scope); renderCves(); }; });
  document.querySelectorAll('[data-sev]').forEach((b) => { b.onclick = () => { minSev = Number(b.dataset.sev); store.set('cveSev', String(minSev)); renderCves(); }; });
  $('#cve-q').oninput = renderCves;
  $('#cve-days').onchange = () => { days = Number($('#cve-days').value); store.set('cveDays', String(days)); loadCves(true); };

  async function loadCves(force) {
    const btn = $('#cve-refresh'); btn.classList.add('spin');
    $('#cve-sync').textContent = 'pobieranie…';
    setCmd('cve-fetch --nvd --cisa-kev');
    const r = await hx.cve(force, days);
    btn.classList.remove('spin');
    if (r.error) { $('#cve-err').textContent = '⚠ ' + r.error; $('#cve-sync').textContent = '—'; return; }
    const before = new Set(updateBadge().map((i) => i.id));
    data = r;
    const d = new Date(r.fetchedAt);
    $('#cve-sync').textContent = `sync ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    $('#cve-err').textContent = r.errors?.length ? '⚠ ' + r.errors.join(' · ') : '';
    renderCves();
    // notify about new critical / exploited issues matching my keywords
    const fresh = updateBadge().filter((i) => !before.has(i.id));
    if (fresh.length && seen.size) {
      try { new Notification(`CVE: ${fresh.length} nowych krytycznych dla Twoich słów kluczowych`, { body: fresh.slice(0, 3).map((i) => `${i.id}${i.kev ? ' (KEV)' : ''} #${i.kw.join(' #')}`).join('\n') }); } catch { /* ignore */ }
    } else if (!seen.size) markSeen(); // first run: do not flood
  }
  $('#cve-refresh').onclick = () => loadCves(true);
  renderChips();
  renderCves();
  loadCves(false);
  setInterval(() => loadCves(false), 2 * 3600e3);
})();
