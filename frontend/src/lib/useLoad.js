/**
 * useLoad(fn, deps): runs an API call and keeps { data, error, loading }.
 * reload() runs it again (e.g. after a change); stale answers are ignored.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export function useLoad(fn, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const run = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(fn, deps);
  const reload = useCallback(() => {
    const id = ++run.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    return load()
      .then((r) => id === run.current && setState({ data: r.data, error: null, loading: false }))
      .catch((error) => id === run.current && setState((s) => ({ data: s.data, error, loading: false })));
  }, [load]);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}
