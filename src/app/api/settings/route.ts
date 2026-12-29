import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext, invalidateUserProfileCache } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { THEMES, userSettingsSchema, WEEK_STARTS } from '@/types/domain';

const updateSettingsSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  timezone: z.string().trim().min(2).max(100).optional(),
  weekStartsOn: z.enum(WEEK_STARTS).optional(),
  dayStartsAt: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  eodSummaryTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  gracePeriodHours: z.number().int().min(0).max(168).optional(),
  dailyWorkloadLimitMinutes: z.number().int().min(60).max(960).optional(),
  theme: z.enum(THEMES).optional(),
  settings: userSettingsSchema.partial().optional(),
  onboardingCompleted: z.boolean().optional(),
});

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ profile: ctx.profile });
}

export async function PATCH(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid settings payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const data = parsed.data;

  // Validate IANA timezone if provided
  if (data.timezone) {
    try {
      Intl.DateTimeFormat(undefined, { timeZone: data.timezone });
    } catch {
      return NextResponse.json({ error: 'Invalid IANA timezone' }, { status: 400 });
    }
  }

  const db = getDb();
  const mergedSettings = data.settings
    ? { ...ctx.profile.settings, ...data.settings }
    : ctx.profile.settings;

  const [updated] = await db
    .update(schema.users)
    .set({
      ...(data.name !== undefined && { name: data.name }),
      ...(data.timezone !== undefined && { timezone: data.timezone }),
      ...(data.weekStartsOn !== undefined && { weekStartsOn: data.weekStartsOn }),
      ...(data.dayStartsAt !== undefined && { dayStartsAt: data.dayStartsAt }),
      ...(data.eodSummaryTime !== undefined && { eodSummaryTime: data.eodSummaryTime }),
      ...(data.gracePeriodHours !== undefined && { gracePeriodHours: data.gracePeriodHours }),
      ...(data.dailyWorkloadLimitMinutes !== undefined && {
        dailyWorkloadLimitMinutes: data.dailyWorkloadLimitMinutes,
      }),
      ...(data.theme !== undefined && { theme: data.theme }),
      ...(data.onboardingCompleted !== undefined && {
        onboardingCompleted: data.onboardingCompleted,
      }),
      settings: mergedSettings,
    })
    .where(eq(schema.users.id, ctx.userId))
    .returning();

  invalidateUserProfileCache(ctx.userId);
  return NextResponse.json({ profile: updated });
}

export async function DELETE() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getDb();
  await db.delete(schema.users).where(eq(schema.users.id, ctx.userId));

  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const admin = createSupabaseAdminClient();
      await admin.auth.admin.deleteUser(ctx.userId);
    }
  } catch {
    // Profile and cascaded data are deleted; auth deletion degrades gracefully if service key is omitted locally.
  }

  return NextResponse.json({ ok: true });
}
