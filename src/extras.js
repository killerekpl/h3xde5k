'use strict';
// Small data sources for the dashboard: IMGW weather warnings and exchange rates.
const { ipcMain } = require('electron');

module.exports = function setupExtras({ fetchWithTimeout }) {
  const getJson = async (url) => {
    const r = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 15000);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  };

  // ------------------------------------------------------------ IMGW (danepubliczne.imgw.pl)
  // TERYT: 02 = dolnośląskie, 0264 = Wrocław (miasto), 0223 = powiat wrocławski
  const pick = (o, ...keys) => { for (const k of keys) if (o[k] != null && o[k] !== '') return o[k]; return null; };
  async function imgwWarnings(region = '02', local = ['0264', '0223']) {
    const raw = await getJson('https://danepubliczne.imgw.pl/api/data/warningsmeteo');
    const list = Array.isArray(raw) ? raw : [];
    const out = [];
    for (const w of list) {
      const teryt = (Array.isArray(w.teryt) ? w.teryt : String(w.teryt || '').split(/[,\s]+/)).map(String);
      if (!teryt.some((t) => t.startsWith(region))) continue;
      const level = Number(pick(w, 'stopien', 'stopień', 'level')) || 1;
      out.push({
        id: String(pick(w, 'id') ?? Math.random()),
        event: String(pick(w, 'nazwa_zdarzenia', 'zdarzenie', 'name') || 'ostrzeżenie'),
        level,
        probability: Number(pick(w, 'prawdopodobienstwo', 'prawdopodobieństwo')) || null,
        from: pick(w, 'obowiazuje_od', 'obowiązuje_od', 'od'),
        to: pick(w, 'obowiazuje_do', 'obowiązuje_do', 'do'),
        published: pick(w, 'opublikowano'),
        text: String(pick(w, 'tresc', 'treść', 'content') || '').trim(),
        comment: String(pick(w, 'komentarz') || '').trim(),
        local: teryt.some((t) => local.some((l) => t.startsWith(l))),
        areas: teryt.filter((t) => t.startsWith(region)).length
      });
    }
    out.sort((a, b) => (b.local - a.local) || (b.level - a.level));
    return { warnings: out, fetchedAt: Date.now() };
  }

  // ------------------------------------------------------------ NBP + CoinGecko
  async function rates() {
    const res = { fiat: [], crypto: [], fetchedAt: Date.now(), errors: [] };
    try {
      const t = await getJson('https://api.nbp.pl/api/exchangerates/tables/A/last/2/?format=json');
      const [prev, cur] = t.length > 1 ? t : [null, t[0]];
      for (const code of ['EUR', 'USD', 'CHF', 'GBP']) {
        const now = cur.rates.find((r) => r.code === code);
        const before = prev?.rates.find((r) => r.code === code);
        if (now) res.fiat.push({ code, mid: now.mid, change: before ? ((now.mid - before.mid) / before.mid) * 100 : null, date: cur.effectiveDate });
      }
    } catch (e) { res.errors.push('NBP: ' + e.message); }
    try {
      const c = await getJson('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=pln,usd&include_24hr_change=true');
      for (const [id, code] of [['bitcoin', 'BTC'], ['ethereum', 'ETH']]) {
        const v = c[id];
        if (v) res.crypto.push({ code, pln: v.pln, usd: v.usd, change: v.pln_24h_change ?? v.usd_24h_change ?? null });
      }
    } catch (e) { res.errors.push('CoinGecko: ' + e.message); }
    return res;
  }

  ipcMain.handle('imgw:get', async () => { try { return await imgwWarnings(); } catch (e) { return { error: String(e.message || e) }; } });
  ipcMain.handle('rates:get', () => rates());
};
