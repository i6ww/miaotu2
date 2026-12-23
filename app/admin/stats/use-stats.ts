import { useEffect, useState } from 'react';
import { useOverview } from '@/components/admin/sidebar';

export function useStats<T>(query: string) {
  const { revision } = useOverview();
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ query: string; data?: T; error?: boolean }>();

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => {
      controller.abort();
      setResult({ query, error: true });
    }, 25_000);
    setResult(old => old?.error || old?.query !== query ? undefined : old);
    async function load() {
      try {
        const response = await fetch('/api/admin/stats?' + query, { cache: 'no-store', signal });
        if (!response.ok) throw Error('Report unavailable');
        const data = await response.json();
        if (!signal.aborted) setResult({ query, data });
      } catch {
        if (!signal.aborted) setResult({ query, error: true });
      } finally {
        clearTimeout(timer);
      }
    }
    void load();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, revision, retry]);

  return {
    data: result?.query === query ? result.data : undefined,
    error: result?.query === query && result.error,
    retry: () => setRetry(n => n + 1),
  };
}
