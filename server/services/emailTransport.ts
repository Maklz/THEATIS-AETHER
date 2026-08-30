import nodemailer from 'nodemailer';
import { SMTP_USER, SMTP_PASS, SMTP_HOST, SMTP_PORT } from '../config';

/**
 * Mail transport with an HTTP fallback.
 *
 * Outbound ports 25/465/587 are blocked on this network — verified by the fact that
 * even github.com:587 times out rather than refusing, while :22 and :443 connect.
 * Most VPN providers block SMTP on their exit nodes to stop spam, so switching VPNs
 * generally does not help. Sending over an HTTPS API on :443 does.
 *
 * Set EMAIL_HTTP_PROVIDER + EMAIL_API_KEY to use the HTTP path; otherwise SMTP is used
 * exactly as before, so nothing changes for deployments that can reach a mail server.
 */

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
};

const PROVIDER = (process.env.EMAIL_HTTP_PROVIDER || '').toLowerCase().trim();
const API_KEY = process.env.EMAIL_API_KEY || '';
const FROM = process.env.EMAIL_FROM || SMTP_USER || '';

export function transportMode(): 'http' | 'smtp' | 'none' {
  if (PROVIDER && API_KEY) return 'http';
  if (SMTP_USER && SMTP_PASS) return 'smtp';
  return 'none';
}

export function transportDescription(): string {
  const mode = transportMode();
  if (mode === 'http') return `HTTP API (${PROVIDER}) от ${FROM}`;
  if (mode === 'smtp') return `SMTP ${SMTP_HOST}:${SMTP_PORT} от ${SMTP_USER}`;
  return 'не настроен';
}

let smtpTransport: nodemailer.Transporter | null = null;
if (SMTP_USER && SMTP_PASS) {
  smtpTransport = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    requireTLS: SMTP_PORT !== 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    tls: { servername: SMTP_HOST, rejectUnauthorized: true },
  });
}

const fromAddress = () => (FROM.includes('<') ? FROM : `"Aether Flow" <${FROM}>`);

// For SMTP, the envelope sender MUST be the authenticated account (Yandex rejects
// any other domain, e.g. a Resend test address), so we force it to SMTP_USER.
const smtpFrom = () => `"Aether Flow" <${SMTP_USER}>`;

async function sendViaHttp(msg: MailMessage): Promise<void> {
  const listUnsub = msg.headers?.['List-Unsubscribe'];

  if (PROVIDER === 'resend') {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: fromAddress(), to: [msg.to], subject: msg.subject,
        text: msg.text, html: msg.html,
        headers: msg.headers,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return;
  }

  if (PROVIDER === 'sendgrid') {
    const r = await fetch('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: msg.to }] }],
        from: { email: FROM.replace(/.*<|>.*/g, '') || FROM, name: 'Aether Flow' },
        subject: msg.subject,
        content: [
          { type: 'text/plain', value: msg.text },
          { type: 'text/html', value: msg.html },
        ],
        ...(listUnsub ? { headers: { 'List-Unsubscribe': listUnsub } } : {}),
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error(`SendGrid ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return;
  }

  if (PROVIDER === 'brevo') {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: { email: FROM.replace(/.*<|>.*/g, '') || FROM, name: 'Aether Flow' },
        to: [{ email: msg.to }],
        subject: msg.subject,
        textContent: msg.text,
        htmlContent: msg.html,
        ...(msg.headers ? { headers: msg.headers } : {}),
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error(`Brevo ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return;
  }

  throw new Error(`Неизвестный EMAIL_HTTP_PROVIDER="${PROVIDER}" (ожидается resend | sendgrid | brevo)`);
}

export async function sendMail(msg: MailMessage): Promise<void> {
  const mode = transportMode();
  if (mode === 'http') {
    try {
      return await sendViaHttp(msg);
    } catch (httpErr) {
      // Fall back to SMTP when it is also configured. This matters because some
      // HTTP providers (e.g. Resend on a free/test key) only allow mailing the
      // account owner's own verified address — real recipients then need SMTP.
      if (smtpTransport) {
        console.warn('[Mail] HTTP transport failed, falling back to SMTP:', (httpErr as Error).message);
        await smtpTransport.sendMail({
          from: smtpFrom(),
          to: msg.to,
          subject: msg.subject,
          text: msg.text,
          html: msg.html,
          headers: msg.headers,
        });
        return;
      }
      throw httpErr;
    }
  }
  if (mode === 'smtp') {
    await smtpTransport!.sendMail({
      from: smtpFrom(),
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
      headers: msg.headers,
    });
    return;
  }
  throw new Error('Транспорт почты не настроен');
}
