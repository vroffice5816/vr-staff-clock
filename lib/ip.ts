import 'server-only';
import { isIP } from 'node:net';
import { headers } from 'next/headers';

/**
 * The visitor's public IP. On Vercel, x-real-ip is set by the platform and can't be
 * faked by the browser. Deploy behind a proxy that sets it the same way, or the
 * school-network check can be bypassed.
 */
export async function clientIp(): Promise<string | null> {
  if (process.env.NODE_ENV !== 'production' && process.env.DEV_CLIENT_IP) return process.env.DEV_CLIENT_IP;

  const h = await headers();
  let ip = h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
  if (!ip && process.env.NODE_ENV !== 'production') ip = '127.0.0.1';
  if (!ip) return null;
  if (ip.startsWith('::ffff:') && isIP(ip.slice(7)) === 4) ip = ip.slice(7); // IPv4 written as IPv6
  return isIP(ip) ? ip : null;
}
