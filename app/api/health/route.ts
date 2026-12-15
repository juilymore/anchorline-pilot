import { NextResponse } from 'next/server';
import { PROFILE } from '@/lib/env';
export const dynamic = 'force-dynamic';
// Public and secret-free: lets anyone check which commit is deployed and which profile it runs as.
export async function GET() {
  return NextResponse.json({ ok: true, commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null, branch: process.env.VERCEL_GIT_COMMIT_REF ?? null, deployment: process.env.VERCEL_ENV ?? null, profile: PROFILE, time: new Date().toISOString() });
}
