// Récupère les cours chez Yahoo Finance (côté serveur, sans limite CORS) et écrit un fichier JSON.
// Usage : node scripts/fetch-quotes.mjs quotes.json
import { writeFileSync } from 'node:fs';

const SYMBOLS = ['^FCHI', 'CW8.PA', 'PCEU.PA', 'PE500.PA', 'DCAM.PA', 'GPEA.PA'];   // à garder identique à index.html
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const HOSTS = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];

async function getJson(url) {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
  return r.json();
}
const quote = (closes, prevFallback, currency) => {
  const c = closes.filter(v => v != null);
  const value = c[c.length - 1], prev = c.length > 1 ? c[c.length - 2] : prevFallback;
  return value > 0 && prev > 0 ? { value, change: (value / prev - 1) * 100, currency } : null;
};

const out = {};
// 1) Une requête groupée.
for (const h of HOSTS) {
  try {
    const j = await getJson(`https://${h}/v8/finance/spark?symbols=${SYMBOLS.map(encodeURIComponent).join(',')}&range=5d&interval=1d`);
    for (const s of SYMBOLS) if (j[s]) { const q = quote(j[s].close || [], j[s].chartPreviousClose, undefined); if (q) out[s] = q; }
    break;
  } catch (e) { console.error(String(e)); }
}
// 2) Les symboles manquants, un par un.
for (const s of SYMBOLS.filter(x => !out[x])) {
  for (const h of HOSTS) {
    try {
      const j = await getJson(`https://${h}/v8/finance/chart/${encodeURIComponent(s)}?interval=1d&range=5d`);
      const r = j.chart.result[0];
      const closes = r.indicators.quote[0].close;
      if (r.meta.regularMarketPrice > 0) closes.push(r.meta.regularMarketPrice);
      const q = quote(closes, r.meta.chartPreviousClose, r.meta.currency);
      if (q) { out[s] = q; break; }
    } catch (e) { console.error(String(e)); }
  }
}
const missing = SYMBOLS.filter(s => !out[s]);
console.log('cours reçus :', Object.keys(out).join(', ') || 'aucun', '| manquants :', missing.join(', ') || 'aucun');
if (!Object.keys(out).length) { console.error('Aucun cours reçu : fichier non écrit.'); process.exit(1); }
writeFileSync(process.argv[2] || 'quotes.json', JSON.stringify({ ts: Date.now(), quotes: out }, null, 1) + '\n');
