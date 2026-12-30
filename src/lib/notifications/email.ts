import { Resend } from 'resend';

let resendClient: Resend | null = null;

function getResendClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  if (!resendClient) {
    resendClient = new Resend(apiKey);
  }
  return resendClient;
}

export async function sendEmailWithRetry(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
  maxAttempts?: number;
}): Promise<{ ok: boolean; id?: string; skippedReason?: string; error?: string }> {
  const client = getResendClient();
  if (!client) {
    return { ok: false, skippedReason: 'RESEND_API_KEY not configured' };
  }

  const from = process.env.EMAIL_FROM || 'Go Tracky <noreply@gotracky.local>';
  const maxAttempts = params.maxAttempts ?? 3;
  let lastError = 'Unknown email error';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const { data, error } = await client.emails.send({
        from,
        to: params.to,
        subject: params.subject,
        html: params.html,
        text: params.text,
      });

      if (!error && data?.id) {
        return { ok: true, id: data.id };
      }
      lastError = error?.message ?? 'Resend returned an error';
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Email send threw';
    }

    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, 250 * attempt));
    }
  }

  return { ok: false, error: lastError };
}
