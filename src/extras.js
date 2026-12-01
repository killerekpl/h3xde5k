'use strict';
// Small data sources for the dashboard: IMGW weather warnings and exchange rates.
const { ipcMain } = require('electron');

const fs = require('fs');
const path = require('path');

module.exports = function setupExtras({ fetchWithTimeout, userDir, getSettings = () => ({}) }) {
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

  // ------------------------------------------------------------ CVE: NVD 2.0 + CISA KEV
  const CVE_CACHE = path.join(userDir || '.', 'cve-cache.json');
  let cveCache = null;
  try { cveCache = JSON.parse(fs.readFileSync(CVE_CACHE, 'utf8')); } catch { /* none */ }
  const iso = (d) => d.toISOString().replace(/\.\d{3}Z$/, '.000');

  function nvdScore(m = {}) {
    const all = [...(m.cvssMetricV40 || []), ...(m.cvssMetricV31 || []), ...(m.cvssMetricV30 || []), ...(m.cvssMetricV2 || [])];
    const best = all.find((x) => x.type === 'Primary') || all[0];
    if (!best) return { score: null, severity: 'NONE', vector: '' };
    const d = best.cvssData || {};
    return { score: d.baseScore ?? null, severity: (d.baseSeverity || best.baseSeverity || 'NONE').toUpperCase(), vector: d.vectorString || '' };
  }
  function cpeProducts(cfgs = []) {
    const out = new Set();
    for (const c of cfgs) for (const n of c.nodes || []) for (const m of n.cpeMatch || []) {
      const parts = String(m.criteria || '').split(':');
      if (parts.length > 5) out.add(`${parts[3]}:${parts[4]}`.replace(/_/g, ' '));
    }
    return [...out].slice(0, 12);
  }
  async function fetchNvd(days) {
    const end = new Date(); const start = new Date(Date.now() - days * 864e5);
    const items = [];
    for (let startIndex = 0, total = 1, page = 0; startIndex < total && page < 4; page++) {
      const url = `https://services.nvd.nist.gov/rest/json/cves/2.0?pubStartDate=${iso(start)}&pubEndDate=${iso(end)}&resultsPerPage=2000&startIndex=${startIndex}`;
      const j = await getJsonLong(url);
      total = j.totalResults || 0;
      for (const v of j.vulnerabilities || []) {
        const c = v.cve; if (!c || c.vulnStatus === 'Rejected') continue;
        const sc = nvdScore(c.metrics);
        items.push({
          id: c.id, published: c.published, modified: c.lastModified,
          desc: (c.descriptions || []).find((d) => d.lang === 'en')?.value || '',
          ...sc, products: cpeProducts(c.configurations),
          refs: (c.references || []).slice(0, 6).map((r) => r.url)
        });
      }
      startIndex += j.resultsPerPage || 2000;
      if (startIndex < total) await new Promise((r) => setTimeout(r, 6500)); // public rate limit
    }
    return items;
  }
  async function getJsonLong(url) {
    const r = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 60000);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  async function fetchKev() {
    const j = await getJsonLong('https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json');
    return (j.vulnerabilities || []).map((v) => ({
      id: v.cveID, vendor: v.vendorProject, product: v.product, name: v.vulnerabilityName,
      added: v.dateAdded, desc: v.shortDescription, action: v.requiredAction, due: v.dueDate,
      ransomware: /known/i.test(v.knownRansomwareCampaignUse || '')
    }));
  }
  let cveRunning = null;
  async function getCves(force, days = 7) {
    const fresh = cveCache && Date.now() - cveCache.fetchedAt < 2 * 3600e3 && cveCache.days === days;
    if (fresh && !force) return cveCache;
    if (cveRunning) return cveRunning;
    cveRunning = (async () => {
      const errors = [];
      const [nvd, kev] = await Promise.all([
        fetchNvd(days).catch((e) => { errors.push('NVD: ' + e.message); return cveCache?.nvd || []; }),
        fetchKev().catch((e) => { errors.push('CISA KEV: ' + e.message); return cveCache?.kev || []; })
      ]);
      cveCache = { nvd, kev, days, fetchedAt: Date.now(), errors };
      try { fs.writeFileSync(CVE_CACHE, JSON.stringify(cveCache)); } catch { /* ignore */ }
      return cveCache;
    })();
    try { return await cveRunning; } finally { cveRunning = null; }
  }
  ipcMain.handle('cve:get', async (_e, force, days) => { try { return await getCves(!!force, Math.max(1, Math.min(30, Number(days) || 7))); } catch (e) { return { error: String(e.message || e) }; } });

  ipcMain.handle('imgw:get', async () => {
    const region = /^\d{2}$/.test(getSettings().imgwRegion || '') ? getSettings().imgwRegion : '02';
    try { return { ...(await imgwWarnings(region, region === '02' ? ['0264', '0223'] : [])), region }; } catch (e) { return { error: String(e.message || e) }; } });
  ipcMain.handle('rates:get', () => rates());
};
