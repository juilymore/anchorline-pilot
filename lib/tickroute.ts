import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { env } from '@/lib/env';
import { migrate } from '@/lib/db';
import { realDeps } from '@/lib/deps';
import { tick } from '@/lib/tick';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';
let migrated = false;

export function authorised(req: NextRequest): boolean {
  const secret = env().cronSecret; if (!secret) return false;
  const h = req.headers.get('authorization') ?? ''; const x = req.headers.get('x-cron-secret') ?? '';
  const given = h.startsWith('Bearer ') ? h.slice(7) : x;
  const a = Buffer.from(given), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function run(req: NextRequest, label: string) {
  if (!authorised(req)) return NextResponse.json({ error: 'unauthorised' }, { status: 401 });
  try { if (!migrated) { await migrate(); migrated = true; } } catch { /* database down: tick will run sells only */ }
  return NextResponse.json(await tick(realDeps(), label));
}