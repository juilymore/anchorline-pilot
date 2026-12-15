import { redirect } from 'next/navigation';
import { Shell } from '@/lib/ui';
import { q } from '@/lib/db';
export const dynamic = 'force-dynamic';
export default async function StockIndex() {
  let target: string | null = null;
  try {
    const r = await q(`SELECT symbol FROM trades WHERE dry=false AND status<>'cancelled' ORDER BY (status IN ('open','pending','closing')) DESC, id DESC LIMIT 1`);
    target = r[0]?.symbol ?? null;
  } catch { /* fall through to the friendly page */ }
  if (target) redirect('/stock/' + encodeURIComponent(target));
  return <Shell title="Stocks"><div className="card"><b>No stock has been traded yet.</b><p className="mute">Once the system buys something, each stock gets its own page here with its price, stop, target, the news behind the trade and how it is doing.</p></div></Shell>;
}
