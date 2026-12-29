'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { CloudOff, RefreshCw } from 'lucide-react';
import { flushOfflineQueue, getOfflineQueue } from '@/lib/offline/sync-queue';

export function OfflineSyncBanner() {
  const router = useRouter();
  const [online, setOnline] = useState(true);
  const [queuedCount, setQueuedCount] = useState(0);

  useEffect(() => {
    const syncState = () => {
      setOnline(navigator.onLine);
      setQueuedCount(getOfflineQueue().length);
    };

    const handleOnline = async () => {
      syncState();
      const { synced } = await flushOfflineQueue();
      if (synced > 0) {
        toast.success(`Synced ${synced} offline change(s)`);
        router.refresh();
      }
      syncState();
    };

    syncState();
    if (navigator.onLine && getOfflineQueue().length > 0) {
      void handleOnline();
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', syncState);
    window.addEventListener('aim:offline-queue-changed', syncState);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', syncState);
      window.removeEventListener('aim:offline-queue-changed', syncState);
    };
  }, [router]);

  if (online && queuedCount === 0) return null;

  return (
    <div
      role="status"
      className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200"
    >
      <div className="flex items-center gap-2">
        <CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {!online
            ? `You are offline. ${queuedCount} change(s) queued and will sync automatically when back online.`
            : `Syncing ${queuedCount} queued change(s)...`}
        </span>
      </div>
      {online && queuedCount > 0 && (
        <button
          type="button"
          onClick={async () => {
            const { synced } = await flushOfflineQueue();
            if (synced > 0) {
              toast.success(`Synced ${synced} change(s)`);
              router.refresh();
            }
          }}
          className="inline-flex items-center gap-1 font-medium underline cursor-pointer"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          <span>Sync now</span>
        </button>
      )}
    </div>
  );
}
