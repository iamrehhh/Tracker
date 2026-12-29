'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

export function GlobalQuickAdd() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
        return;
      }

      if (!isTyping && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'q') {
        e.preventDefault();
        setOpen(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setSaving(true);
    try {
      const res = await fetch('/api/inbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text.trim(),
          dueDate: dueDate || null,
        }),
      });
      if (!res.ok) {
        toast.error('Failed to capture quick to-do');
        return;
      }
      setText('');
      setDueDate('');
      setOpen(false);
      toast.success('Added to Inbox');
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title="Quick Capture to Inbox"
      description="Shortcut: Q or Cmd/Ctrl+K from anywhere."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="gqa-text" className="text-sm font-medium">
            What needs to be captured?
          </label>
          <Input
            id="gqa-text"
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Buy groceries, call dentist, research flights..."
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="gqa-date" className="text-sm font-medium">
            Optional due date
          </label>
          <Input
            id="gqa-date"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            <Inbox className="h-4 w-4" aria-hidden="true" />
            <span>{saving ? 'Saving...' : 'Add to Inbox'}</span>
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
