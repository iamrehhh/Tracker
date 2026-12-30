import { sendNotification, setVapidDetails } from 'web-push';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';

let vapidConfigured = false;

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:noreply@gotracky.app';

  if (!publicKey || !privateKey) {
    return false;
  }

  setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
  return true;
}

export interface PushPayload {
  title: string;
  body: string;
  actionUrl?: string;
  reminderId?: string;
}

export async function sendWebPushToUser(
  userId: string,
  payload: PushPayload,
): Promise<{ sent: number; failed: number; skippedReason?: string }> {
  if (!ensureVapidConfigured()) {
    return { sent: 0, failed: 0, skippedReason: 'VAPID keys not configured' };
  }

  const db = getDb();
  const subs = await db
    .select()
    .from(schema.pushSubscriptions)
    .where(eq(schema.pushSubscriptions.userId, userId));

  if (subs.length === 0) {
    return { sent: 0, failed: 0, skippedReason: 'No push subscriptions for user' };
  }

  let sent = 0;
  let failed = 0;

  for (const sub of subs) {
    try {
      await sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        JSON.stringify(payload),
      );
      sent += 1;
    } catch (err: unknown) {
      const statusCode =
        typeof err === 'object' && err !== null && 'statusCode' in err
          ? Number((err as { statusCode: number }).statusCode)
          : 0;
      if (statusCode === 404 || statusCode === 410) {
        await db
          .delete(schema.pushSubscriptions)
          .where(eq(schema.pushSubscriptions.id, sub.id));
      }
      failed += 1;
    }
  }

  return { sent, failed };
}
