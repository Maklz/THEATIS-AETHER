import * as crypto from 'crypto';

const JWT_SECRET = process.env.JWT_SECRET || 'aether-flow-dev-secret-CHANGE-IN-PRODUCTION';
const JWT_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

export interface JwtPayload {
  email: string;
  isAdmin: boolean;
  iat: number;
  exp: number;
}

function b64url(buf: Buffer): string {
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function b64urlDecode(str: string): string {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  return Buffer.from(str, 'base64').toString('utf8');
}

/**
 * Unsubscribe tokens are deliberately NOT JWTs: they must keep working forever.
 * An expired unsubscribe link is worse than no link — the recipient reports spam instead.
 */
export function signUnsubToken(email: string): string {
  const e = b64url(Buffer.from(email.toLowerCase().trim()));
  const sig = b64url(crypto.createHmac('sha256', JWT_SECRET).update(`unsub.${e}`).digest()).slice(0, 32);
  return `${e}.${sig}`;
}

export function verifyUnsubToken(token: string): string | null {
  try {
    const [e, sig] = String(token).split('.');
    if (!e || !sig) return null;
    const expected = b64url(crypto.createHmac('sha256', JWT_SECRET).update(`unsub.${e}`).digest()).slice(0, 32);
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return b64urlDecode(e);
  } catch {
    return null;
  }
}

export function signJwt(payload: Omit<JwtPayload, 'iat' | 'exp'>): string {
  const header = b64url(Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const now = Math.floor(Date.now() / 1000);
  const body = b64url(Buffer.from(JSON.stringify({ ...payload, iat: now, exp: now + JWT_TTL_SECONDS })));
  const sig = b64url(crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}

export function verifyJwt(token: string): JwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = b64url(crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest());
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const payload = JSON.parse(b64urlDecode(body)) as JwtPayload;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

/**
 * Email verification tokens. Like the unsubscribe tokens they are HMAC-signed
 * (not JWTs) so a verification link keeps working without an expiry window and
 * cannot be forged for an address the holder does not control.
 */
export function signEmailToken(email: string): string {
  const e = b64url(Buffer.from(email.toLowerCase().trim()));
  const sig = b64url(crypto.createHmac('sha256', JWT_SECRET).update(`emailverify.${e}`).digest()).slice(0, 32);
  return `${e}.${sig}`;
}

export function verifyEmailToken(token: string): string | null {
  try {
    const [e, sig] = String(token).split('.');
    if (!e || !sig) return null;
    const expected = b64url(crypto.createHmac('sha256', JWT_SECRET).update(`emailverify.${e}`).digest()).slice(0, 32);
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    return b64urlDecode(e);
  } catch {
    return null;
  }
}

export function requireAuth(req: any, res: any, next: any): void {
  const auth: string | undefined = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Требуется авторизация' });
    return;
  }
  const payload = verifyJwt(auth.slice(7));
  if (!payload) {
    res.status(401).json({ error: 'Токен недействителен или истёк' });
    return;
  }
  req.user = payload;
  next();
}

export function requireAdmin(req: any, res: any, next: any): void {
  requireAuth(req, res, () => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: 'Доступ запрещён' });
      return;
    }
    next();
  });
}
