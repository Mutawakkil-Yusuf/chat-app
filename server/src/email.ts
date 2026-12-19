// Magic-link email for 2gist, sent through Brevo.
// The Better Auth magicLink plugin calls sendMagicLinkEmail from its
// sendMagicLink callback. Brevo needs a verified sender: until a 2gist
// domain is bought and verified, BREVO_SENDER_EMAIL should be the verified
// account email. After domain verification, switch it to a 2gist address.

export interface MagicLinkEmailEnv {
  BREVO_API_KEY?: string;
  BREVO_SENDER_EMAIL?: string;
  BREVO_SENDER_NAME?: string;
}

export interface MagicLinkEmailInput {
  to: string;
  url: string;
  expiresInMinutes?: number;
}

export interface BuiltMagicLinkEmail {
  subject: string;
  text: string;
  html: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildMagicLinkEmail(input: MagicLinkEmailInput): BuiltMagicLinkEmail {
  const minutes = input.expiresInMinutes ?? 15;
  const url = escapeHtml(input.url);

  const subject = "Your 2gist sign-in link";
  const text = [
    "Come gist.",
    "",
    `Tap the link below to sign in to 2gist. It works once and expires in ${minutes} minutes.`,
    "",
    input.url,
    "",
    "If you did not ask for this link, ignore this email. Nothing changes on your account.",
    "",
    "2gist. Your people. Your gist.",
  ].join("\n");

  const html = [
    "<!doctype html>",
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    "<title>Your 2gist sign-in link</title></head>",
    '<body style="margin:0;padding:0;background:#E2F5E7;">',
    `<div style="display:none;max-height:0;overflow:hidden;">Your sign-in link for 2gist. It works once and expires in ${minutes} minutes.</div>`,
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#E2F5E7;padding:36px 16px;">',
    "<tr><td align=\"center\">",
    '<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:560px;max-width:100%;background:#FFFFFF;border:2px solid #0A1F12;border-radius:18px;box-shadow:6px 6px 0 #0A1F12;">',
    '<tr><td style="padding:34px 36px 30px;font-family:Arial,Helvetica,sans-serif;color:#0A1F12;">',
    // Brand row
    '<table role="presentation" cellpadding="0" cellspacing="0"><tr>',
    '<td style="background:#07975A;border:2px solid #0A1F12;border-radius:12px;width:44px;height:44px;text-align:center;vertical-align:middle;color:#FFFFFF;font-size:24px;font-weight:900;">2</td>',
    '<td style="padding-left:12px;font-size:24px;font-weight:900;letter-spacing:-0.02em;color:#0A1F12;"><span style="color:#06784A;">2</span>gist</td>',
    "</tr></table>",
    // Headline
    '<h1 style="margin:26px 0 0;font-size:42px;line-height:1.05;font-weight:900;letter-spacing:-0.02em;">Come <span style="background:#FFB300;border:2px solid #0A1F12;border-radius:10px;padding:0 10px;">gist.</span></h1>',
    '<p style="margin:14px 0 0;font-size:19px;font-weight:800;">Your people. Your gist.</p>',
    // Body
    `<p style="margin:20px 0 0;font-size:16px;line-height:1.55;color:#2E4A3A;">Tap the button to sign in to 2gist. The link works once and expires in ${minutes} minutes.</p>`,
    // Button
    '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 0;"><tr>',
    `<td style="background:#07975A;border:2px solid #0A1F12;border-radius:999px;box-shadow:3px 3px 0 #0A1F12;"><a href="${url}" target="_blank" style="display:inline-block;padding:14px 30px;color:#FFFFFF;font-size:16px;font-weight:800;text-decoration:none;">Sign in to 2gist</a></td>`,
    "</tr></table>",
    // Fallback link
    `<p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#57705F;">Button not working? Copy this link into your browser:</p>`,
    `<p style="margin:6px 0 0;font-size:13px;line-height:1.5;word-break:break-all;"><a href="${url}" style="color:#06784A;font-family:Courier,monospace;">${url}</a></p>`,
    // Footer
    '<p style="margin:28px 0 0;padding-top:18px;border-top:2px solid #0A1F12;font-size:13px;line-height:1.5;color:#57705F;">If you did not ask for this link, ignore this email. Nothing changes on your account.</p>',
    "</td></tr></table>",
    "</td></tr></table>",
    "</body></html>",
  ].join("\n");

  return { subject, text, html };
}

export async function sendMagicLinkEmail(
  env: MagicLinkEmailEnv,
  input: MagicLinkEmailInput,
): Promise<{ messageId: string | null }> {
  if (!env.BREVO_API_KEY) {
    throw new Error("BREVO_API_KEY is not configured");
  }
  if (!env.BREVO_SENDER_EMAIL) {
    throw new Error("BREVO_SENDER_EMAIL is not configured");
  }

  const email = buildMagicLinkEmail(input);
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "api-key": env.BREVO_API_KEY,
    },
    body: JSON.stringify({
      sender: {
        name: env.BREVO_SENDER_NAME ?? "2gist",
        email: env.BREVO_SENDER_EMAIL,
      },
      to: [{ email: input.to }],
      subject: email.subject,
      htmlContent: email.html,
      textContent: email.text,
      tags: ["magic-link"],
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Brevo send failed (${response.status}): ${detail.slice(0, 300)}`);
  }

  const parsed = (await response.json().catch(() => null)) as { messageId?: string } | null;
  return { messageId: parsed?.messageId ?? null };
}
