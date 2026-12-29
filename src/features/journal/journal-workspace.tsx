'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  BookOpen,
  Calendar,
  Download,
  History,
  KeyRound,
  List as ListIcon,
  Lock,
  Plus,
  Search,
  Shield,
  Tag,
  Unlock,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { TiptapEditor } from '@/features/journal/tiptap-editor';
import type { DecryptedJournalEntry } from '@/lib/services/journal-service';

const MOODS = [
  { value: 1, emoji: '😫', label: 'Rough' },
  { value: 2, emoji: '😕', label: 'Low' },
  { value: 3, emoji: '😐', label: 'Steady' },
  { value: 4, emoji: '🙂', label: 'Good' },
  { value: 5, emoji: '😄', label: 'Great' },
];

const EMPTY_DOC: Record<string, unknown> = { type: 'doc', content: [{ type: 'paragraph' }] };

interface JournalWorkspaceProps {
  initialLocked: boolean;
  hasPinLock: boolean;
  encryptionEnabled: boolean;
  todayDate: string;
  initialData?: {
    date: string;
    entry: DecryptedJournalEntry | null;
    entries: DecryptedJournalEntry[];
    onThisDay: DecryptedJournalEntry[];
    allTags: string[];
    linkedReview: {
      stats: {
        completionPercent: number;
        doneCount: number;
        partialCount: number;
        missedCount: number;
      };
      reflectionAnswers: Record<string, string>;
      tasksSummary: { title: string; status: string; goalTitle: string | null }[];
    };
  };
}

