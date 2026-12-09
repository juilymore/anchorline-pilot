import { SOURCES } from '../lib/news';
(async () => {
  const since = new Date(Date.now() - 18 * 3600_000).toISOString();
  for (const s of SOURCES) {
    try { const items = await s.run(since); console.log(s.name.padEnd(12), 'OK ', items.length, 'items', items[0] ? '| e.g. ' + items[0].headline.slice(0, 70) + ' | tickers ' + items[0].tickers.join(',') : ''); }
    catch (e: any) { console.log(s.name.padEnd(12), 'FAIL', String(e.message).slice(0, 120)); }
  }
})();
