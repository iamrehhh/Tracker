import { requireAuthenticatedContext } from '@/lib/auth/session';
import { addDaysToDateString, getPlannerDateInTimezone } from '@/lib/engine/timezone';
import {
  getDailyReviewData,
  getMissReasonAnalytics,
  getPeriodReviewData,
} from '@/lib/services/review-service';
import { ReviewsHub } from '@/features/reviews/reviews-hub';

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; tab?: string }>;
}) {
  const { userId, profile } = await requireAuthenticatedContext();
  const sp = await searchParams;
  const todayStr = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);
  const dateStr = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : todayStr;
  const initialTab =
    sp.tab === 'weekly' || sp.tab === 'monthly' || sp.tab === 'reasons' ? sp.tab : 'daily';

  const thirtyDaysAgo = addDaysToDateString(todayStr, -29);

  const [daily, weekly, monthly, reasons] = await Promise.all([
    initialTab === 'daily' ? getDailyReviewData(userId, dateStr, profile) : Promise.resolve(null),
    initialTab === 'weekly'
      ? getPeriodReviewData(userId, 'weekly', dateStr, profile)
      : Promise.resolve(null),
    initialTab === 'monthly'
      ? getPeriodReviewData(userId, 'monthly', dateStr, profile)
      : Promise.resolve(null),
    initialTab === 'reasons'
      ? getMissReasonAnalytics(userId, thirtyDaysAgo, todayStr)
      : Promise.resolve(null),
  ]);

  return (
    <ReviewsHub
      initialTab={initialTab}
      dateStr={dateStr}
      initialDaily={daily}
      initialWeekly={weekly}
      initialMonthly={monthly}
      initialReasons={reasons}
    />
  );
}