export function JournalWorkspace({
  initialLocked,
  hasPinLock: initHasPin,
  encryptionEnabled: initEncrypted,
  todayDate,
  initialData,
}: JournalWorkspaceProps) {
  const router = useRouter();
  const [locked, setLocked] = useState(initialLocked);
  const [hasPinLock, setHasPinLock] = useState(initHasPin);
  const [encryptionEnabled, setEncryptionEnabled] = useState(initEncrypted);
  const [pinInput, setPinInput] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  const [date, setDate] = useState(initialData?.date ?? todayDate);
  const [contentJson, setContentJson] = useState<Record<string, unknown>>(
    initialData?.entry?.contentJson ?? EMPTY_DOC,
  );
  const [mood, setMood] = useState<number | null>(initialData?.entry?.mood ?? null);
  const [tags, setTags] = useState<string[]>(initialData?.entry?.tags ?? []);
  const [tagDraft, setTagDraft] = useState('');

  const [entries, setEntries] = useState<DecryptedJournalEntry[]>(initialData?.entries ?? []);
  const [onThisDay, setOnThisDay] = useState<DecryptedJournalEntry[]>(initialData?.onThisDay ?? []);
  const [allTags, setAllTags] = useState<string[]>(initialData?.allTags ?? []);
  const [linkedReview, setLinkedReview] = useState(initialData?.linkedReview ?? null);

  const [browseMode, setBrowseMode] = useState<'list' | 'calendar'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [moodFilter, setMoodFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');

  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipNextAutosave = useRef(true);

  // PIN Security dialog
  const [pinDialogOpen, setPinDialogOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [encryptAtRest, setEncryptAtRest] = useState(initEncrypted);
  const [savingPin, setSavingPin] = useState(false);

  async function fetchJournal(
    targetDate = date,
    q = searchQuery,
    m = moodFilter,
    t = tagFilter,
  ) {
    const params = new URLSearchParams({ date: targetDate });
    if (q.trim()) params.set('q', q.trim());
    if (m) params.set('mood', m);
    if (t) params.set('tag', t);

    const res = await fetch(`/api/journal?${params.toString()}`);
    if (res.status === 423) {
      setLocked(true);
      return;
    }
    if (!res.ok) return;
    const json = await res.json();
    setLocked(false);
    setHasPinLock(Boolean(json.hasPinLock));
    setEncryptionEnabled(Boolean(json.encryptionEnabled));
    setDate(json.date);
    skipNextAutosave.current = true;
    setContentJson(json.entry?.contentJson ?? EMPTY_DOC);
    setMood(json.entry?.mood ?? null);
    setTags(json.entry?.tags ?? []);
    setEntries(json.entries ?? []);
    setOnThisDay(json.onThisDay ?? []);
    setAllTags(json.allTags ?? []);
    setLinkedReview(json.linkedReview ?? null);
    setSaveState('idle');
  }

  async function saveEntryNow(
    nextDate: string,
    nextJson: Record<string, unknown>,
    nextMood: number | null,
    nextTags: string[],
  ) {
    setSaveState('saving');
    const res = await fetch('/api/journal', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: nextDate,
        contentJson: nextJson,
        mood: nextMood,
        tags: nextTags,
      }),
    });
    if (res.status === 423) {
      setLocked(true);
      setSaveState('idle');
      return;
    }
    if (res.ok) {
      setSaveState('saved');
      const params = new URLSearchParams({ date: nextDate });
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (moodFilter) params.set('mood', moodFilter);
      if (tagFilter) params.set('tag', tagFilter);
      const listRes = await fetch(`/api/journal?${params.toString()}`);
      if (listRes.ok) {
        const listJson = await listRes.json();
        setEntries(listJson.entries ?? []);
        setAllTags(listJson.allTags ?? []);
      }
    } else {
      setSaveState('idle');
    }
  }

  useEffect(() => {
    if (locked) return;
    if (skipNextAutosave.current) {
      skipNextAutosave.current = false;
      return;
    }
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = setTimeout(() => {
      void saveEntryNow(date, contentJson, mood, tags);
    }, 800);
    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentJson, mood, tags]);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setUnlocking(true);
    try {
      const res = await fetch('/api/journal/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? 'Incorrect PIN');
        return;
      }
      setPinInput('');
      toast.success('Diary unlocked');
      await fetchJournal(date);
    } finally {
      setUnlocking(false);
    }
  }

  async function handleLockNow() {
    await fetch('/api/journal/lock', { method: 'POST' });
    setLocked(true);
    toast.success('Diary locked');
  }

  async function handleSavePinSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingPin(true);
    try {
      const res = await fetch('/api/journal/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPin: hasPinLock ? currentPin : undefined,
          newPin: newPin.trim() ? newPin.trim() : null,
          encryptAtRest: newPin.trim() ? encryptAtRest : false,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? 'Could not update PIN');
        return;
      }
      setHasPinLock(json.hasPinLock);
      setEncryptionEnabled(json.encryptionEnabled);
      setCurrentPin('');
      setNewPin('');
      setPinDialogOpen(false);
      toast.success(json.hasPinLock ? 'Diary lock updated' : 'Diary lock removed');
      router.refresh();
    } finally {
      setSavingPin(false);
    }
  }

  function addTag() {
    const clean = tagDraft.trim().toLowerCase();
    if (!clean || tags.includes(clean)) {
      setTagDraft('');
      return;
    }
    setTags((prev) => [...prev, clean]);
    setTagDraft('');
  }

  if (locked) {
    return (
      <div className="max-w-md mx-auto py-12">
        <Card className="p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-semibold">Diary is Locked</h1>
              <p className="text-xs text-muted-foreground">
                Enter your PIN or passphrase to view and edit your private journal.
              </p>
            </div>
          </div>

          <form onSubmit={handleUnlock} className="space-y-4">
            <Input
              type="password"
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Enter diary PIN..."
            />
            <Button type="submit" className="w-full" disabled={unlocking}>
              <Unlock className="h-4 w-4" aria-hidden="true" />
              <span>{unlocking ? 'Unlocking...' : 'Unlock Diary'}</span>
            </Button>
          </form>
        </Card>
      </div>
    );
  }

  const entryDatesMap = new Map(entries.map((e) => [e.date, e]));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-primary" aria-hidden="true" />
            <span>Diary & Journal</span>
          </h1>
          <p className="text-sm text-muted-foreground">
            One private rich-text entry per day, synced with your daily review.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a href="/api/journal/export?format=markdown">
            <Button variant="outline" size="sm">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export MD</span>
            </Button>
          </a>
          <a href="/api/journal/export?format=json">
            <Button variant="outline" size="sm">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export JSON</span>
            </Button>
          </a>
          <Button variant="outline" size="sm" onClick={() => setPinDialogOpen(true)}>
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{hasPinLock ? 'PIN & Encryption' : 'Set Diary PIN'}</span>
          </Button>
          {hasPinLock && (
            <Button variant="secondary" size="sm" onClick={handleLockNow}>
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Lock</span>
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left/Main Editor Column */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  aria-label="Journal entry date"
                  value={date}
                  onChange={(e) => void fetchJournal(e.target.value)}
                  className="w-40"
                />
                {encryptionEnabled && (
                  <Badge variant="default">
                    <Shield className="h-3 w-3" aria-hidden="true" />
                    <span>Encrypted</span>
                  </Badge>
                )}
              </div>

              <span className="text-xs text-muted-foreground" aria-live="polite">
                {saveState === 'saving'
                  ? 'Saving...'
                  : saveState === 'saved'
                    ? 'Saved'
                    : 'Autosave ready'}
              </span>
            </div>

            {/* Mood Selector */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-muted-foreground mr-1">Mood:</span>
                {MOODS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setMood(mood === m.value ? null : m.value)}
                    title={m.label}
                    className={`rounded-xl px-2.5 py-1.5 text-sm border transition-colors cursor-pointer ${
                      mood === m.value
                        ? 'border-primary bg-accent text-accent-foreground'
                        : 'border-border bg-background hover:bg-muted'
                    }`}
                  >
                    <span className="mr-1">{m.emoji}</span>
                    <span className="text-xs hidden sm:inline">{m.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Tiptap Editor */}
            <TiptapEditor content={contentJson} onChange={setContentJson} />

            {/* Tags */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {tags.map((t) => (
                  <Badge key={t} variant="secondary" className="gap-1">
                    <Tag className="h-3 w-3" aria-hidden="true" />
                    <span>{t}</span>
                    <button
                      type="button"
                      onClick={() => setTags((prev) => prev.filter((x) => x !== t))}
                      aria-label={`Remove tag ${t}`}
                      className="hover:text-destructive cursor-pointer"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </Badge>
                ))}
              </div>
              <div className="flex gap-2">
                <Input
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  placeholder="Add a tag (e.g., gratitude, clarity, work)..."
                  className="max-w-xs"
                />
                <Button size="sm" variant="outline" onClick={addTag}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Tag</span>
                </Button>
              </div>
            </div>
          </Card>

          {/* Linked Day Review */}
          {linkedReview && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Linked Review for {date}</CardTitle>
                <CardDescription>
                  {linkedReview.stats.completionPercent}% completion ·{' '}
                  {linkedReview.stats.doneCount} done, {linkedReview.stats.partialCount} partial,{' '}
                  {linkedReview.stats.missedCount} missed
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {linkedReview.tasksSummary.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {linkedReview.tasksSummary.map((t, idx) => (
                      <Badge
                        key={idx}
                        variant={
                          t.status === 'done'
                            ? 'success'
                            : t.status === 'missed'
                              ? 'danger'
                              : 'outline'
                        }
                      >
                        {t.title} ({t.status})
                      </Badge>
                    ))}
                  </div>
                )}
                {(linkedReview.reflectionAnswers.whatWentWell ||
                  linkedReview.reflectionAnswers.whatToImprove) && (
                  <div className="rounded-xl bg-muted/40 p-3 text-xs space-y-1">
                    {linkedReview.reflectionAnswers.whatWentWell && (
                      <p>
                        <strong>Went well:</strong> {linkedReview.reflectionAnswers.whatWentWell}
                      </p>
                    )}
                    {linkedReview.reflectionAnswers.whatToImprove && (
                      <p>
                        <strong>Improve:</strong> {linkedReview.reflectionAnswers.whatToImprove}
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right Column: Search, Browse & On This Day */}
        <div className="space-y-4">
          {/* On This Day */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <History className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>On This Day</span>
              </CardTitle>
              <CardDescription>Memories from previous months and years.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {onThisDay.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No past entries on this day of the month yet.
                </p>
              ) : (
                onThisDay.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => void fetchJournal(e.date)}
                    className="w-full text-left rounded-xl border border-border p-2.5 hover:bg-muted/50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{e.date}</span>
                      {e.mood && <span>{MOODS.find((m) => m.value === e.mood)?.emoji}</span>}
                    </div>
                    <p className="text-xs text-muted-foreground line-clamp-2 mt-1">
                      {e.contentText || 'Encrypted entry'}
                    </p>
                  </button>
                ))
              )}
            </CardContent>
          </Card>

          {/* Search & Browse */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Browse Entries</CardTitle>
                <div className="inline-flex rounded-lg border border-border p-0.5">
                  <button
                    type="button"
                    onClick={() => setBrowseMode('list')}
                    aria-label="List view"
                    className={`p-1.5 rounded-md cursor-pointer ${
                      browseMode === 'list' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                    }`}
                  >
                    <ListIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setBrowseMode('calendar')}
                    aria-label="Calendar view"
                    className={`p-1.5 rounded-md cursor-pointer ${
                      browseMode === 'calendar'
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground'
                    }`}
                  >
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="relative">
                <Search
                  className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-3"
                  aria-hidden="true"
                />
                <Input
                  value={searchQuery}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSearchQuery(next);
                    void fetchJournal(date, next, moodFilter, tagFilter);
                  }}
                  placeholder="Search entries..."
                  className="pl-8"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Select
                  aria-label="Filter by mood"
                  value={moodFilter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setMoodFilter(next);
                    void fetchJournal(date, searchQuery, next, tagFilter);
                  }}
                >
                  <option value="">All moods</option>
                  {MOODS.map((m) => (
                    <option key={m.value} value={String(m.value)}>
                      {m.emoji} {m.label}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Filter by tag"
                  value={tagFilter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setTagFilter(next);
                    void fetchJournal(date, searchQuery, moodFilter, next);
                  }}
                >
                  <option value="">All tags</option>
                  {allTags.map((t) => (
                    <option key={t} value={t}>
                      #{t}
                    </option>
                  ))}
                </Select>
              </div>

              {browseMode === 'list' ? (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {entries.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-4">
                      No matching journal entries.
                    </p>
                  ) : (
                    entries.map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => void fetchJournal(e.date)}
                        className={`w-full text-left rounded-xl border p-2.5 transition-colors cursor-pointer ${
                          e.date === date ? 'border-primary bg-accent/40' : 'border-border hover:bg-muted/40'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>{e.date}</span>
                          {e.mood && <span>{MOODS.find((m) => m.value === e.mood)?.emoji}</span>}
                        </div>
                        <p className="text-xs text-muted-foreground line-clamp-2 mt-1">
                          {e.contentText || 'Empty entry'}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-7 gap-1 text-center text-[11px]">
                  {Array.from({ length: 31 }, (_, i) => {
                    const dayStr = `${date.slice(0, 8)}${String(i + 1).padStart(2, '0')}`;
                    const hasEntry = entryDatesMap.has(dayStr);
                    return (
                      <button
                        key={dayStr}
                        type="button"
                        onClick={() => void fetchJournal(dayStr)}
                        className={`rounded-lg py-1.5 cursor-pointer border ${
                          dayStr === date
                            ? 'border-primary bg-primary text-primary-foreground font-semibold'
                            : hasEntry
                              ? 'border-emerald-500/40 bg-emerald-500/15 font-medium'
                              : 'border-border text-muted-foreground hover:bg-muted'
                        }`}
                      >
                        {i + 1}
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* PIN & Encryption Dialog */}
      <Dialog
        open={pinDialogOpen}
        onClose={() => setPinDialogOpen(false)}
        title="Diary Lock & Encryption"
        description="Your PIN is stored only as an scrypt hash. Optional encryption seals diary content with AES-256-GCM at rest."
      >
        <form onSubmit={handleSavePinSettings} className="space-y-4">
          {hasPinLock && (
            <div className="space-y-1.5">
              <label htmlFor="pin-curr" className="text-sm font-medium">
                Current PIN
              </label>
              <Input
                id="pin-curr"
                type="password"
                required
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value)}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="pin-new" className="text-sm font-medium">
              {hasPinLock ? 'New PIN (leave blank to remove lock)' : 'Set PIN (min 4 chars)'}
            </label>
            <Input
              id="pin-new"
              type="password"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="4+ characters"
            />
          </div>

          {newPin.trim().length > 0 && (
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={encryptAtRest}
                onChange={(e) => setEncryptAtRest(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              <span>Encrypt journal content at rest (AES-256-GCM)</span>
            </label>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPinDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={savingPin}>
              {savingPin ? 'Updating...' : 'Save Security Settings'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
