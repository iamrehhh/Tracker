import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  date,
  numeric,
  jsonb,
  smallint,
  uniqueIndex,
  index,
  check,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import {
  DEFAULT_USER_SETTINGS,
  type AchievementRule,
  type UserSettings,
} from '@/types/domain';

export const weekStartEnum = pgEnum('week_start', ['monday', 'sunday']);
export const themeEnum = pgEnum('theme_preference', ['light', 'dark', 'system']);
export const goalCategoryEnum = pgEnum('goal_category', [
  'health',
  'career',
  'finance',
  'learning',
  'relationships',
  'personal',
  'other',
]);
export const goalTypeEnum = pgEnum('goal_type', ['measurable', 'habit', 'milestone']);
export const goalStatusEnum = pgEnum('goal_status', [
  'active',
  'achieved',
  'partial',
  'failed',
  'dropped',
]);
export const priorityEnum = pgEnum('priority', ['high', 'medium', 'low']);
export const milestonePeriodEnum = pgEnum('milestone_period', ['quarter', 'month', 'week']);
export const milestoneStatusEnum = pgEnum('milestone_status', [
  'pending',
  'in_progress',
  'completed',
  'missed',
]);
export const taskStatusEnum = pgEnum('task_status', [
  'done',
  'partial',
  'skipped',
  'missed',
  'pending',
]);
export const missReasonTagEnum = pgEnum('miss_reason_tag', [
  'no_time',
  'low_energy',
  'forgot',
  'unrealistic_goal',
  'unexpected_event',
  'lost_motivation',
  'other',
]);
export const rolloverActionEnum = pgEnum('rollover_action', [
  'none',
  'moved_tomorrow',
  'rescheduled',
  'dropped',
]);
export const habitScheduleEnum = pgEnum('habit_schedule_type', [
  'daily',
  'weekdays',
  'times_per_week',
]);
export const reminderChannelEnum = pgEnum('reminder_channel', ['push', 'email', 'both']);
export const reminderStatusEnum = pgEnum('reminder_status', [
  'pending',
  'sent',
  'snoozed',
  'completed',
  'dismissed',
]);
export const reviewTypeEnum = pgEnum('review_type', ['daily', 'weekly', 'monthly', 'yearly']);
export const focusStatusEnum = pgEnum('focus_status', [
  'running',
  'paused',
  'completed',
  'cancelled',
]);

export const users = pgTable('users', {
  id: uuid('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name'),
  avatarUrl: text('avatar_url'),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  weekStartsOn: weekStartEnum('week_starts_on').notNull().default('monday'),
  dayStartsAt: text('day_starts_at').notNull().default('05:00'),
  eodSummaryTime: text('eod_summary_time').notNull().default('21:00'),
  gracePeriodHours: integer('grace_period_hours').notNull().default(48),
  dailyWorkloadLimitMinutes: integer('daily_workload_limit_minutes').notNull().default(480),
  theme: themeEnum('theme').notNull().default('system'),
  settings: jsonb('settings').$type<UserSettings>().notNull().default(DEFAULT_USER_SETTINGS),
  diaryPinHash: text('diary_pin_hash'),
  diaryEncryptionSalt: text('diary_encryption_salt'),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const lifeVisions = pgTable(
  'life_visions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    version: integer('version').notNull().default(1),
    isCurrent: boolean('is_current').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_life_visions_user_current').on(table.userId, table.isCurrent),
    index('idx_life_visions_user_version').on(table.userId, table.version),
  ],
);

export const yearlyGoals = pgTable(
  'yearly_goals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    year: integer('year').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    category: goalCategoryEnum('category').notNull().default('personal'),
    type: goalTypeEnum('type').notNull().default('measurable'),
    targetValue: numeric('target_value', { precision: 12, scale: 2 }).notNull().default('1'),
    unit: text('unit'),
    targetFrequency: jsonb('target_frequency').$type<Record<string, unknown> | null>(),
    achievementRule: jsonb('achievement_rule')
      .$type<AchievementRule>()
      .notNull()
      .default({ mode: 'total', minPercent: 100 }),
    deadline: date('deadline', { mode: 'string' }).notNull(),
    status: goalStatusEnum('status').notNull().default('active'),
    dropReason: text('drop_reason'),
    priority: priorityEnum('priority').notNull().default('medium'),
    archived: boolean('archived').notNull().default(false),
    carriedFromGoalId: uuid('carried_from_goal_id').references(
      (): AnyPgColumn => yearlyGoals.id,
      { onDelete: 'set null' },
    ),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_yearly_goals_user_year_status').on(table.userId, table.year, table.status),
  ],
);

