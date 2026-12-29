import { desc, eq } from 'drizzle-orm';
import { requireAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { listGoalsWithProgress } from '@/lib/services/goal-service';
import { InboxWorkspace } from '@/features/inbox/inbox-workspace';

export default async function InboxPage() {
  const { userId, profile } = await requireAuthenticatedContext();
  const db = getDb();
  const todayDate = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);

  const [items, activeGoals] = await Promise.all([
    db
      .select()
      .from(schema.inboxItems)
      .where(eq(schema.inboxItems.userId, userId))
      .orderBy(desc(schema.inboxItems.createdAt)),
    listGoalsWithProgress(userId, profile, { status: 'active' }),
  ]);

  return (
    <InboxWorkspace
      initialItems={items}
      activeGoals={activeGoals}
      todayDate={todayDate}
    />
  );
}
