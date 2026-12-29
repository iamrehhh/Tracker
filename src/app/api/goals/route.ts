import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { getDb, schema } from '@/lib/db';
import { listGoalsWithProgress } from '@/lib/services/goal-service';
import {
  achievementRuleSchema,
  GOAL_CATEGORIES,
  GOAL_STATUSES,
  GOAL_TYPES,
  PRIORITIES,
  type GoalCategory,
  type GoalStatus,
} from '@/types/domain';

const createGoalSchema = z.object({
  year: z.number().int().min(2020).max(2100),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  category: z.enum(GOAL_CATEGORIES),
  type: z.enum(GOAL_TYPES),
  targetValue: z.number().positive(),
  unit: z.string().trim().max(40).nullable().optional(),
  achievementRule: achievementRuleSchema.optional(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  priority: z.enum(PRIORITIES).default('medium'),
});

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const sp = request.nextUrl.searchParams;
  const yearParam = sp.get('year');
  const categoryParam = sp.get('category');
  const statusParam = sp.get('status');
  const includeArchived = sp.get('archived') === 'true';

  const year = yearParam ? Number(yearParam) : undefined;
  const category = GOAL_CATEGORIES.includes(categoryParam as GoalCategory)
    ? (categoryParam as GoalCategory)
    : undefined;
  const status = GOAL_STATUSES.includes(statusParam as GoalStatus)
    ? (statusParam as GoalStatus)
    : undefined;

  const goals = await listGoalsWithProgress(ctx.userId, ctx.profile, {
    year: year && !Number.isNaN(year) ? year : undefined,
    category,
    status,
    includeArchived,
  });

  return NextResponse.json({ goals });
}

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = createGoalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid goal payload', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const defaultRule =
    data.type === 'milestone'
      ? ({ mode: 'milestone_weight', minPercent: 100 } as const)
      : ({ mode: 'total', minPercent: 100 } as const);

  const db = getDb();
  const [created] = await db
    .insert(schema.yearlyGoals)
    .values({
      userId: ctx.userId,
      year: data.year,
      title: data.title,
      description: data.description ?? null,
      category: data.category,
      type: data.type,
      targetValue: String(data.targetValue),
      unit: data.unit ?? null,
      achievementRule: data.achievementRule ?? defaultRule,
      deadline: data.deadline,
      priority: data.priority,
    })
    .returning();

  return NextResponse.json({ goal: created }, { status: 201 });
}
