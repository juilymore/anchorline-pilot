const k = process.env.TEST_ALPACA_API_KEY!, s = process.env.TEST_ALPACA_SECRET_KEY!;
const H = { 'APCA-API-KEY-ID': k, 'APCA-API-SECRET-KEY': s, 'Content-Type': 'application/json' }; const T = 'https://paper-api.alpaca.markets';
(async () => {
  const px = (await (await fetch('https://data.alpaca.markets/v2/stocks/trades/latest?symbols=AAPL&feed=iex', { headers: H })).json()).trades.AAPL.p; const limit = (Math.round(px / 2 * 100) / 100).toFixed(2);
  const body = { symbol: 'AAPL', qty: '1', side: 'buy', type: 'limit', limit_price: limit, time_in_force: 'gtc', order_class: 'bracket', take_profit: { limit_price: (px * 1.08).toFixed(2) }, stop_loss: { stop_price: (px * 0.96 / 2).toFixed(2) }, client_order_id: 'setup-check-' + Date.now() };
  const r = await fetch(T + '/v2/orders', { method: 'POST', headers: H, body: JSON.stringify(body) }); const o: any = await r.json(); console.log('submit', r.status, o.status, 'limit', limit, 'market', px);
  if (!r.ok) { console.log(JSON.stringify(o)); return; }
  const g: any = await (await fetch(`${T}/v2/orders/${o.id}?nested=true`, { headers: H })).json(); console.log('read back:', g.status, g.order_class, g.type, g.time_in_force, 'legs', (g.legs || []).length, 'filled', g.filled_qty);
  const d = await fetch(`${T}/v2/orders/${o.id}`, { method: 'DELETE', headers: H }); console.log('cancel http', d.status);
  await new Promise(r => setTimeout(r, 2000)); const c: any = await (await fetch(`${T}/v2/orders/${o.id}?nested=true`, { headers: H })).json(); console.log('after cancel:', c.status, (c.legs || []).map((l: any) => l.status).join(','));
  const pos: any = await (await fetch(`${T}/v2/positions`, { headers: H })).json(); console.log('positions', pos.length);
})();