export const milestones = pgTable(
  'milestones',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    goalId: uuid('goal_id')
      .notNull()
      .references(() => yearlyGoals.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    period: milestonePeriodEnum('period').notNull().default('month'),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }).notNull(),
    targetValue: numeric('target_value', { precision: 12, scale: 2 }),
    weight: numeric('weight', { precision: 6, scale: 2 }).notNull().default('1'),
    status: milestoneStatusEnum('status').notNull().default('pending'),
    checkInNote: text('check_in_note'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_milestones_goal_start').on(table.goalId, table.startDate)],
);

export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    goalId: uuid('goal_id').references(() => yearlyGoals.id, { onDelete: 'set null' }),
    milestoneId: uuid('milestone_id').references(() => milestones.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    notes: text('notes'),
    category: goalCategoryEnum('category').notNull().default('personal'),
    priority: priorityEnum('priority').notNull().default('medium'),
    estimatedMinutes: integer('estimated_minutes').notNull().default(30),
    contributionValue: numeric('contribution_value', { precision: 10, scale: 2 })
      .notNull()
      .default('1'),
    scheduledDate: date('scheduled_date', { mode: 'string' }).notNull(),
    scheduledTime: text('scheduled_time'),
    recurrenceRule: text('recurrence_rule'),
    recurrenceSeriesId: uuid('recurrence_series_id'),
    recurrenceParentId: uuid('recurrence_parent_id'),
    reminderOffsetMinutes: integer('reminder_offset_minutes'),
    sortOrder: integer('sort_order').notNull().default(0),
    archived: boolean('archived').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_tasks_user_date').on(table.userId, table.scheduledDate),
    index('idx_tasks_goal').on(table.goalId),
    index('idx_tasks_series').on(table.recurrenceSeriesId),
  ],
);

export const taskLogs = pgTable(
  'task_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    date: date('date', { mode: 'string' }).notNull(),
    status: taskStatusEnum('status').notNull().default('pending'),
    completionPercent: integer('completion_percent').notNull().default(0),
    actualMinutes: integer('actual_minutes').notNull().default(0),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    missReasonTag: missReasonTagEnum('miss_reason_tag'),
    missReasonNote: text('miss_reason_note'),
    rolloverAction: rolloverActionEnum('rollover_action').notNull().default('none'),
    locked: boolean('locked').notNull().default(false),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_task_logs_task_date').on(table.taskId, table.date),
    index('idx_task_logs_user_date_status').on(table.userId, table.date, table.status),
    check('chk_completion_percent_range', sql`${table.completionPercent} >= 0 AND ${table.completionPercent} <= 100`),
  ],
);

