'use client';

import { createBrowserClient } from '@supabase/ssr';
import { getSupabaseEnv } from './config';

export function createSupabaseBrowserClient() {
  const { url, anonKey, isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    throw new Error(
      'Supabase environment variables are missing. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.',
    );
  }
  return createBrowserClient(url, anonKey);
}
