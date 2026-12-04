import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Runs an async loader and tracks {data, loading, error}.
 * `reload()` re-runs it; `silent` reloads keep current data visible.
 */
export function useAsync(loader, deps = [], { immediate = true } = {}) {
  const [state, setState] = useState({ data: undefined, loading: immediate, error: null });
  const alive = useRef(true);
  const call = useRef(0);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(
    async ({ silent = false } = {}) => {
      const id = ++call.current;
      if (!silent) setState((s) => ({ ...s, loading: true, error: null }));
      try {
        const data = await loader();
        if (alive.current && id === call.current) setState({ data, loading: false, error: null });
        return data;
      } catch (error) {
        if (alive.current && id === call.current) setState((s) => ({ ...s, loading: false, error }));
        return undefined;
      }
    },
    deps // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    if (immediate) run();
  }, [run, immediate]);

  const setData = useCallback((updater) => {
    setState((s) => ({ ...s, data: typeof updater === 'function' ? updater(s.data) : updater }));
  }, []);

  return { ...state, reload: run, setData };
}

export function useInterval(fn, ms, enabled = true) {
  const saved = useRef(fn);
  saved.current = fn;
  useEffect(() => {
    if (!enabled || !ms) return undefined;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') saved.current();
    }, ms);
    return () => clearInterval(id);
  }, [ms, enabled]);
}
