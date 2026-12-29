import { requireAuthenticatedContext } from '@/lib/auth/session';
import { getVisionWithHistory } from '@/lib/services/vision-service';
import { VisionWorkspace } from '@/features/vision/vision-workspace';

export default async function VisionPage() {
  const { userId } = await requireAuthenticatedContext();
  const { current, versions } = await getVisionWithHistory(userId);
  return <VisionWorkspace current={current} versions={versions} />;
}
