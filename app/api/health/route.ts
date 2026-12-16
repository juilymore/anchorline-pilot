import { NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';
// Public and secret-free: lets anyone check which commit is deployed.
export async function GET() {
  return NextResponse.json({ ok: true, commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null, branch: process.env.VERCEL_GIT_COMMIT_REF ?? null, deployment: process.env.VERCEL_ENV ?? null, time: new Date().toISOString() });
}
