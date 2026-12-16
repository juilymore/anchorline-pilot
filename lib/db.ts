import { neon } from '@neondatabase/serverless';
import { env } from './env';

let _sql: ReturnType<typeof neon> | null = null;
function client() {
  if (!_sql) {
    const url = env().databaseUrl;
    if (!url) throw new Error('DATABASE_URL missing');
    _sql = neon(url);
  }
  return _sql;
}

export type Row = Record<string, any>;

/** Parameterised query. q uses $1..$n placeholders. */
export const testHooks = { dbDown: false }; // evals flip this to simulate a database outage
export async function q(text: string, params: any[] = []): Promise<Row[]> {
  if (testHooks.dbDown) throw new Error('database unreachable (simulated)');
  const res = (await (client() as any).query(text, params)) as Row[];
  // The driver turns DATE columns into JS Dates at local midnight; keep them as 'YYYY-MM-DD' strings so day logic never shifts.
  for (const r of res) for (const k of Object.keys(r)) { const v = r[k]; if (v instanceof Date && /^(day|expires_on|entry_day)$/.test(k)) r[k] = `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`; }
  return res;
}
export async function q1(text: string, params: any[] = []): Promise<Row | null> {
  const r = await q(text, params);
  return r[0] ?? null;
}

export const SCHEMA: string[] = [
  `ALTER TABLE emails ADD COLUMN IF NOT EXISTS forwarded boolean DEFAULT false`,
  `ALTER TABLE reports ADD COLUMN IF NOT EXISTS state text DEFAULT 'sent'`,
  `CREATE UNIQUE INDEX IF NOT EXISTS reports_day_kind ON reports(day, kind)`,
  `CREATE TABLE IF NOT EXISTS premarket_queue (id serial PRIMARY KEY, news_key text UNIQUE NOT NULL, news_id int, item jsonb NOT NULL, text text, link text, judge jsonb NOT NULL, day date, used boolean DEFAULT false, created_at timestamptz DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS conditions (id serial PRIMARY KEY, key text NOT NULL, value jsonb NOT NULL, set_at timestamptz DEFAULT now(), email_id text, expires_on date, note text)`,
  `CREATE TABLE IF NOT EXISTS lease (name text PRIMARY KEY, holder text, expires_at timestamptz)`,
  `CREATE TABLE IF NOT EXISTS runs (id serial PRIMARY KEY, started_at timestamptz DEFAULT now(), finished_at timestamptz, trigger text, ok boolean, summary jsonb)`,
  `CREATE TABLE IF NOT EXISTS run_steps (id serial PRIMARY KEY, run_id int, step text, ok boolean, error text, ms int, detail jsonb, ts timestamptz DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS model_calls (id serial PRIMARY KEY, ts timestamptz DEFAULT now(), day date, model text, purpose text, tokens_in int, tokens_out int, latency_ms int, ok boolean, error text)`,
  `CREATE TABLE IF NOT EXISTS errors (id serial PRIMARY KEY, ts timestamptz DEFAULT now(), where_ text, message text)`,
  `CREATE TABLE IF NOT EXISTS news_items (id serial PRIMARY KEY, key text UNIQUE NOT NULL, source text, headline text, link text, published_at timestamptz, tickers text[], cik text, body text, fetched_at timestamptz DEFAULT now(), link_status text, screened text, screen_reason text)`,
  `CREATE TABLE IF NOT EXISTS candidates (id serial PRIMARY KEY, news_key text, symbol text, source text, event_type text, stage text, status text, gate text, reason text, price_at numeric, confidence numeric, judge jsonb, created_at timestamptz DEFAULT now(), day date, repriced_at timestamptz, price_later numeric, ret numeric, spy_ret numeric, outcome text, spy_at numeric)`,
  `CREATE TABLE IF NOT EXISTS trades (id serial PRIMARY KEY, news_key text, symbol text, sector text, source text, event_type text, qty int, entry_price numeric, entry_time timestamptz, entry_day date, client_order_id text UNIQUE, order_id text, status text, exit_price numeric, exit_time timestamptz, exit_reason text, exit_order_id text, pnl numeric, ret numeric, spy_ret numeric, win boolean, confidence numeric, trust_used numeric, reason text, link text, headline text, quote text, published_at timestamptz, spy_entry numeric, dry boolean DEFAULT false, sell_fail int DEFAULT 0, created_at timestamptz DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS trust_log (id serial PRIMARY KEY, ts timestamptz DEFAULT now(), trade_id int, source text, event_type text, win boolean, source_trust numeric, pair_trust numeric)`,
  `CREATE TABLE IF NOT EXISTS emails (id serial PRIMARY KEY, message_id text UNIQUE, direction text, from_addr text, subject text, received_at timestamptz DEFAULT now(), authorised boolean, verdict text, parsed jsonb, applied jsonb, replied boolean DEFAULT false)`,
  `CREATE TABLE IF NOT EXISTS reports (id serial PRIMARY KEY, day date, kind text, sent_at timestamptz DEFAULT now(), to_addr text, late boolean, subject text)`,
  `CREATE TABLE IF NOT EXISTS funnel (day date, stage text, n int DEFAULT 0, PRIMARY KEY(day, stage))`,
  `CREATE TABLE IF NOT EXISTS rejections (day date, stage text, reason text, n int DEFAULT 0, PRIMARY KEY(day, stage, reason))`,
  `CREATE TABLE IF NOT EXISTS equity_snaps (id serial PRIMARY KEY, ts timestamptz DEFAULT now(), equity numeric, cash numeric, spy numeric)`,
  `CREATE TABLE IF NOT EXISTS mail_state (key text PRIMARY KEY, value text, updated_at timestamptz DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS idx_cand_day ON candidates(day)`,
  `CREATE TABLE IF NOT EXISTS latency(id serial PRIMARY KEY, trade_id int, seconds int)`,
  `ALTER TABLE emails ADD COLUMN IF NOT EXISTS to_addr text`,
  `ALTER TABLE emails ADD COLUMN IF NOT EXISTS body text`,
  `ALTER TABLE emails ADD COLUMN IF NOT EXISTS result text`,
  `ALTER TABLE emails ADD COLUMN IF NOT EXISTS error text`,
];

export async function migrate() {
  for (const s of SCHEMA) await q(s);
}

export async function logError(where: string, e: unknown) {
  const msg = String((e as any)?.message ?? e).replace(/(key|secret|token|password)=[^&\s]+/gi, '$1=***').slice(0, 800);
  try { await q('INSERT INTO errors(where_,message) VALUES($1,$2)', [where, msg]); } catch {}
}
