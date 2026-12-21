import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { errorText } from './api';

/** fn ni darhol va har ms da chaqiradi; ilova fonda bo'lsa to'xtaydi, qaytganda darhol yangilaydi. */
export function usePoll(fn: () => void | Promise<unknown>, ms: number, enabled = true) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    if (!enabled) return undefined;
    const run = () => { void ref.current(); };
    run();
    const t = setInterval(() => { if (AppState.currentState !== 'background') run(); }, ms);
    const s = AppState.addEventListener('change', v => { if (v === 'active') run(); });
    return () => { clearInterval(t); s.remove(); };
  }, [ms, enabled]);
}
/** Ma'lumot yuklash: data, xato, yangilash. deps o'zgarsa qayta yuklanadi; eskirgan javob e'tiborga olinmaydi. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState(''), [loading, setLoading] = useState(true);
  const ref = useRef(fn); ref.current = fn;
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const n = ++seq.current;
    setLoading(true);
    try { const d = await ref.current(); if (n === seq.current) { setData(d); setError(''); } }
    catch (e) { if (n === seq.current) setError(errorText(e)); }
    finally { if (n === seq.current) setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, setData, error, loading, reload };
}
