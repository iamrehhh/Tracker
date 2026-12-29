import { endOfMonth, endOfWeek, format, parseISO, startOfMonth, startOfWeek } from 'date-fns';
import { requireAuthenticatedContext } from '@/lib/auth/session';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { getCalendarRangeData } from '@/lib/services/calendar-service';
import { listGoalsWithProgress } from '@/lib/services/goal-service';
import { CalendarWorkspace } from '@/features/calendar/calendar-workspace';

export default async function CalendarPage() {
  const { userId, profile } = await requireAuthenticatedContext();
  const todayDate = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);
  const anchor = parseISO(`${todayDate}T12:00:00Z`);
  const weekStartsIndex = profile.weekStartsOn === 'sunday' ? 0 : 1;

  const startDate = format(
    startOfWeek(startOfMonth(anchor), { weekStartsOn: weekStartsIndex }),
    'yyyy-MM-dd',
  );
  const endDate = format(
    endOfWeek(endOfMonth(anchor), { weekStartsOn: weekStartsIndex }),
    'yyyy-MM-dd',
  );

  const [calendarData, activeGoals] = await Promise.all([
    getCalendarRangeData(userId, startDate, endDate, profile),
    listGoalsWithProgress(userId, profile, { status: 'active' }),
  ]);

  return (
    <CalendarWorkspace
      initialData={calendarData}
      activeGoals={activeGoals}
      weekStartsOn={profile.weekStartsOn}
    />
  );
}
