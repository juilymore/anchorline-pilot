import { NextRequest } from 'next/server';
import { run } from '@/lib/tickroute';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';
export async function GET(req: NextRequest) { return run(req, 'backup'); }
export const POST = GET;