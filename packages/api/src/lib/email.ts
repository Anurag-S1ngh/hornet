import { ENV } from "../config/env.server";

export type Email = {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** de-duplicates retries at the provider for 24h */
  idempotencyKey?: string;
};

export type EmailTransport = (email: Email) => Promise<void>;

const RESEND_URL = "https://api.resend.com/emails";

function resendTransport(apiKey: string, from: string): EmailTransport {
  return async (email) => {
    const response = await fetch(RESEND_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
        ...(email.idempotencyKey ? { "idempotency-key": email.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from,
        to: [email.to],
        subject: email.subject,
        text: email.text,
        html: email.html,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`Resend returned ${response.status}: ${detail.slice(0, 300)}`);
    }
  };
}

/** Development fallback: print the message so links can be followed without a provider. */
const consoleTransport: EmailTransport = async (email) => {
  console.log(`[email] to=${email.to} subject=${JSON.stringify(email.subject)}\n${email.text}`);
};

const unconfiguredTransport: EmailTransport = async (email) => {
  throw new Error(
    `Email is not configured (set RESEND_API_KEY and EMAIL_FROM); dropped "${email.subject}"`,
  );
};

function defaultTransport(): EmailTransport {
  if (ENV.RESEND_API_KEY && ENV.EMAIL_FROM) {
    return resendTransport(ENV.RESEND_API_KEY, ENV.EMAIL_FROM);
  }
  return ENV.NODE_ENV === "production" ? unconfiguredTransport : consoleTransport;
}

let transport: EmailTransport | null = null;

/** Tests swap in a recording transport; pass null to restore the default. */
export function setEmailTransport(next: EmailTransport | null) {
  transport = next;
}

export async function sendEmail(email: Email) {
  transport ??= defaultTransport();
  await transport(email);
}

/** Base URL of the web app, for links in emails. */
export function appUrl(path: string) {
  const base = (ENV.APP_URL || ENV.CORS_ORIGIN).replace(/\/$/, "");
  return `${base}${path}`;
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Minimal, client-safe layout: one paragraph block and one button link. */
export function renderEmail({
  heading,
  paragraphs,
  action,
  footer,
}: {
  heading: string;
  paragraphs: string[];
  action: { label: string; url: string };
  footer: string;
}) {
  const text = [heading, "", ...paragraphs, "", `${action.label}: ${action.url}`, "", footer].join(
    "\n",
  );
  const html = `<!doctype html>
<html><body style="margin:0;background:#f5f5f4;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1c1917">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:8px;padding:32px">
<tr><td>
<p style="margin:0 0 24px;font-weight:600;font-size:16px">Hornet</p>
<h1 style="margin:0 0 16px;font-size:20px">${escapeHtml(heading)}</h1>
${paragraphs.map((p) => `<p style="margin:0 0 16px;font-size:14px;line-height:22px">${escapeHtml(p)}</p>`).join("\n")}
<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="display:inline-block;background:#e07b4c;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 20px;border-radius:6px">${escapeHtml(action.label)}</a></p>
<p style="margin:0;font-size:12px;line-height:18px;color:#78716c">${escapeHtml(footer)}</p>
<p style="margin:16px 0 0;font-size:12px;line-height:18px;color:#78716c;word-break:break-all">${escapeHtml(action.url)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { text, html };
}
