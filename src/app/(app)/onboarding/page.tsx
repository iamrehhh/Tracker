import { requireAuthenticatedContext } from '@/lib/auth/session';
import { getPlannerDateInTimezone } from '@/lib/engine/timezone';
import { OnboardingWizard } from '@/features/onboarding/onboarding-wizard';

export default async function OnboardingPage() {
  const { profile } = await requireAuthenticatedContext();
  const todayDate = getPlannerDateInTimezone(new Date(), profile.timezone, profile.dayStartsAt);
  const currentYear = Number(todayDate.slice(0, 4));

  return (
    <OnboardingWizard
      defaultTimezone={profile.timezone}
      todayDate={todayDate}
      currentYear={currentYear}
    />
  );
}
