import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { env } from '@/lib/env';
import { q } from '@/lib/db';
export const dynamic = 'force-dynamic';
export async function POST(req: NextRequest) {
  const f = await req.formData(); const code = String(f.get('code') ?? ''); const email = String(f.get('email') ?? '').trim();
  const admin = env().adminCode; const a = Buffer.from(code), b = Buffer.from(admin);
  const back = (k: string, v: string) => NextResponse.redirect(new URL(`/settings?${k}=${encodeURIComponent(v)}`, req.url), 303);
  if (!admin || a.length !== b.length || !timingSafeEqual(a, b)) return back('err', 'wrong admin code');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return back('err', 'not a valid email address');
  if (email) await q(`INSERT INTO settings(key,value) VALUES('report_to',$1) ON CONFLICT (key) DO UPDATE SET value=$1, updated_at=now()`, [JSON.stringify(email)]);
  else await q(`DELETE FROM settings WHERE key='report_to'`);
  return back('done', '1');
}