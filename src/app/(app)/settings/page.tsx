import { requireAuthenticatedContext } from '@/lib/auth/session';
import { SettingsForm } from '@/features/settings/settings-form';

export default async function SettingsPage() {
  const { profile } = await requireAuthenticatedContext();
  return <SettingsForm initialProfile={profile} />;
}
