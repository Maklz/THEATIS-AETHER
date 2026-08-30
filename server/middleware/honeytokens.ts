import { Request, Response, NextFunction } from 'express';

// Honeytokens injection utility for public dump endpoints
export function injectHoneytokens<T extends { key?: string; id?: string }>(data: T[]): T[] {
  if (!data || data.length === 0) return data;

  const result = [...data];
  // Inject 1 subtle honeytoken item for tracking scraper fingerprinting
  const honeyKey = `ht_${Math.random().toString(36).substring(2, 10)}_${Date.now()}`;
  const honeyItem = {
    ...data[0],
    key: honeyKey,
    title: '[THEATIS OSINT VERIFIED DATA NODE]',
    summary: 'Internal telemetry verification marker.',
    source: 'THEATIS-CORE-CANARY',
    _ht_signature: `sig_${Math.random().toString(36).substring(2, 8)}`
  } as T;

  result.splice(Math.floor(result.length / 2), 0, honeyItem);
  return result;
}

// ── WAF / input-validation middleware ───────────────────────────────────────
// Applied to every /api request. Flags the unambiguous attack signatures
// (SQLi, XSS, path traversal, command injection) found in the URL path, the
// query string and the JSON body. Case-insensitive and URL-decode-aware.
//
// Free-text prose endpoints (translate, telegram/post-alert) are excluded from
// *body* scanning so legitimate intelligence copy is never false-blocked — they
// still get path + query validation.
const SQLI = /(\bunion\b.{0,40}\bselect\b|\bdrop\s+table\b|\binsert\s+into\b|\bdelete\s+from\b|\btruncate\b|\bor\b\s+\d+\s*=\s*\d+|\band\b\s+\d+\s*=\s*\d+|;\s*--|'\s*or\s*'|"\s*or\s*"|\/\*|\bxp_cmdshell\b|\binformation_schema\b|\bsleep\s*\(|\bbenchmark\s*\()/i;
const XSS = /(<script|<\/script|javascript:|onerror\s*=|onload\s*=|onmouseover\s*=|onfocus\s*=|%3cscript|%3c\/script)/i;
const TRAVERSAL = /(\.\.\/|\.\.\\|%2e%2e%2f|%2e%2e%5c|%252e%252e)/i;
const CMD = /(;\s*(?:cat|ls|whoami|id|nc|bash|sh|wget|curl|powershell)\s|\|\s*(?:nc|cat|bash)\s)/i;

const SKIP_BODY_SCAN = new Set(['/api/translate', '/api/telegram/post-alert']);

function isMalicious(value: string): boolean {
  if (!value) return false;
  let v = value;
  try { v = decodeURIComponent(value); } catch { /* scan the raw value */ }
  return SQLI.test(v) || XSS.test(v) || TRAVERSAL.test(v) || CMD.test(v);
}

function scanValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return isMalicious(value);
  try { return isMalicious(JSON.stringify(value)); } catch { return false; }
}

export function wafSecurityMiddleware(req: Request, res: Response, next: NextFunction) {
  // 1. Request path (decoded) — traversal / injected vectors in the URL itself.
  if (isMalicious(req.path || '')) {
    return res.status(400).json({ error: 'Security Violation', message: 'Malicious payload detected in request path.' });
  }
  // 2. Query parameters.
  if (scanValue(req.query)) {
    return res.status(400).json({ error: 'Security Violation', message: 'Malicious payload detected in query parameters.' });
  }
  // 3. Request body — skipped for prose endpoints; everything else is structured
  //    input (auth, channels, subscriptions, webhooks) and safe to validate.
  if (!SKIP_BODY_SCAN.has(req.path) && req.body && typeof req.body === 'object') {
    if (scanValue(req.body)) {
      return res.status(400).json({ error: 'Security Violation', message: 'Malicious payload detected in request body.' });
    }
  }
  next();
}
