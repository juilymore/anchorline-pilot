import { NextRequest } from 'next/server';
import { run } from '@/lib/tickroute';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';
export async function GET(req: NextRequest, ctx: { params: Promise<{ n: string }> }) { return run(req, `tick/${(await ctx.params).n}`); }
export const POST = GET;