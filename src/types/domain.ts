import { z } from 'zod';

export const GOAL_CATEGORIES = [
  'health',
  'career',
  'finance',
  'learning',
  'relationships',
  'personal',
  'other',
] as const;
export type GoalCategory = (typeof GOAL_CATEGORIES)[number];

export const GOAL_CATEGORY_LABELS: Record<GoalCategory, string> = {
  health: 'Health',
  career: 'Career',
  finance: 'Finance',
  learning: 'Learning',
  relationships: 'Relationships',
  personal: 'Personal',
  other: 'Other',
};

export const GOAL_TYPES = ['measurable', 'habit', 'milestone'] as const;
export type GoalType = (typeof GOAL_TYPES)[number];

export const GOAL_STATUSES = ['active', 'achieved', 'partial', 'failed', 'dropped'] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];

export const PRIORITIES = ['high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const MILESTONE_PERIODS = ['quarter', 'month', 'week'] as const;
export type MilestonePeriod = (typeof MILESTONE_PERIODS)[number];

export const MILESTONE_STATUSES = ['pending', 'in_progress', 'completed', 'missed'] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export const TASK_STATUSES = ['done', 'partial', 'skipped', 'missed', 'pending'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const MISS_REASON_TAGS = [
  'no_time',
  'low_energy',
  'forgot',
  'unrealistic_goal',
  'unexpected_event',
  'lost_motivation',
  'other',
] as const;
export type MissReasonTag = (typeof MISS_REASON_TAGS)[number];

export const MISS_REASON_LABELS: Record<MissReasonTag, string> = {
  no_time: 'No time',
  low_energy: 'Low energy',
  forgot: 'Forgot',
  unrealistic_goal: 'Unrealistic goal',
  unexpected_event: 'Unexpected event',
  lost_motivation: 'Lost motivation',
  other: 'Other',
};

export const ROLLOVER_ACTIONS = ['none', 'moved_tomorrow', 'rescheduled', 'dropped'] as const;
export type RolloverAction = (typeof ROLLOVER_ACTIONS)[number];

export const WEEK_STARTS = ['monday', 'sunday'] as const;
export type WeekStart = (typeof WEEK_STARTS)[number];

export const THEMES = ['light', 'dark', 'system'] as const;
export type ThemePreference = (typeof THEMES)[number];

export const achievementRuleSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('total'),
    minPercent: z.number().min(1).max(100).default(100),
  }),
  z.object({
    mode: z.literal('weekly_quota'),
    sessionsPerWeek: z.number().int().min(1).max(7),
    totalWeeksTarget: z.number().int().min(1).max(53).optional(),
    minPercent: z.number().min(1).max(100).default(100),
  }),
  z.object({
    mode: z.literal('milestone_weight'),
    minPercent: z.number().min(1).max(100).default(100),
  }),
]);

export type AchievementRule = z.infer<typeof achievementRuleSchema>;

export const userSettingsSchema = z.object({
  emailReminders: z.boolean().default(true),
  pushReminders: z.boolean().default(false),
  eodEmailSummary: z.boolean().default(true),
  eodPushSummary: z.boolean().default(false),
  pomodoroWorkMinutes: z.number().int().min(5).max(120).default(25),
  pomodoroBreakMinutes: z.number().int().min(1).max(60).default(5),
  gamificationEnabled: z.boolean().default(true),
});

export type UserSettings = z.infer<typeof userSettingsSchema>;

export const DEFAULT_USER_SETTINGS: UserSettings = {
  emailReminders: true,
  pushReminders: false,
  eodEmailSummary: true,
  eodPushSummary: false,
  pomodoroWorkMinutes: 25,
  pomodoroBreakMinutes: 5,
  gamificationEnabled: true,
};
