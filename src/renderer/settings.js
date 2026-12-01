'use strict';
/* global hx */
// Settings dialog + update indicator.
(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const setCmd = (t) => { $('#cmd-line').textContent = t; };
  const modal = $('#set-modal');
  const work = $('#set-work');
  let full = null;
  let upd = null;
  let section = 'general';

  // ================================================================ update indicator in the status strip
  function renderUpdBadge() {
    const b = $('#st-update');
    if (!upd) { b.hidden = true; return; }
    b.classList.remove('dl');
    if (upd.state === 'ready') { b.hidden = false; b.textContent = `⬆ v${upd.latest} GOTOWA — RESTART`; b.title = 'Kliknij, aby zainstalować aktualizację i uruchomić ponownie'; }
    else if (upd.state === 'available') { b.hidden = false; b.textContent = `⬆ v${upd.latest} — POBIERZ`; b.title = 'Wersja portable: kliknij, aby otworzyć stronę wydania'; }
    else if (upd.state === 'downloading') { b.hidden = false; b.classList.add('dl'); b.textContent = `⬇ v${upd.latest || ''} ${upd.percent || 0}%`; b.title = 'Pobieranie aktualizacji w tle'; }
    else b.hidden = true;
  }
  $('#st-update').onclick = () => {
    if (upd?.state === 'ready') hx.update.install();
    else if (upd?.state === 'available' && upd.url) hx.openExternal(upd.url);
    else openSettings('update');
  };
  hx.update.onStatus((s) => { upd = { ...(upd || {}), ...s }; renderUpdBadge(); if (!modal.hidden && section === 'update') renderSection(); });
  hx.update.get().then((s) => { upd = s; renderUpdBadge(); });

  // ================================================================ dialog
  async function openSettings(sec) {
    full = await hx.cfg.full();
    upd = await hx.update.get();
    $('#set-ver').textContent = `v${full.version}${full.portable ? ' · portable' : ''}`;
    modal.hidden = false;
    show(sec || section);
  }
  const close = () => { modal.hidden = true; };
  $('#btn-settings').onclick = () => openSettings();
  $('#set-close').onclick = close;
  hx.cfg.onOpen(() => openSettings());
  modal.addEventListener('mousedown', (e) => { if (e.target === modal) close(); });
  modal.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.target.closest('input, textarea, select')) close(); else if (e.key === 'Escape') e.target.blur(); });
  document.addEventListener('keydown', (e) => { if (e.ctrlKey && e.key === ',') { e.preventDefault(); modal.hidden ? openSettings() : close(); } }, true);
  $('#set-nav').addEventListener('click', (e) => { const b = e.target.closest('[data-sec]'); if (b) show(b.dataset.sec); });

  function show(sec) {
    section = sec;
    document.querySelectorAll('#set-nav [data-sec]').forEach((b) => b.classList.toggle('on', b.dataset.sec === sec));
    renderSection();
  }
  const check = (id, label, on, hint = '') => `<label class="check"><input type="checkbox" id="${id}"${on ? ' checked' : ''}> ${label}</label>${hint ? `<p class="hint">${hint}</p>` : ''}`;

  const SECTIONS = {
    // ---------------------------------------------------------------- general
    general: {
      html: () => `<h3>OGÓLNE</h3>
        <div class="card"><h4>URUCHAMIANIE</h4>
          ${check('g-auto', 'Uruchamiaj razem z Windows', full.autostart, full.packaged ? '' : 'Działa tylko w zbudowanej aplikacji (.exe).')}
          ${check('g-hidden', 'Przy autostarcie uruchamiaj schowaną w zasobniku', full.startHidden)}
          ${check('g-tray', 'Przycisk ✕ chowa okno do zasobnika (zamiast zamykać)', full.closeToTray)}
        </div>
        <div class="card"><h4>GLOBALNY SKRÓT „QUAKE”</h4>
          <p class="hint">Skrót, wysokość i chowanie po kliknięciu obok ustawisz w menu <b class="c-acc">MOTYW ▾</b> w pasku statusu. Obecnie: <b class="c-acc">${esc(full.quake.enabled ? full.quake.hotkey.replace('Control', 'Ctrl') : 'wyłączony')}</b></p>
        </div>
        <div class="card"><h4>DANE APLIKACJI</h4>
          <p class="hint">Konfiguracja: ${esc(full.userDir)}<br>Program: ${esc(full.exe)}</p>
        </div>`,
      init() {
        $('#g-auto').onchange = () => hx.settings.set({ autostart: $('#g-auto').checked });
        $('#g-hidden').onchange = () => hx.cfg.apply({ startHidden: $('#g-hidden').checked });
        $('#g-tray').onchange = () => hx.cfg.apply({ closeToTray: $('#g-tray').checked });
      }
    },
    // ---------------------------------------------------------------- look
    look: {
      html: () => `<h3>WYGLĄD</h3>
        <div class="card"><h4>MOTYW KOLORYSTYCZNY</h4><div class="swatches" id="l-themes"></div></div>
        <div class="card"><h4>SKALA INTERFEJSU</h4>
          <div class="row"><button type="button" class="btn-ghost" id="l-zm">−</button><b class="c-acc" id="l-zv">${Math.round(full.zoom * 100)}%</b><button type="button" class="btn-ghost" id="l-zp">+</button><button type="button" class="btn-ghost" id="l-z1">100%</button></div>
          <p class="hint">Także Ctrl + kółko myszy albo Ctrl + / − / 0.</p>
        </div>
        <div class="card"><h4>UKŁAD DASHBOARDU</h4>
          <p class="hint">Ukrywanie, przesuwanie i zmiana szerokości paneli. Tryb edycji włączysz też przyciskiem <b class="c-acc">▦ UKŁAD</b> na pasku skrótów albo prawym klikiem na nagłówku panelu.</p>
          <div class="row"><button type="button" class="btn-primary sm" id="l-layout">▦ EDYTUJ UKŁAD TERAZ</button></div>
        </div>`,
      init() {
        const cur = document.documentElement.dataset.theme;
        $('#l-themes').innerHTML = (window.h3xThemes || []).map((x) => `<button type="button" class="swatch${x.id === cur ? ' on' : ''}" data-t="${x.id}"><i style="background:${x.a}"></i><i style="background:${x.b}"></i>${x.name}</button>`).join('');
        $('#l-themes').onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; window.h3xApplyTheme?.(b.dataset.t); document.querySelectorAll('#l-themes .swatch').forEach((x) => x.classList.toggle('on', x === b)); };
        const z = async (v) => { const nz = await hx.zoom.set(v); full.zoom = nz; $('#l-zv').textContent = Math.round(nz * 100) + '%'; };
        $('#l-layout').onclick = () => { close(); window.h3xEditLayout?.(); };
        $('#l-zm').onclick = () => z(full.zoom - 0.05); $('#l-zp').onclick = () => z(full.zoom + 0.05); $('#l-z1').onclick = () => z(1);
      }
    },
    // ---------------------------------------------------------------- weather
    weather: {
      html: () => `<h3>POGODA I OSTRZEŻENIA</h3>
        <div class="card"><h4>MIASTO</h4>
          <p class="st-line">Obecnie: <b class="c-acc">${esc(full.city.name)}</b> <span class="muted">(${full.city.lat.toFixed(2)}, ${full.city.lon.toFixed(2)})</span></p>
          <form class="row" id="w-geo-form" autocomplete="off"><input type="text" id="w-geo-q" placeholder="wpisz nazwę miasta, np. Kraków" spellcheck="false" style="flex:1"><button type="submit" class="btn-ghost">SZUKAJ</button></form>
          <div class="geo" id="w-geo"></div>
        </div>
        <div class="card"><h4>OSTRZEŻENIA IMGW — WOJEWÓDZTWO</h4>
          <select id="w-reg" class="qk-sel" style="height:30px;max-width:260px">${Object.entries(window.h3xRegions || {}).map(([k, v]) => `<option value="${k}"${k === full.imgwRegion ? ' selected' : ''}>${v}</option>`).join('')}</select>
          <p class="hint">Oznaczenie „Wrocław” i powiadomienia działają dla dolnośląskiego.</p>
        </div>`,
      init() {
        $('#w-geo-form').onsubmit = async (e) => {
          e.preventDefault();
          const q = $('#w-geo-q').value.trim(); if (!q) return;
          $('#w-geo').innerHTML = '<span class="hint" style="padding:8px">szukanie…</span>';
          const r = await hx.cfg.geocode(q);
          if (r.error || !r.length) { $('#w-geo').innerHTML = `<span class="hint" style="padding:8px">${r.error ? 'błąd: ' + esc(r.error) : 'nic nie znaleziono'}</span>`; return; }
          $('#w-geo').innerHTML = r.map((x, i) => `<button type="button" data-i="${i}">${esc(x.name)} <span class="muted">— ${esc(x.admin)} (${x.lat.toFixed(2)}, ${x.lon.toFixed(2)})</span></button>`).join('');
          $('#w-geo').onclick = async (ev) => {
            const b = ev.target.closest('[data-i]'); if (!b) return;
            const x = r[Number(b.dataset.i)];
            const s = await hx.cfg.apply({ city: { name: x.name, lat: x.lat, lon: x.lon } });
            full.city = s.city; renderSection();
            window.h3xReloadWeather?.(); setCmd(`pogoda: ${x.name}`);
          };
        };
        $('#w-reg').onchange = async () => { await hx.cfg.apply({ imgwRegion: $('#w-reg').value }); full.imgwRegion = $('#w-reg').value; window.h3xReloadImgw?.(); };
      }
    },
    // ---------------------------------------------------------------- RSS
    rss: {
      feeds: null,
      html: () => `<h3>KANAŁY RSS</h3>
        <div class="row"><span class="hint">odświeżaj co</span><input type="number" id="r-min" min="1" max="240" style="width:80px"><span class="hint">min</span><span class="grow"></span>
          <button type="button" class="btn-ghost" id="r-add">+ KANAŁ</button><button type="button" class="btn-primary sm" id="r-save">ZAPISZ I ODŚWIEŻ</button></div>
        <div class="feed-tbl" id="r-tbl"></div>
        <p class="hint">Wyłączone kanały (odznaczone) zostają na liście, ale nie są pobierane. Adres musi wskazywać na kanał RSS/Atom (zwykle kończy się na /feed, /rss lub .xml).</p>`,
      async init() {
        const cfg = await hx.cfg.feeds();
        this.feeds = cfg.feeds.map((f) => ({ ...f }));
        $('#r-min').value = cfg.refreshMinutes;
        const CATS = [['PL', 'POLSKA'], ['WORLD', 'ŚWIAT'], ['TECH', 'TECH'], ['SPACE', 'KOSMOS'], ['CYBER', 'CYBER']];
        const draw = () => {
          $('#r-tbl').innerHTML = this.feeds.map((f, i) => `<div class="feed-row${f.enabled === false ? ' off' : ''}" data-i="${i}">
            <input type="checkbox" data-f="enabled" ${f.enabled === false ? '' : 'checked'} aria-label="Włączony">
            <select class="qk-sel" data-f="cat" aria-label="Kategoria">${CATS.map(([k, l]) => `<option value="${k}"${k === f.cat ? ' selected' : ''}>${l}</option>`).join('')}</select>
            <input type="text" data-f="name" value="${esc(f.name)}" placeholder="nazwa" aria-label="Nazwa">
            <input type="text" data-f="url" value="${esc(f.url)}" placeholder="https://…/feed" aria-label="Adres" spellcheck="false">
            <button type="button" class="ln-tool del" data-del aria-label="Usuń kanał">✕</button></div>`).join('');
        };
        draw();
        $('#r-tbl').addEventListener('input', (e) => {
          const row = e.target.closest('.feed-row'); if (!row) return;
          const f = this.feeds[Number(row.dataset.i)]; const k = e.target.dataset.f;
          f[k] = k === 'enabled' ? e.target.checked : e.target.value;
          row.classList.toggle('off', f.enabled === false);
        });
        $('#r-tbl').addEventListener('click', (e) => { if (e.target.closest('[data-del]')) { this.feeds.splice(Number(e.target.closest('.feed-row').dataset.i), 1); draw(); } });
        $('#r-add').onclick = () => { this.feeds.push({ cat: 'TECH', name: '', url: '', enabled: true }); draw(); $('#r-tbl .feed-row:last-child [data-f=url]').focus(); };
        $('#r-save').onclick = async () => {
          const r = await hx.cfg.saveFeeds({ refreshMinutes: $('#r-min').value, feeds: this.feeds });
          this.feeds = r.feeds.map((f) => ({ ...f })); draw();
          setCmd(`rss: zapisano ${r.feeds.length} kanałów, odświeżanie co ${r.refreshMinutes} min`);
          $('#r-save').textContent = 'ZAPISANO ✓'; setTimeout(() => { const b = $('#r-save'); if (b) b.textContent = 'ZAPISZ I ODŚWIEŻ'; }, 1500);
        };
      }
    },
    // ---------------------------------------------------------------- notes
    notes: {
      html: () => `<h3>NOTATKI</h3>
        <div class="card"><h4>FOLDER NOTATEK</h4>
          <p class="st-line" id="n-dir">${esc(full.notesDir)}</p>
          <div class="row"><button type="button" class="btn-ghost" id="n-pick">ZMIEŃ FOLDER…</button><button type="button" class="btn-ghost" id="n-open">OTWÓRZ W EKSPLORATORZE</button></div>
          <p class="hint">Możesz wskazać folder na OneDrive/Dropbox albo vault Obsidiana — notatki to zwykłe pliki .md. Import z Obsidiana i Joplina: przycisk ⇩ nad listą notatek.</p>
        </div>`,
      init() {
        $('#n-pick').onclick = async () => { const d = await hx.cfg.pickNotesDir(); if (d) { full.notesDir = d; $('#n-dir').textContent = d; window.h3xReloadNotes?.(); setCmd('notatki: ' + d); } };
        $('#n-open').onclick = () => hx.notes.openDir();
      }
    },
    // ---------------------------------------------------------------- updates
    update: {
      html: () => {
        const s = upd || {};
        const line = {
          idle: 'jeszcze nie sprawdzano', checking: 'sprawdzanie…', current: `masz najnowszą wersję (v${s.latest || full.version})`,
          downloading: `pobieranie v${s.latest || ''}… ${s.percent || 0}%`, ready: `v${s.latest} pobrana — gotowa do instalacji`,
          available: `dostępna v${s.latest} (wersja portable — pobierz ręcznie)`, error: `błąd: ${s.error || ''}`, dev: s.error || 'tryb deweloperski'
        }[s.state] || s.state;
        return `<h3>AKTUALIZACJE</h3>
        <div class="card"><h4>STAN</h4>
          <p class="st-line">Zainstalowana: <b class="c-acc">v${esc(full.version)}</b> · ${full.portable ? 'wersja portable (tylko sprawdzanie)' : 'wersja instalowana (pobiera i instaluje sama)'}</p>
          <p class="st-line">${esc(line)}</p>
          <div class="row">
            <button type="button" class="btn-ghost" id="u-check">SPRAWDŹ TERAZ</button>
            ${s.state === 'ready' ? '<button type="button" class="btn-primary sm" id="u-install">ZAINSTALUJ I URUCHOM PONOWNIE</button>' : ''}
            ${s.state === 'available' && s.url ? '<button type="button" class="btn-primary sm" id="u-open">OTWÓRZ STRONĘ WYDANIA</button>' : ''}
          </div>
          ${check('u-auto', 'Sprawdzaj automatycznie (przy starcie i co 4 godziny)', s.auto !== false)}
        </div>
        <div class="card"><h4>DOSTĘP DO PRYWATNEGO REPOZYTORIUM</h4>
          <p class="hint">Repozytorium <b>killerekpl/h3xde5k</b> jest prywatne, więc aplikacja potrzebuje tokenu GitHub <b>tylko do odczytu</b>. Utwórz go na github.com → Settings → Developer settings → <b>Fine-grained tokens</b> → Generate: <i>Repository access</i> = tylko h3xde5k, <i>Permissions</i> → <b>Contents: Read-only</b>. Token jest zapisywany zaszyfrowany przez Windows i używany wyłącznie do pobierania wydań.</p>
          <form class="row" id="u-tok-form" autocomplete="off">
            <label class="sr" for="u-tok">Token GitHub</label>
            <input type="password" id="u-tok" placeholder="${s.hasToken ? 'token zapisany ✓ — wpisz nowy, aby zmienić' : 'github_pat_…'}" style="flex:1" spellcheck="false">
            <button type="submit" class="btn-ghost">ZAPISZ</button>
            ${s.hasToken ? '<button type="button" class="btn-danger" id="u-tok-del">USUŃ TOKEN</button>' : ''}
          </form>
        </div>`;
      },
      init() {
        $('#u-check').onclick = () => hx.update.check();
        $('#u-install') && ($('#u-install').onclick = () => hx.update.install());
        $('#u-open') && ($('#u-open').onclick = () => hx.openExternal(upd.url));
        $('#u-auto').onchange = async () => { await hx.update.config({ auto: $('#u-auto').checked }); upd.auto = $('#u-auto').checked; };
        $('#u-tok-form').onsubmit = async (e) => {
          e.preventDefault();
          const v = $('#u-tok').value.trim(); if (!v) return;
          const r = await hx.update.config({ token: v });
          if (r.error) { await h3xAlert(r.error); return; }
          upd.hasToken = true; renderSection(); hx.update.check();
        };
        $('#u-tok-del') && ($('#u-tok-del').onclick = async () => { await hx.update.config({ token: '' }); upd.hasToken = false; renderSection(); });
      }
    },
    // ---------------------------------------------------------------- backup
    backup: {
      html: () => `<h3>KOPIA ZAPASOWA KONFIGURACJI</h3>
        <div class="card"><h4>EKSPORT</h4>
          <p class="hint">Jeden plik JSON z: ustawieniami, paskiem skrótów, sesjami SSH (z tunelami), znanymi hostami, snippetami i kanałami RSS. <b>Bez haseł i tokenów</b> — te zostają zaszyfrowane na tym komputerze. Notatki to zwykłe pliki w swoim folderze.</p>
          <div class="row"><button type="button" class="btn-primary sm" id="b-exp">EKSPORTUJ…</button><span class="hint" id="b-res"></span></div>
        </div>
        <div class="card"><h4>IMPORT</h4>
          <p class="hint">Zastępuje obecną konfigurację tą z pliku (np. na nowym komputerze) i uruchamia aplikację ponownie.</p>
          <div class="row"><button type="button" class="btn-ghost" id="b-imp">IMPORTUJ…</button></div>
        </div>`,
      init() {
        $('#b-exp').onclick = async () => { const r = await hx.cfg.exportAll(); if (r.ok) $('#b-res').textContent = '✓ zapisano: ' + r.file; };
        $('#b-imp').onclick = async () => { const r = await hx.cfg.importAll(); if (r?.error) await h3xAlert(r.error); };
      }
    },
    // ---------------------------------------------------------------- shortcuts
    keys: {
      html: () => `<h3>SKRÓTY KLAWISZOWE</h3><div class="kbd-tbl">${[
        ['Ctrl+1 / 2 / 3 / 4', 'Dashboard / SSH / Terminal / Cyber'], ['Ctrl+`', 'Quake: wysuń / schowaj (globalnie)'], ['Ctrl+,', 'Ustawienia'],
        ['Alt+1…9', 'Program lub sesja z paska skrótów'], ['Ctrl+N · Ctrl+S · Ctrl+M', 'Nowa notatka · zapisz · WYSIWYG/Markdown'], ['Ctrl+V (obrazek)', 'Wklej zrzut ekranu do notatki'],
        ['Ctrl+T · F5', 'Speedtest · odśwież dane'], ['Ctrl+Shift+S', 'Snippety (w terminalu SSH)'], ['Ctrl+Shift+M', 'MULTI: pisz do wszystkich sesji'],
        ['Ctrl+Shift+D', 'Podział ekranu SSH'], ['Ctrl+Shift+F', 'Panel SFTP'], ['Ctrl+Shift+C / V', 'Kopiuj / wklej w terminalu'], ['Ctrl+Tab', 'Następna zakładka terminala'],
        ['Ctrl+Shift+T / W', 'Nowa / zamknij kartę terminala'], ['Ctrl + / − / 0', 'Skala interfejsu']
      ].map(([k, v]) => `<kbd>${esc(k)}</kbd><span>${esc(v)}</span>`).join('')}</div>`,
      init() {}
    }
  };

  async function renderSection() {
    const s = SECTIONS[section];
    work.innerHTML = s.html();
    await s.init();
  }
})();
