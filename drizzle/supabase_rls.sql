-- Supabase Row Level Security (RLS), Indexes, and Triggers for Aim
-- Run this in the Supabase SQL Editor (or include in supabase/migrations) after 0000_initial_schema.sql.

-- 1. Automatic updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Attach updated_at triggers
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users', 'life_visions', 'yearly_goals', 'milestones',
    'tasks', 'task_logs', 'habits', 'habit_logs',
    'journal_entries', 'reviews'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', t, t);
  END LOOP;
END;
$$;

-- 2. Full-text search and array GIN indexes for journal_entries
CREATE INDEX IF NOT EXISTS idx_journal_entries_tags_gin ON public.journal_entries USING GIN (tags);
CREATE INDEX IF NOT EXISTS idx_journal_entries_fts_gin ON public.journal_entries USING GIN (to_tsvector('english', COALESCE(content_text, '')));

-- 3. Enable Row Level Security on all user-scoped tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.life_visions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.yearly_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_log_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbox_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.habits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.habit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.focus_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cron_job_runs ENABLE ROW LEVEL SECURITY;

-- Users can only read/insert/update/delete their own profile
DROP POLICY IF EXISTS "users_self_all" ON public.users;
CREATE POLICY "users_self_all" ON public.users
  FOR ALL
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- User-owned tables policy
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'life_visions', 'yearly_goals', 'milestones', 'tasks',
    'task_logs', 'task_log_audits', 'inbox_items', 'habits',
    'habit_logs', 'reminders', 'push_subscriptions', 'notifications',
    'journal_entries', 'reviews', 'focus_sessions', 'achievements'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%I_user_isolation" ON public.%I;', t, t);
    EXECUTE format(
      'CREATE POLICY "%I_user_isolation" ON public.%I FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);',
      t, t
    );
  END LOOP;
END;
$$;

-- cron_job_runs: deny direct client access (service role only bypasses RLS)
DROP POLICY IF EXISTS "cron_job_runs_no_client_access" ON public.cron_job_runs;
CREATE POLICY "cron_job_runs_no_client_access" ON public.cron_job_runs
  FOR ALL
  USING (false)
  WITH CHECK (false);
