import { useCallback, useEffect, useRef, useState } from 'react';
import type { WorkspaceData } from '@/types';
import { toast } from '@/components/ui/toaster';

export interface Project {
  name: string;
  data: WorkspaceData;
}

export function useProject(id: string, initial: Project) {
  const [project, setProject] = useState(initial);
  const current = useRef(initial);
  const saved = useRef(initial);
  const active = useRef<Promise<boolean> | null>(null);
  const [status, setStatus] = useState<'saved' | 'saving' | 'edited' | 'error'>('saved');
  const past = useRef<Project[]>([]);
  const future = useRef<Project[]>([]);
  const group = useRef({ key: '', time: 0 });

  const change = useCallback((value: Project, key = '') => {
    const now = Date.now();
    if (key !== 'runtime') {
      if (!key || key !== group.current.key || now - group.current.time > 750) {
        past.current = [...past.current.slice(-39), current.current];
      }
      future.current = [];
      group.current = { key, time: now };
    }
    current.current = value;
    setProject(value);
    setStatus('edited');
  }, []);

  const travel = useCallback(
    (redo: boolean) => {
      const [src, dest] = redo ? [future, past] : [past, future];
      const value = src.current.pop();
      if (!value) return;
      dest.current.push(current.current);
      group.current.key = '';
      change(value, 'runtime');
    },
    [change]
  );

  const save = useCallback(() => {
    if (active.current) return active.current;
    if (saved.current === current.current) {
      setStatus('saved');
      return Promise.resolve(true);
    }
    setStatus('saving');
    // Only one PATCH may be in flight. Drain edits made during the request before leaving.
    active.current = (async () => {
      try {
        while (saved.current !== current.current) {
          const snapshot = current.current;
          const res = await fetch('/api/workspaces/' + id, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(snapshot),
          });
          if (!res.ok) throw new Error((await res.json()).error);
          saved.current = snapshot;
        }
        setStatus('saved');
        return true;
      } catch {
        setStatus('error');
        toast({
          title: '\u4fdd\u5b58\u5931\u8d25\uff0c\u8bf7\u68c0\u67e5\u7f51\u7edc\u540e\u91cd\u65b0\u4fdd\u5b58',
        });
        return false;
      } finally {
        active.current = null;
      }
    })();
    return active.current;
  }, [id]);

  useEffect(() => {
    if (status !== 'edited') return;
    const timer = setTimeout(save, 850);
    return () => clearTimeout(timer);
  }, [project, status, save]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (current.current === saved.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  useEffect(
    () => () => {
      if (saved.current !== current.current && !active.current) void save();
    },
    [save]
  );

  function checkpoint() {
    past.current = [];
    future.current = [];
    group.current.key = '';
  }
  return {
    project,
    current,
    change,
    save,
    status,
    travel,
    checkpoint,
    canUndo: !!past.current.length,
    canRedo: !!future.current.length,
  };
}
