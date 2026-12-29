import { cache } from 'react';
import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb, schema } from '@/lib/db';
import { getSupabaseEnv } from '@/lib/supabase/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { DEFAULT_USER_SETTINGS } from '@/types/domain';

export type UserProfile = typeof schema.users.$inferSelect;

export interface AuthenticatedContext {
  userId: string;
  email: string;
  profile: UserProfile;
}

// Short-lived per-process profile cache to avoid repeated remote DB round-trips across API/SSR requests
const PROFILE_CACHE_TTL_MS = 20_000;
declare global {
  var __aimProfileCache: Map<string, { profile: UserProfile; expiresAt: number }> | undefined;
}
const profileCache = globalThis.__aimProfileCache ?? new Map();
globalThis.__aimProfileCache = profileCache;

export function invalidateUserProfileCache(userId: string) {
  profileCache.delete(userId);
}

/**
 * Ensures the authenticated Supabase user has a corresponding row in `public.users`.
 * Used on OAuth callback and first request.
 */
export async function ensureUserProfile(input: {
  id: string;
  email: string;
  name?: string | null;
  avatarUrl?: string | null;
}): Promise<UserProfile> {
  const cached = profileCache.get(input.id);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.profile;
  }

  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, input.id))
    .limit(1);

  if (existing) {
    profileCache.set(input.id, {
      profile: existing,
      expiresAt: Date.now() + PROFILE_CACHE_TTL_MS,
    });
    return existing;
  }

  const [created] = await db
    .insert(schema.users)
    .values({
      id: input.id,
      email: input.email,
      name: input.name ?? null,
      avatarUrl: input.avatarUrl ?? null,
      timezone: 'Asia/Kolkata',
      weekStartsOn: 'monday',
      dayStartsAt: '05:00',
      eodSummaryTime: '21:00',
      gracePeriodHours: 48,
      dailyWorkloadLimitMinutes: 480,
      theme: 'system',
      settings: DEFAULT_USER_SETTINGS,
      onboardingCompleted: false,
    })
    .onConflictDoUpdate({
      target: schema.users.id,
      set: {
        email: input.email,
        name: input.name ?? null,
        avatarUrl: input.avatarUrl ?? null,
      },
    })
    .returning();

  profileCache.set(input.id, {
    profile: created,
    expiresAt: Date.now() + PROFILE_CACHE_TTL_MS,
  });
  return created;
}

/**
 * Verifies the current request has a valid Supabase session using local JWKS verification (`getClaims`)
 * and returns user + cached profile. Deduplicated per React Server render pass via `cache()`.
 */
export const getAuthenticatedContext = cache(
  async (): Promise<AuthenticatedContext | null> => {
    await cookies();

    if (!getSupabaseEnv().isConfigured) {
      return null;
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims as
      | {
          sub?: string;
          email?: string;
          user_metadata?: Record<string, unknown>;
        }
      | undefined;

    if (error || !claims?.sub || !claims?.email) {
      return null;
    }

    const metadata = claims.user_metadata ?? {};
    const name =
      typeof metadata.full_name === 'string'
        ? metadata.full_name
        : typeof metadata.name === 'string'
          ? metadata.name
          : null;
    const avatarUrl =
      typeof metadata.avatar_url === 'string'
        ? metadata.avatar_url
        : typeof metadata.picture === 'string'
          ? metadata.picture
          : null;

    const profile = await ensureUserProfile({
      id: claims.sub,
      email: claims.email,
      name,
      avatarUrl,
    });

    return {
      userId: claims.sub,
      email: claims.email,
      profile,
    };
  },
);

/**
 * Server Component / Server Action guard: redirects to /login if unauthenticated.
 */
export async function requireAuthenticatedContext(): Promise<AuthenticatedContext> {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    redirect('/login');
  }
  return ctx;
}
