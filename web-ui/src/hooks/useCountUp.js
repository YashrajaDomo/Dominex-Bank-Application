import { useEffect, useRef, useState } from 'react';

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Eases a number towards `target` (ease-out-expo). Jumps straight there when reduced motion is requested. */
export function useCountUp(target, duration = 900) {
  const [value, setValue] = useState(() => (reduced() ? target : 0));
  const from = useRef(value);
  useEffect(() => {
    if (reduced() || !Number.isFinite(target)) {
      setValue(target);
      return undefined;
    }
    const start = performance.now();
    const origin = from.current;
    let raf;
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = t === 1 ? 1 : 1 - 2 ** (-10 * t);
      const v = origin + (target - origin) * eased;
      from.current = v;
      setValue(v);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return value;
}
