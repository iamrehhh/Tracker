import { and, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { endOfMonth, format } from 'date-fns';
import { TZDate } from '@date-fns/tz';
import { getDb, schema } from '@/lib/db';
import { getNextRecurrenceDate } from '@/lib/engine/recurrence';
import {
  addDaysToDateString,
  getPlannerDateInTimezone,
  getZonedInstantUtc,
  isDayLocked,
} from '@/lib/engine/timezone';
import { sendEmailWithRetry } from '@/lib/notifications/email';
import { sendWebPushToUser } from '@/lib/notifications/push';
import { getDailyReviewData, getPeriodReviewData } from '@/lib/services/review-service';

export interface CronRunSummary {
  runKey: string;
  remindersDispatched: number;
  eodSummariesDispatched: number;
  tasksAutoMarkedMissed: number;
}

export async function runScheduledDispatch(now = new Date()): Promise<CronRunSummary> {
  const db = getDb();
  // 15-minute bucket key for observability
  const bucketMs = Math.floor(now.getTime() / (15 * 60_000)) * (15 * 60_000);
  const runKey = `dispatch:${new Date(bucketMs).toISOString()}`;

  await db
    .insert(schema.cronJobRuns)
    .values({
      jobName: 'dispatch',
      runKey,
      status: 'running',
      startedAt: now,
    })
    .onConflictDoNothing();

  let remindersDispatched = 0;
  let eodSummariesDispatched = 0;
  let tasksAutoMarkedMissed = 0;

  // 1. Due Reminders (atomic claim so concurrent invocations cannot double-send)
  const dueReminders = await db
    .select()
    .from(schema.reminders)
    .where(
      and(
        inArray(schema.reminders.status, ['pending', 'snoozed']),
        lte(schema.reminders.remindAt, now),
      ),
    )
    .limit(100);

  if (dueReminders.length > 0) {
    const userIds = Array.from(new Set(dueReminders.map((r) => r.userId)));
    const usersList = await db
      .select()
      .from(schema.users)
      .where(inArray(schema.users.id, userIds));
    const userMap = new Map(usersList.map((u) => [u.id, u]));

    for (const r of dueReminders) {
      const idempotencyKey = `${r.id}:${r.remindAt.toISOString()}`;
      const claimed = await db
        .update(schema.reminders)
        .set({
          status: 'sent',
          sentAt: now,
          idempotencyKey,
        })
        .where(
          and(
            eq(schema.reminders.id, r.id),
            inArray(schema.reminders.status, ['pending', 'snoozed']),
          ),
        )
        .returning();

      if (claimed.length === 0) continue; // Already claimed by another worker

      const user = userMap.get(r.userId);
      if (!user) continue;

      await db.insert(schema.notifications).values({
        userId: user.id,
        title: 'Reminder',
        body: r.title,
        type: 'reminder',
        actionUrl: r.linkedTaskId ? '/today' : '/calendar',
      });

      if ((r.channel === 'push' || r.channel === 'both') && user.settings.pushReminders) {
        await sendWebPushToUser(user.id, {
          title: 'Go Tracky Reminder',
          body: r.title,
          actionUrl: r.linkedTaskId ? '/today' : '/calendar',
          reminderId: r.id,
        });
      }

      if ((r.channel === 'email' || r.channel === 'both') && user.settings.emailReminders) {
        await sendEmailWithRetry({
          to: user.email,
          subject: `Go Tracky Reminder: ${r.title}`,
          text: `Reminder: ${r.title}`,
          html: `<p><strong>Reminder:</strong> ${r.title}</p><p><a href="${process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'}/today">Open Go Tracky</a></p>`,
        });
      }

      // Schedule next occurrence if recurring
      if (r.recurrenceRule) {
        const zoned = new TZDate(r.remindAt, user.timezone);
        const currentDate = format(zoned, 'yyyy-MM-dd');
        const currentTime = format(zoned, 'HH:mm');
        const nextDate = getNextRecurrenceDate(r.recurrenceRule, currentDate, currentDate);
        if (nextDate) {
          const nextRemindAt = getZonedInstantUtc(nextDate, currentTime, user.timezone);
          await db
            .insert(schema.reminders)
            .values({
              userId: user.id,
              title: r.title,
              remindAt: nextRemindAt,
              recurrenceRule: r.recurrenceRule,
              channel: r.channel,
              linkedTaskId: r.linkedTaskId,
              status: 'pending',
              idempotencyKey: `next:${r.id}:${nextRemindAt.toISOString()}`,
            })
            .onConflictDoNothing();
        }
      }

      remindersDispatched += 1;
    }
  }

  // 2. Per-user EOD Summaries & Auto-Mark Missed after Grace Period
  const allUsers = await db.select().from(schema.users);

  for (const user of allUsers) {
    const zonedNow = new TZDate(now, user.timezone);
    const localHHmm = format(zonedNow, 'HH:mm');
    const todayStr = getPlannerDateInTimezone(now, user.timezone, user.dayStartsAt);

    // 2a. EOD Summary Dispatch (idempotent per user + date)
    if (localHHmm >= user.eodSummaryTime) {
      const review = await getDailyReviewData(user.id, todayStr, user);
      const [reviewRow] = await db
        .select()
        .from(schema.reviews)
        .where(
          and(
            eq(schema.reviews.userId, user.id),
            eq(schema.reviews.type, 'daily'),
            eq(schema.reviews.periodStart, todayStr),
          ),
        )
        .limit(1);

      if (reviewRow && !reviewRow.deliveredChannels.includes('eod_dispatched')) {
        const updatedChannels = [...reviewRow.deliveredChannels, 'eod_dispatched'];
        const claimedReview = await db
          .update(schema.reviews)
          .set({ deliveredChannels: updatedChannels })
          .where(
            and(
              eq(schema.reviews.id, reviewRow.id),
              sql`NOT ('eod_dispatched' = ANY(${schema.reviews.deliveredChannels}))`,
            ),
          )
          .returning();

        if (claimedReview.length > 0) {
          const summaryBody = `${review.stats.doneCount} done, ${review.stats.partialCount} partial, ${review.stats.pendingCount} pending (${review.stats.completionPercent}%).`;

          await db.insert(schema.notifications).values({
            userId: user.id,
            title: `End-of-Day Summary (${todayStr})`,
            body: summaryBody,
            type: 'eod_summary',
            actionUrl: `/reviews?date=${todayStr}`,
          });

          if (user.settings.eodPushSummary) {
            await sendWebPushToUser(user.id, {
              title: `End-of-Day Summary (${todayStr})`,
              body: summaryBody,
              actionUrl: `/reviews?date=${todayStr}`,
            });
          }

          if (user.settings.eodEmailSummary) {
            await sendEmailWithRetry({
              to: user.email,
              subject: `Go Tracky End-of-Day Summary — ${todayStr}`,
              text: `${summaryBody} Review & choose rollover tasks in Go Tracky.`,
              html: `<p><strong>End-of-Day Summary (${todayStr})</strong></p><p>${summaryBody}</p><p><a href="${process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'}/reviews?date=${todayStr}">Review & Rollover Tasks</a></p>`,
            });
          }

          eodSummariesDispatched += 1;
        }
      }

      // 2a-ii. Sunday evening Weekly Review (idempotent)
      if (zonedNow.getDay() === 0) {
        const weeklyData = await getPeriodReviewData(user.id, 'weekly', todayStr, user);
        const [weeklyRow] = await db
          .select()
          .from(schema.reviews)
          .where(
            and(
              eq(schema.reviews.userId, user.id),
              eq(schema.reviews.type, 'weekly'),
              eq(schema.reviews.periodStart, weeklyData.periodStart),
            ),
          )
          .limit(1);

        if (weeklyRow && !weeklyRow.deliveredChannels.includes('weekly_dispatched')) {
          const claimedWeekly = await db
            .update(schema.reviews)
            .set({ deliveredChannels: [...weeklyRow.deliveredChannels, 'weekly_dispatched'] })
            .where(
              and(
                eq(schema.reviews.id, weeklyRow.id),
                sql`NOT ('weekly_dispatched' = ANY(${schema.reviews.deliveredChannels}))`,
              ),
            )
            .returning();

          if (claimedWeekly.length > 0) {
            await db.insert(schema.notifications).values({
              userId: user.id,
              title: `Weekly Review Ready (${weeklyData.periodStart})`,
              body: `Completion: ${weeklyData.stats.completionPercent}% across ${weeklyData.stats.totalTasks} tasks.`,
              type: 'weekly_review',
              actionUrl: `/reviews?tab=weekly&date=${todayStr}`,
            });
          }
        }
      }

      // 2a-iii. Last day of month Monthly Review (idempotent)
      const monthEndStr = format(endOfMonth(zonedNow), 'yyyy-MM-dd');
      if (todayStr === monthEndStr) {
        const monthlyData = await getPeriodReviewData(user.id, 'monthly', todayStr, user);
        const [monthlyRow] = await db
          .select()
          .from(schema.reviews)
          .where(
            and(
              eq(schema.reviews.userId, user.id),
              eq(schema.reviews.type, 'monthly'),
              eq(schema.reviews.periodStart, monthlyData.periodStart),
            ),
          )
          .limit(1);

        if (monthlyRow && !monthlyRow.deliveredChannels.includes('monthly_dispatched')) {
          const claimedMonthly = await db
            .update(schema.reviews)
            .set({ deliveredChannels: [...monthlyRow.deliveredChannels, 'monthly_dispatched'] })
            .where(
              and(
                eq(schema.reviews.id, monthlyRow.id),
                sql`NOT ('monthly_dispatched' = ANY(${schema.reviews.deliveredChannels}))`,
              ),
            )
            .returning();

          if (claimedMonthly.length > 0) {
            await db.insert(schema.notifications).values({
              userId: user.id,
              title: `Monthly Review Ready (${monthlyData.periodStart.slice(0, 7)})`,
              body: `Completion: ${monthlyData.stats.completionPercent}% across ${monthlyData.stats.totalTasks} tasks.`,
              type: 'monthly_review',
              actionUrl: `/reviews?tab=monthly&date=${todayStr}`,
            });
          }
        }
      }
    }

    // 2b. Auto-mark pending tasks as Missed & lock after grace period
    const windowStart = addDaysToDateString(todayStr, -14);
    const yesterday = addDaysToDateString(todayStr, -1);

    const pastTasks = await db
      .select()
      .from(schema.tasks)
      .where(
        and(
          eq(schema.tasks.userId, user.id),
          eq(schema.tasks.archived, false),
          isNull(schema.tasks.recurrenceRule),
          gte(schema.tasks.scheduledDate, windowStart),
          lte(schema.tasks.scheduledDate, yesterday),
        ),
      );

    if (pastTasks.length > 0) {
      const lockedPastTasks = pastTasks.filter((t) =>
        isDayLocked(t.scheduledDate, now, user.timezone, user.gracePeriodHours, user.dayStartsAt),
      );

      if (lockedPastTasks.length > 0) {
        const taskIds = lockedPastTasks.map((t) => t.id);
        const existingLogs = await db
          .select()
          .from(schema.taskLogs)
          .where(
            and(
              eq(schema.taskLogs.userId, user.id),
              inArray(schema.taskLogs.taskId, taskIds),
            ),
          );

        const logByKey = new Map(existingLogs.map((l) => [`${l.taskId}:${l.date}`, l]));

        for (const t of lockedPastTasks) {
          const existing = logByKey.get(`${t.id}:${t.scheduledDate}`);
          if (!existing) {
            await db
              .insert(schema.taskLogs)
              .values({
                taskId: t.id,
                userId: user.id,
                date: t.scheduledDate,
                status: 'missed',
                completionPercent: 0,
                locked: true,
                lockedAt: now,
              })
              .onConflictDoNothing();
            tasksAutoMarkedMissed += 1;
          } else if (existing.status === 'pending') {
            await db
              .update(schema.taskLogs)
              .set({ status: 'missed', locked: true, lockedAt: now })
              .where(eq(schema.taskLogs.id, existing.id));
            tasksAutoMarkedMissed += 1;
          } else if (!existing.locked) {
            await db
              .update(schema.taskLogs)
              .set({ locked: true, lockedAt: now })
              .where(eq(schema.taskLogs.id, existing.id));
          }
        }
      }
    }
  }

  await db
    .update(schema.cronJobRuns)
    .set({
      status: 'completed',
      finishedAt: new Date(),
      summary: { remindersDispatched, eodSummariesDispatched, tasksAutoMarkedMissed },
    })
    .where(eq(schema.cronJobRuns.runKey, runKey));

  return {
    runKey,
    remindersDispatched,
    eodSummariesDispatched,
    tasksAutoMarkedMissed,
  };
}
