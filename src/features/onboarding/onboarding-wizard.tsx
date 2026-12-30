'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowRight, CheckCircle2, Compass, Target, CheckSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { GOAL_CATEGORIES, GOAL_CATEGORY_LABELS, type GoalCategory } from '@/types/domain';

interface OnboardingWizardProps {
  defaultTimezone: string;
  todayDate: string;
  currentYear: number;
}

export function OnboardingWizard({
  defaultTimezone,
  todayDate,
  currentYear,
}: OnboardingWizardProps) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);

  // Step 1: Timezone & EOD
  const [timezone, setTimezone] = useState(defaultTimezone || 'Asia/Kolkata');
  const [eodSummaryTime, setEodSummaryTime] = useState('21:00');

  // Step 2: Life Vision
  const [visionText, setVisionText] = useState('');

  // Step 3: First Yearly Goal
  const [goalTitle, setGoalTitle] = useState('');
  const [goalCategory, setGoalCategory] = useState<GoalCategory>('learning');
  const [goalTarget, setGoalTarget] = useState('12');
  const [goalUnit, setGoalUnit] = useState('books');
  const [createdGoalId, setCreatedGoalId] = useState<string | null>(null);

  // Step 4: First Daily Task
  const [taskTitle, setTaskTitle] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState('30');

  async function saveStep1() {
    setSaving(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ timezone, eodSummaryTime }),
      });
      if (!res.ok) throw new Error('Failed to save timezone');
      setStep(2);
    } catch {
      toast.error('Could not save timezone settings');
    } finally {
      setSaving(false);
    }
  }

  async function saveStep2() {
    if (visionText.trim().length >= 3) {
      setSaving(true);
      try {
        const res = await fetch('/api/vision', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: visionText }),
        });
        if (!res.ok) throw new Error('Failed to save vision');
      } catch {
        toast.error('Could not save vision');
        setSaving(false);
        return;
      }
      setSaving(false);
    }
    setStep(3);
  }

  async function saveStep3() {
    if (goalTitle.trim().length >= 2) {
      setSaving(true);
      try {
        const res = await fetch('/api/goals', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            year: currentYear,
            title: goalTitle.trim(),
            category: goalCategory,
            type: 'measurable',
            targetValue: Number(goalTarget) || 1,
            unit: goalUnit.trim() || null,
            deadline: `${currentYear}-12-31`,
            priority: 'high',
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? 'Failed to create goal');
        setCreatedGoalId(json.goal.id);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to create goal');
        setSaving(false);
        return;
      }
      setSaving(false);
    }
    setStep(4);
  }

  async function finishOnboarding() {
    setSaving(true);
    try {
      if (taskTitle.trim().length >= 1) {
        const taskRes = await fetch('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: taskTitle.trim(),
            category: goalCategory,
            priority: 'high',
            estimatedMinutes: Number(estimatedMinutes) || 30,
            contributionValue: 1,
            goalId: createdGoalId,
            scheduledDate: todayDate,
          }),
        });
        if (!taskRes.ok) throw new Error('Failed to create task');
      }

      await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ onboardingCompleted: true }),
      });

      toast.success('Welcome to Go Tracky');
      router.push('/today');
      router.refresh();
    } catch {
      toast.error('Could not finish onboarding');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-xl mx-auto py-4 space-y-6">
      <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
        <span>Step {step} of 4</span>
        <div className="flex gap-1.5">
          {[1, 2, 3, 4].map((n) => (
            <span
              key={n}
              className={`h-1.5 w-8 rounded-full ${n <= step ? 'bg-primary' : 'bg-muted'}`}
            />
          ))}
        </div>
      </div>

      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle>Set your rhythm</CardTitle>
            <CardDescription>
              Confirm your local timezone and when your daily End-of-Day review should run.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="ob-tz" className="text-sm font-medium">
                Time zone
              </label>
              <Input id="ob-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ob-eod" className="text-sm font-medium">
                End-of-day summary time
              </label>
              <Input
                id="ob-eod"
                type="time"
                value={eodSummaryTime}
                onChange={(e) => setEodSummaryTime(e.target.value)}
              />
            </div>
            <div className="flex justify-end pt-2">
              <Button onClick={saveStep1} disabled={saving}>
                <span>Continue</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 2 && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-primary mb-1">
              <Compass className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-wider">Life Vision</span>
            </div>
            <CardTitle>Where are you aiming?</CardTitle>
            <CardDescription>
              Write a concise statement for the kind of life and craft you want to build. You can edit and version it anytime.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Textarea
              rows={5}
              value={visionText}
              onChange={(e) => setVisionText(e.target.value)}
              placeholder="e.g., Live with calm focus, stay healthy and strong, build impactful products, and learn deeply every week."
            />
            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => setStep(3)}>
                Skip for now
              </Button>
              <Button onClick={saveStep2} disabled={saving}>
                <span>Save & Continue</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 3 && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-primary mb-1">
              <Target className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-wider">Yearly Resolution</span>
            </div>
            <CardTitle>Create your first {currentYear} goal</CardTitle>
            <CardDescription>
              Every daily task linked to this goal will update its progress automatically.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="ob-goal-title" className="text-sm font-medium">
                Goal title
              </label>
              <Input
                id="ob-goal-title"
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
                placeholder="e.g., Read 12 books"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="ob-goal-cat" className="text-sm font-medium">
                  Category
                </label>
                <Select
                  id="ob-goal-cat"
                  value={goalCategory}
                  onChange={(e) => setGoalCategory(e.target.value as GoalCategory)}
                >
                  {GOAL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {GOAL_CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="ob-goal-target" className="text-sm font-medium">
                  Target
                </label>
                <Input
                  id="ob-goal-target"
                  type="number"
                  min={1}
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="ob-goal-unit" className="text-sm font-medium">
                  Unit
                </label>
                <Input
                  id="ob-goal-unit"
                  value={goalUnit}
                  onChange={(e) => setGoalUnit(e.target.value)}
                  placeholder="books"
                />
              </div>
            </div>
            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => setStep(4)}>
                Skip for now
              </Button>
              <Button onClick={saveStep3} disabled={saving}>
                <span>Create & Continue</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 4 && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-primary mb-1">
              <CheckSquare className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-wider">Today</span>
            </div>
            <CardTitle>Add your first task for today ({todayDate})</CardTitle>
            <CardDescription>
              {createdGoalId
                ? `Linked automatically to "${goalTitle}".`
                : 'Start with one small, concrete action for today.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="ob-task-title" className="text-sm font-medium">
                Task title
              </label>
              <Input
                id="ob-task-title"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="e.g., Read 20 pages before bed"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="ob-task-mins" className="text-sm font-medium">
                Estimated minutes
              </label>
              <Input
                id="ob-task-mins"
                type="number"
                min={5}
                max={480}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(e.target.value)}
              />
            </div>
            <div className="flex justify-end pt-2">
              <Button onClick={finishOnboarding} disabled={saving}>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>{saving ? 'Finishing...' : 'Open Today Planner'}</span>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
