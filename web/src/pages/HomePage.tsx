import { useEffect, useState } from 'react';
import { api } from '@/api/client';

type Health = { status: 'ok' | 'degraded'; database: 'up' | 'down' };

// Placeholder page: proves web → API → database works. Replace when the first real page lands.
export function HomePage() {
  const [health, setHealth] = useState<Health | 'offline' | null>(null);

  useEffect(() => {
    api<Health>('/health').then(setHealth, () => setHealth('offline'));
  }, []);

  return (
    <div className="max-w-xl rounded-lg border bg-card p-6">
      <h1 className="mb-2 text-xl font-semibold">TeamTrace</h1>
      <p className="text-sm text-muted-foreground">
        API:{' '}
        <span className="font-mono">
          {health === null
            ? '…'
            : health === 'offline'
              ? 'offline'
              : `${health.status} (database ${health.database})`}
        </span>
      </p>
    </div>
  );
}
