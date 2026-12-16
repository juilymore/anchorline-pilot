import { BUILT_BY, BUILT_BY_LINE } from '@/lib/identity';
import type { Metadata, Viewport } from 'next';
export const metadata: Metadata = { title: `Anchorline Pilot by ${BUILT_BY}`, description: `A $100,000 Alpaca paper account trading US stock news, 14-18 December 2026. ${BUILT_BY_LINE} Not investment advice.` };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };
export default function Root({ children }: { children: React.ReactNode }) { return (<html lang="en"><body>{children}</body></html>); }