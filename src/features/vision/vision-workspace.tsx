'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Compass, History, RotateCcw, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import type { schema } from '@/lib/db';

type VisionRow = typeof schema.lifeVisions.$inferSelect;

interface VisionWorkspaceProps {
  current: VisionRow | null;
  versions: VisionRow[];
}

export function VisionWorkspace({ current, versions }: VisionWorkspaceProps) {
  const router = useRouter();
  const [text, setText] = useState(current?.text ?? '');
  const [saving, setSaving] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (text.trim().length < 3) {
      toast.error('Please write at least a few words for your life vision.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? 'Failed to save life vision');
        return;
      }
      toast.success(`Saved Life Vision v${json.vision.version}`);
      router.refresh();
    } catch {
      toast.error('Network error while saving vision');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Compass className="h-6 w-6 text-primary" aria-hidden="true" />
            <span>Life Vision</span>
          </h1>
          <p className="text-sm text-muted-foreground">
            Your North Star. Every yearly goal and daily action should trace back here.
          </p>
        </div>
        {current && <Badge>Version {current.version}</Badge>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Current Statement</CardTitle>
            <CardDescription>
              Each edit saves a new immutable version so you can look back on how your priorities evolved.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <Textarea
                rows={10}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Write your long-term vision across health, craft, relationships, finance, and learning..."
                className="text-base leading-relaxed"
              />
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">
                  {current
                    ? `Last updated ${new Date(current.updatedAt).toLocaleDateString()}`
                    : 'No saved version yet'}
                </span>
                <Button type="submit" disabled={saving || text.trim() === (current?.text ?? '').trim()}>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>{saving ? 'Saving...' : 'Save New Version'}</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              <span>Version History</span>
            </CardTitle>
            <CardDescription>Click restore to load a previous draft into the editor.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 max-h-[420px] overflow-y-auto">
            {versions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Save your first vision statement to start tracking versions.
              </p>
            ) : (
              versions.map((v) => (
                <div
                  key={v.id}
                  className="rounded-xl border border-border bg-muted/40 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">
                      v{v.version} {v.isCurrent ? '· Current' : ''}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {new Date(v.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-3 whitespace-pre-line">
                    {v.text}
                  </p>
                  {!v.isCurrent && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setText(v.text)}
                      className="h-7 px-2 text-xs"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>Load into editor</span>
                    </Button>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
