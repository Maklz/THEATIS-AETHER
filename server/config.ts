import 'dotenv/config';
import dns from 'dns';
import crypto from 'crypto';
import { HttpsProxyAgent } from 'https-proxy-agent';

dns.setDefaultResultOrder('ipv4first');

// Never ship a known default secret. When the env var is absent we generate an
// ephemeral random value per process start (so tokens/admin links still work in
// dev) and warn loudly — production deployments MUST set the real secret.
function ephemeralSecret(label: string): string {
  if (process.env.NODE_ENV === 'production') {
    console.error(`[config] FATAL: ${label} env not set in production. Aborting.`);
    process.exit(1);
  }
  console.warn(`[config] ${label} env not set — generated an ephemeral random secret for this process. Set it in production!`);
  return crypto.randomBytes(32).toString('hex');
}

const configuredPort = Number.parseInt(process.env.PORT || '3006', 10);
if (!Number.isInteger(configuredPort) || configuredPort < 1 || configuredPort > 65535) {
  throw new Error(`Invalid PORT value: ${process.env.PORT}`);
}
export const PORT = configuredPort;
export const WG_INTERFACE = process.env.WG_INTERFACE || 'wg0';
export const ADMIN_SECRET = process.env.ADMIN_SECRET || ephemeralSecret('ADMIN_SECRET');
export const JWT_SECRET = process.env.JWT_SECRET || ephemeralSecret('JWT_SECRET');
// Comma-separated list of admin emails that receive isAdmin:true in their JWT.
export const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '')
  .split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
export const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || '*';
// Absolute origin used to build links inside outgoing email (unsubscribe, "open in platform").
// Must be a real reachable URL in production — relative links do not work in mail clients.
export const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\\/+$/, '');
