'use strict';
// In-app replacements for window.alert / window.confirm.
// Native alert()/confirm() in Electron on Windows leave text inputs unable to take
// keyboard focus afterwards, so the app never uses them.
(() => {
  let queue = Promise.resolve();
  function show({ title, message, ok = 'OK', cancel = null, danger = false }) {
    const run = () => new Promise((resolve) => {
      const prev = document.activeElement;
      const bg = document.createElement('div');
      bg.className = 'modal-bg dlg-bg';
      bg.innerHTML = `<div class="modal dlg" role="alertdialog" aria-modal="true">
        <div class="ph"><span class="ph-title"></span></div>
        <div class="modal-body"><p class="dlg-msg"></p></div>
        <div class="modal-foot">${cancel ? '<button type="button" class="btn-ghost" data-r="0"></button>' : ''}<button type="button" class="${danger ? 'btn-danger' : 'btn-primary sm'}" data-r="1"></button></div>
      </div>`;
      bg.querySelector('.ph-title').textContent = title || (cancel ? '// POTWIERDŹ' : '// INFORMACJA');
      bg.querySelector('.dlg-msg').textContent = message;
      bg.querySelector('[data-r="1"]').textContent = ok;
      if (cancel) bg.querySelector('[data-r="0"]').textContent = cancel;
      (document.querySelector('.app') || document.body).appendChild(bg);
      const done = (v) => {
        bg.remove();
        document.removeEventListener('keydown', onKey, true);
        resolve(v);
        try { if (prev && prev.isConnected) prev.focus(); } catch { /* ignore */ }
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
        else if (e.key === 'Enter' && !e.target.closest('button[data-r="0"]')) { e.preventDefault(); e.stopPropagation(); done(true); }
      };
      document.addEventListener('keydown', onKey, true);
      bg.addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) done(b.dataset.r === '1'); });
      bg.querySelector('[data-r="1"]').focus();
    });
    const p = queue.then(run, run);
    queue = p.catch(() => {});
    return p;
  }
  window.h3xConfirm = (message, opts = {}) => show({ message, ok: opts.ok || 'TAK', cancel: opts.cancel || 'ANULUJ', danger: opts.danger !== false, title: opts.title });
  window.h3xAlert = (message, opts = {}) => show({ message, ok: 'OK', title: opts.title }).then(() => undefined);
  // safety net: never fall back to the native dialogs
  window.alert = (m) => { window.h3xAlert(String(m)); };
})();
