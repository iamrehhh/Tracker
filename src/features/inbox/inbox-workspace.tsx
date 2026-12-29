'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowUpRight, CheckCircle2, Circle, Inbox, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { enqueueOfflineMutation } from '@/lib/offline/sync-queue';
import type { schema } from '@/lib/db';
import type { GoalWithProgress } from '@/lib/services/goal-service';
import {
  GOAL_CATEGORIES,
  GOAL_CATEGORY_LABELS,
  PRIORITIES,
  type GoalCategory,
  type Priority,
} from '@/types/domain';

type InboxRow = typeof schema.inboxItems.$inferSelect;

interface InboxWorkspaceProps {
  initialItems: InboxRow[];
  activeGoals: GoalWithProgress[];
  todayDate: string;
}

export function InboxWorkspace({
  initialItems,
  activeGoals,
  todayDate,
}: InboxWorkspaceProps) {
  const router = useRouter();
  const [items, setItems] = useState(initialItems);
  const [text, setText] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [adding, setAdding] = useState(false);

  // Promote modal
  const [promoteTarget, setPromoteTarget] = useState<InboxRow | null>(null);
  const [promoteDate, setPromoteDate] = useState(todayDate);
  const [promoteGoalId, setPromoteGoalId] = useState('');
  const [promotePriority, setPromotePriority] = useState<Priority>('medium');
  const [promoteCategory, setPromoteCategory] = useState<GoalCategory>('personal');
  const [promoting, setPromoting] = useState(false);

  async function refresh() {
    const res = await fetch('/api/inbox');
    if (res.ok) {
      const json = await res.json();
      setItems(json.items);
    }
    router.refresh();
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setAdding(true);
    const payload = {
      text: text.trim(),
      dueDate: dueDate || null,
    };
    try {
      const res = await fetch('/api/inbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        toast.error('Could not add inbox item');
        return;
      }
      setText('');
      setDueDate('');
      toast.success('Captured in Inbox');
      await refresh();
    } catch {
      enqueueOfflineMutation({
        url: '/api/inbox',
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setText('');
      setDueDate('');
      toast.info('Captured offline — will sync when online');
    } finally {
      setAdding(false);
    }
  }

  async function toggleDone(item: InboxRow) {
    const nextDone = !item.done;
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, done: nextDone } : i)));
    try {
      const res = await fetch(`/api/inbox/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ done: nextDone }),
      });
      if (!res.ok) {
        toast.error('Could not update item');
        await refresh();
        return;
      }
      toast.success(nextDone ? 'Checked off' : 'Reopened', {
        action: {
          label: 'Undo',
          onClick: async () => {
            await fetch(`/api/inbox/${item.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ done: !nextDone }),
            });
            await refresh();
          },
        },
      });
      await refresh();
    } catch {
      enqueueOfflineMutation({
        url: `/api/inbox/${item.id}`,
        method: 'PATCH',
        body: JSON.stringify({ done: nextDone }),
      });
      toast.info('Updated offline — will sync when online');
    }
  }

  async function deleteItem(item: InboxRow) {
    const res = await fetch(`/api/inbox/${item.id}`, { method: 'DELETE' });
    if (!res.ok) {
      toast.error('Could not delete item');
      return;
    }
    toast.success('Deleted from Inbox', {
      action: {
        label: 'Undo',
        onClick: async () => {
          await fetch('/api/inbox', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: item.text, dueDate: item.dueDate }),
          });
          await refresh();
        },
      },
    });
    await refresh();
  }

  async function handlePromote(e: React.FormEvent) {
    e.preventDefault();
    if (!promoteTarget) return;
    setPromoting(true);
    try {
      const res = await fetch(`/api/inbox/${promoteTarget.id}/promote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scheduledDate: promoteDate,
          goalId: promoteGoalId || null,
          category: promoteCategory,
          priority: promotePriority,
          estimatedMinutes: 30,
        }),
      });
      if (!res.ok) {
        toast.error('Could not promote item');
        return;
      }
      toast.success(`Promoted to task on ${promoteDate}`);
      setPromoteTarget(null);
      await refresh();
    } finally {
      setPromoting(false);
    }
  }

  const openItems = items.filter((i) => !i.done);
  const doneItems = items.filter((i) => i.done);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
          <Inbox className="h-6 w-6 text-primary" aria-hidden="true" />
          <span>Quick To-Do Inbox</span>
        </h1>
        <p className="text-sm text-muted-foreground">
          Fast capture separate from goals. Press <kbd className="rounded border px-1.5 py-0.5 text-xs">Q</kbd> or{' '}
          <kbd className="rounded border px-1.5 py-0.5 text-xs">Cmd/Ctrl+K</kbd> from any page.
        </p>
      </div>

      <Card className="p-4">
        <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2.5">
          <Input
            aria-label="Quick capture to-do"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Capture anything on your mind..."
            className="flex-1"
          />
          <Input
            type="date"
            aria-label="Optional due date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="sm:w-44"
          />
          <Button type="submit" disabled={adding}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Capture</span>
          </Button>
        </form>
      </Card>

      <div className="space-y-2">
        {openItems.length === 0 ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">
            Your Inbox is clear. Capture quick thoughts anytime without cluttering your yearly goals.
          </Card>
        ) : (
          openItems.map((item) => (
            <Card key={item.id} className="p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => void toggleDone(item)}
                  className="flex items-center gap-3 text-left flex-1 min-w-0 cursor-pointer"
                >
                  <Circle className="h-5 w-5 text-muted-foreground shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{item.text}</p>
                    {item.dueDate && (
                      <p className="text-xs text-muted-foreground">Due {item.dueDate}</p>
                    )}
                  </div>
                </button>

                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setPromoteTarget(item);
                      setPromoteDate(item.dueDate ?? todayDate);
                      setPromoteGoalId('');
                      setPromotePriority('medium');
                      setPromoteCategory('personal');
                    }}
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Promote to goal task</span>
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Delete inbox item"
                    onClick={() => void deleteItem(item)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </Card>
          ))
        )}
      </div>

      {doneItems.length > 0 && (
        <div className="space-y-2 pt-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Completed / Promoted ({doneItems.length})
          </h2>
          <Card>
            <CardContent className="p-3 space-y-2">
              {doneItems.slice(0, 20).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 text-sm py-1.5 border-b last:border-b-0 border-border"
                >
                  <button
                    type="button"
                    onClick={() => void toggleDone(item)}
                    className="flex items-center gap-2.5 text-left text-muted-foreground line-through cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>{item.text}</span>
                  </button>
                  <div className="flex items-center gap-2">
                    {item.promotedTaskId && <Badge variant="secondary">Promoted</Badge>}
                    <button
                      type="button"
                      onClick={() => void deleteItem(item)}
                      aria-label="Delete completed item"
                      className="text-muted-foreground hover:text-destructive p-1 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      <Dialog
        open={Boolean(promoteTarget)}
        onClose={() => setPromoteTarget(null)}
        title="Promote to Goal Task"
        description={promoteTarget?.text}
      >
        <form onSubmit={handlePromote} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="prom-date" className="text-sm font-medium">
              Scheduled Date
            </label>
            <Input
              id="prom-date"
              type="date"
              required
              value={promoteDate}
              onChange={(e) => setPromoteDate(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="prom-goal" className="text-sm font-medium">
              Linked Yearly Goal
            </label>
            <Select
              id="prom-goal"
              value={promoteGoalId}
              onChange={(e) => {
                setPromoteGoalId(e.target.value);
                const found = activeGoals.find((g) => g.goal.id === e.target.value);
                if (found) setPromoteCategory(found.goal.category);
              }}
            >
              <option value="">None</option>
              {activeGoals.map(({ goal }) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="prom-cat" className="text-sm font-medium">
                Category
              </label>
              <Select
                id="prom-cat"
                value={promoteCategory}
                onChange={(e) => setPromoteCategory(e.target.value as GoalCategory)}
              >
                {GOAL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {GOAL_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="prom-prio" className="text-sm font-medium">
                Priority
              </label>
              <Select
                id="prom-prio"
                value={promotePriority}
                onChange={(e) => setPromotePriority(e.target.value as Priority)}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPromoteTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={promoting}>
              {promoting ? 'Promoting...' : 'Promote Task'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
