import { requireAuthenticatedContext } from '@/lib/auth/session';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { getYearEndReportData } from '@/lib/services/year-end-service';
import { YearEndWorkspace } from '@/features/reviews/year-end-workspace';

export default async function YearEndReportPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const { userId, profile } = await requireAuthenticatedContext();
  const sp = await searchParams;
  const todayStr = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);
  const currentYear = Number(todayStr.slice(0, 4));
  const requestedYear = Number(sp.year ?? currentYear);
  const year =
    Number.isInteger(requestedYear) && requestedYear >= 2020 && requestedYear <= 2100
      ? requestedYear
      : currentYear;

  const report = await getYearEndReportData(userId, year, profile);
  return <YearEndWorkspace initialReport={report} currentYear={currentYear} />;
}
