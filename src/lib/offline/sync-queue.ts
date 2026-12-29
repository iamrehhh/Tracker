export interface QueuedMutation {
  id: string;
  url: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: string;
  createdAt: number;
}

const QUEUE_KEY = 'aim_offline_queue_v1';

export function getOfflineQueue(): QueuedMutation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineMutation(
  item: Omit<QueuedMutation, 'id' | 'createdAt'>,
): QueuedMutation[] {
  const queue = getOfflineQueue();
  const next: QueuedMutation[] = [
    ...queue,
    {
      ...item,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: Date.now(),
    },
  ];
  localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent('aim:offline-queue-changed'));
  return next;
}

export async function flushOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  if (typeof window === 'undefined' || !navigator.onLine) {
    return { synced: 0, remaining: getOfflineQueue().length };
  }

  const queue = getOfflineQueue();
  if (queue.length === 0) return { synced: 0, remaining: 0 };

  let synced = 0;
  const remaining: QueuedMutation[] = [];

  for (let i = 0; i < queue.length; i += 1) {
    const item = queue[i];
    try {
      const res = await fetch(item.url, {
        method: item.method,
        headers: item.body ? { 'Content-Type': 'application/json' } : undefined,
        body: item.body,
      });
      if (res.ok || (res.status >= 400 && res.status < 500)) {
        synced += 1;
      } else {
        remaining.push(item);
      }
    } catch {
      remaining.push(...queue.slice(i));
      break;
    }
  }

  localStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
  window.dispatchEvent(new CustomEvent('aim:offline-queue-changed'));
  return { synced, remaining: remaining.length };
}
