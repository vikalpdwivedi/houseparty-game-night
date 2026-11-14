import { useRef, useState } from 'react';
import { newId } from '../game';

/** Runs an async host action, tracking busy/error. Action ids stay stable across retries until success. */
export function useRun() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ids = useRef(new Map<string, string>());
  const run = async (fn: () => Promise<unknown>, idKey?: string) => {
    setBusy(true); setErr(null);
    try { await fn(); if (idKey) ids.current.delete(idKey); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const idFor = (k: string) => { let v = ids.current.get(k); if (!v) ids.current.set(k, v = newId()); return v; };
  return { busy, err, run, idFor };
}
