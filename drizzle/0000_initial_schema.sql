CREATE TYPE "public"."focus_status" AS ENUM('running', 'paused', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."goal_category" AS ENUM('health', 'career', 'finance', 'learning', 'relationships', 'personal', 'other');--> statement-breakpoint
CREATE TYPE "public"."goal_status" AS ENUM('active', 'achieved', 'partial', 'failed', 'dropped');--> statement-breakpoint
CREATE TYPE "public"."goal_type" AS ENUM('measurable', 'habit', 'milestone');--> statement-breakpoint
CREATE TYPE "public"."habit_schedule_type" AS ENUM('daily', 'weekdays', 'times_per_week');--> statement-breakpoint
CREATE TYPE "public"."milestone_period" AS ENUM('quarter', 'month', 'week');--> statement-breakpoint
CREATE TYPE "public"."milestone_status" AS ENUM('pending', 'in_progress', 'completed', 'missed');--> statement-breakpoint
CREATE TYPE "public"."miss_reason_tag" AS ENUM('no_time', 'low_energy', 'forgot', 'unrealistic_goal', 'unexpected_event', 'lost_motivation', 'other');--> statement-breakpoint
CREATE TYPE "public"."priority" AS ENUM('high', 'medium', 'low');--> statement-breakpoint
CREATE TYPE "public"."reminder_channel" AS ENUM('push', 'email', 'both');--> statement-breakpoint
CREATE TYPE "public"."reminder_status" AS ENUM('pending', 'sent', 'snoozed', 'completed', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."review_type" AS ENUM('daily', 'weekly', 'monthly', 'yearly');--> statement-breakpoint
CREATE TYPE "public"."rollover_action" AS ENUM('none', 'moved_tomorrow', 'rescheduled', 'dropped');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('done', 'partial', 'skipped', 'missed', 'pending');--> statement-breakpoint
CREATE TYPE "public"."theme_preference" AS ENUM('light', 'dark', 'system');--> statement-breakpoint
CREATE TYPE "public"."week_start" AS ENUM('monday', 'sunday');--> statement-breakpoint
CREATE TABLE "achievements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"period_key" text DEFAULT 'once' NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"earned_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cron_job_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_name" text NOT NULL,
	"run_key" text NOT NULL,
	"status" text DEFAULT 'started' NOT NULL,
	"summary" jsonb,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "cron_job_runs_run_key_unique" UNIQUE("run_key")
);
--> statement-breakpoint
CREATE TABLE "focus_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"task_id" uuid,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"planned_minutes" integer NOT NULL,
	"actual_minutes" integer,
	"status" "focus_status" DEFAULT 'running' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "habit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"habit_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"date" date NOT NULL,
	"done" boolean DEFAULT true NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "habits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"goal_id" uuid,
	"title" text NOT NULL,
	"schedule_type" "habit_schedule_type" DEFAULT 'daily' NOT NULL,
	"weekdays" integer[],
	"target_per_period" integer DEFAULT 1 NOT NULL,
	"start_date" date NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inbox_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"text" text NOT NULL,
	"due_date" date,
	"done" boolean DEFAULT false NOT NULL,
	"done_at" timestamp with time zone,
	"promoted_task_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "journal_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"date" date NOT NULL,
	"content_json" jsonb NOT NULL,
	"content_text" text,
	"is_encrypted" boolean DEFAULT false NOT NULL,
	"mood" smallint,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"is_locked" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_journal_mood_range" CHECK ("journal_entries"."mood" IS NULL OR ("journal_entries"."mood" >= 1 AND "journal_entries"."mood" <= 5))
);
--> statement-breakpoint
CREATE TABLE "life_visions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"text" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"is_current" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"goal_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"period" "milestone_period" DEFAULT 'month' NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"target_value" numeric(12, 2),
	"weight" numeric(6, 2) DEFAULT '1' NOT NULL,
	"status" "milestone_status" DEFAULT 'pending' NOT NULL,
	"check_in_note" text,
	"completed_at" timestamp with time zone,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"type" text DEFAULT 'info' NOT NULL,
	"action_url" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"remind_at" timestamp with time zone NOT NULL,
	"recurrence_rule" text,
	"channel" "reminder_channel" DEFAULT 'both' NOT NULL,
	"linked_task_id" uuid,
	"status" "reminder_status" DEFAULT 'pending' NOT NULL,
	"snoozed_until" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"idempotency_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminders_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" "review_type" NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"auto_stats" jsonb NOT NULL,
	"reflection_answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"delivered_channels" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_log_audits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_log_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"changed_by" uuid NOT NULL,
	"previous_state" jsonb NOT NULL,
	"new_state" jsonb NOT NULL,
	"reason" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "task_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"date" date NOT NULL,
	"status" "task_status" DEFAULT 'pending' NOT NULL,
	"completion_percent" integer DEFAULT 0 NOT NULL,
	"actual_minutes" integer DEFAULT 0 NOT NULL,
	"completed_at" timestamp with time zone,
	"miss_reason_tag" "miss_reason_tag",
	"miss_reason_note" text,
	"rollover_action" "rollover_action" DEFAULT 'none' NOT NULL,
	"locked" boolean DEFAULT false NOT NULL,
	"locked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_completion_percent_range" CHECK ("task_logs"."completion_percent" >= 0 AND "task_logs"."completion_percent" <= 100)
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"goal_id" uuid,
	"milestone_id" uuid,
	"title" text NOT NULL,
	"notes" text,
	"category" "goal_category" DEFAULT 'personal' NOT NULL,
	"priority" "priority" DEFAULT 'medium' NOT NULL,
	"estimated_minutes" integer DEFAULT 30 NOT NULL,
	"contribution_value" numeric(10, 2) DEFAULT '1' NOT NULL,
	"scheduled_date" date NOT NULL,
	"scheduled_time" text,
	"recurrence_rule" text,
	"recurrence_series_id" uuid,
	"recurrence_parent_id" uuid,
	"reminder_offset_minutes" integer,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"avatar_url" text,
	"timezone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"week_starts_on" "week_start" DEFAULT 'monday' NOT NULL,
	"day_starts_at" text DEFAULT '05:00' NOT NULL,
	"eod_summary_time" text DEFAULT '21:00' NOT NULL,
	"grace_period_hours" integer DEFAULT 48 NOT NULL,
	"daily_workload_limit_minutes" integer DEFAULT 480 NOT NULL,
	"theme" "theme_preference" DEFAULT 'system' NOT NULL,
	"settings" jsonb DEFAULT '{"emailReminders":true,"pushReminders":false,"eodEmailSummary":true,"eodPushSummary":false,"pomodoroWorkMinutes":25,"pomodoroBreakMinutes":5,"gamificationEnabled":true}'::jsonb NOT NULL,
	"diary_pin_hash" text,
	"diary_encryption_salt" text,
	"onboarding_completed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "yearly_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"category" "goal_category" DEFAULT 'personal' NOT NULL,
	"type" "goal_type" DEFAULT 'measurable' NOT NULL,
	"target_value" numeric(12, 2) DEFAULT '1' NOT NULL,
	"unit" text,
	"target_frequency" jsonb,
	"achievement_rule" jsonb DEFAULT '{"mode":"total","minPercent":100}'::jsonb NOT NULL,
	"deadline" date NOT NULL,
	"status" "goal_status" DEFAULT 'active' NOT NULL,
	"drop_reason" text,
	"priority" "priority" DEFAULT 'medium' NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"carried_from_goal_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "focus_sessions" ADD CONSTRAINT "focus_sessions_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habit_logs" ADD CONSTRAINT "habit_logs_habit_id_habits_id_fk" FOREIGN KEY ("habit_id") REFERENCES "public"."habits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habit_logs" ADD CONSTRAINT "habit_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habits" ADD CONSTRAINT "habits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "habits" ADD CONSTRAINT "habits_goal_id_yearly_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."yearly_goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_promoted_task_id_tasks_id_fk" FOREIGN KEY ("promoted_task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "life_visions" ADD CONSTRAINT "life_visions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_goal_id_yearly_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."yearly_goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_linked_task_id_tasks_id_fk" FOREIGN KEY ("linked_task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_log_audits" ADD CONSTRAINT "task_log_audits_task_log_id_task_logs_id_fk" FOREIGN KEY ("task_log_id") REFERENCES "public"."task_logs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_log_audits" ADD CONSTRAINT "task_log_audits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_logs" ADD CONSTRAINT "task_logs_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_logs" ADD CONSTRAINT "task_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_goal_id_yearly_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."yearly_goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_milestone_id_milestones_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."milestones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yearly_goals" ADD CONSTRAINT "yearly_goals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yearly_goals" ADD CONSTRAINT "yearly_goals_carried_from_goal_id_yearly_goals_id_fk" FOREIGN KEY ("carried_from_goal_id") REFERENCES "public"."yearly_goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_achievements_user_type_period" ON "achievements" USING btree ("user_id","type","period_key");--> statement-breakpoint