export const taskLogAudits = pgTable(
  'task_log_audits',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    taskLogId: uuid('task_log_id')
      .notNull()
      .references(() => taskLogs.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    changedBy: uuid('changed_by').notNull(),
    previousState: jsonb('previous_state').$type<Record<string, unknown>>().notNull(),
    newState: jsonb('new_state').$type<Record<string, unknown>>().notNull(),
    reason: text('reason'),
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_task_log_audits_log_time').on(table.taskLogId, table.changedAt)],
);

export const inboxItems = pgTable(
  'inbox_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    dueDate: date('due_date', { mode: 'string' }),
    done: boolean('done').notNull().default(false),
    doneAt: timestamp('done_at', { withTimezone: true }),
    promotedTaskId: uuid('promoted_task_id').references(() => tasks.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_inbox_items_user_done').on(table.userId, table.done, table.createdAt)],
);

export const habits = pgTable(
  'habits',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    goalId: uuid('goal_id').references(() => yearlyGoals.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    scheduleType: habitScheduleEnum('schedule_type').notNull().default('daily'),
    weekdays: integer('weekdays').array(),
    targetPerPeriod: integer('target_per_period').notNull().default(1),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    archived: boolean('archived').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_habits_user_archived').on(table.userId, table.archived)],
);

export const habitLogs = pgTable(
  'habit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    habitId: uuid('habit_id')
      .notNull()
      .references(() => habits.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    date: date('date', { mode: 'string' }).notNull(),
    done: boolean('done').notNull().default(true),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_habit_logs_habit_date').on(table.habitId, table.date),
    index('idx_habit_logs_user_date').on(table.userId, table.date),
  ],
);

export const reminders = pgTable(
  'reminders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    remindAt: timestamp('remind_at', { withTimezone: true }).notNull(),
    recurrenceRule: text('recurrence_rule'),
    channel: reminderChannelEnum('channel').notNull().default('both'),
    linkedTaskId: uuid('linked_task_id').references(() => tasks.id, { onDelete: 'set null' }),
    status: reminderStatusEnum('status').notNull().default('pending'),
    snoozedUntil: timestamp('snoozed_until', { withTimezone: true }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    idempotencyKey: text('idempotency_key').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_reminders_user_status_time').on(table.userId, table.status, table.remindAt)],
);

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_push_subscriptions_user').on(table.userId)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    body: text('body').notNull(),
    type: text('type').notNull().default('info'),
    actionUrl: text('action_url'),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_notifications_user_read').on(table.userId, table.readAt, table.createdAt)],
);

export const journalEntries = pgTable(
  'journal_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    date: date('date', { mode: 'string' }).notNull(),
    contentJson: jsonb('content_json').$type<Record<string, unknown>>().notNull(),
    contentText: text('content_text'),
    isEncrypted: boolean('is_encrypted').notNull().default(false),
    mood: smallint('mood'),
    tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
    isLocked: boolean('is_locked').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_journal_entries_user_date').on(table.userId, table.date),
    check('chk_journal_mood_range', sql`${table.mood} IS NULL OR (${table.mood} >= 1 AND ${table.mood} <= 5)`),
  ],
);

export const reviews = pgTable(
  'reviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: reviewTypeEnum('type').notNull(),
    periodStart: date('period_start', { mode: 'string' }).notNull(),
    periodEnd: date('period_end', { mode: 'string' }).notNull(),
    autoStats: jsonb('auto_stats').$type<Record<string, unknown>>().notNull(),
    reflectionAnswers: jsonb('reflection_answers')
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    deliveredChannels: text('delivered_channels').array().notNull().default(sql`'{}'::text[]`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_reviews_user_type_period').on(table.userId, table.type, table.periodStart),
  ],
);

export const focusSessions = pgTable(
  'focus_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    taskId: uuid('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    plannedMinutes: integer('planned_minutes').notNull(),
    actualMinutes: integer('actual_minutes'),
    status: focusStatusEnum('status').notNull().default('running'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_focus_sessions_user_started').on(table.userId, table.startedAt)],
);

export const achievements = pgTable(
  'achievements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    periodKey: text('period_key').notNull().default('once'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    earnedAt: timestamp('earned_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_achievements_user_type_period').on(table.userId, table.type, table.periodKey),
  ],
);

export const cronJobRuns = pgTable('cron_job_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  jobName: text('job_name').notNull(),
  runKey: text('run_key').notNull().unique(),
  status: text('status').notNull().default('started'),
  summary: jsonb('summary').$type<Record<string, unknown>>(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
});