CREATE INDEX "idx_focus_sessions_user_started" ON "focus_sessions" USING btree ("user_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_habit_logs_habit_date" ON "habit_logs" USING btree ("habit_id","date");--> statement-breakpoint
CREATE INDEX "idx_habit_logs_user_date" ON "habit_logs" USING btree ("user_id","date");--> statement-breakpoint
CREATE INDEX "idx_habits_user_archived" ON "habits" USING btree ("user_id","archived");--> statement-breakpoint
CREATE INDEX "idx_inbox_items_user_done" ON "inbox_items" USING btree ("user_id","done","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_journal_entries_user_date" ON "journal_entries" USING btree ("user_id","date");--> statement-breakpoint
CREATE INDEX "idx_life_visions_user_current" ON "life_visions" USING btree ("user_id","is_current");--> statement-breakpoint
CREATE INDEX "idx_life_visions_user_version" ON "life_visions" USING btree ("user_id","version");--> statement-breakpoint
CREATE INDEX "idx_milestones_goal_start" ON "milestones" USING btree ("goal_id","start_date");--> statement-breakpoint
CREATE INDEX "idx_notifications_user_read" ON "notifications" USING btree ("user_id","read_at","created_at");--> statement-breakpoint
CREATE INDEX "idx_push_subscriptions_user" ON "push_subscriptions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_reminders_user_status_time" ON "reminders" USING btree ("user_id","status","remind_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_reviews_user_type_period" ON "reviews" USING btree ("user_id","type","period_start");--> statement-breakpoint
CREATE INDEX "idx_task_log_audits_log_time" ON "task_log_audits" USING btree ("task_log_id","changed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_task_logs_task_date" ON "task_logs" USING btree ("task_id","date");--> statement-breakpoint
CREATE INDEX "idx_task_logs_user_date_status" ON "task_logs" USING btree ("user_id","date","status");--> statement-breakpoint
CREATE INDEX "idx_tasks_user_date" ON "tasks" USING btree ("user_id","scheduled_date");--> statement-breakpoint
CREATE INDEX "idx_tasks_goal" ON "tasks" USING btree ("goal_id");--> statement-breakpoint
CREATE INDEX "idx_tasks_series" ON "tasks" USING btree ("recurrence_series_id");--> statement-breakpoint
CREATE INDEX "idx_yearly_goals_user_year_status" ON "yearly_goals" USING btree ("user_id","year","status");