import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

const DURATION_MS = 600;
const ONE = 1_000_000_000n;

/** Cubic ease-out from one amount to another in integer math. Always lands exactly on `to`. */
export function countUpValue(from: bigint, to: bigint, elapsedMs: number, durationMs: number, reduced: boolean): bigint {
  if (reduced || elapsedMs >= durationMs) return to;
  const left = BigInt(1000 - Math.max(0, Math.floor((elapsedMs * 1000) / durationMs)));
  return from + ((to - from) * (ONE - left ** 3n)) / ONE;
}

const query = () => window.matchMedia('(prefers-reduced-motion: reduce)');
const watch = (listener: () => void) => {
  const media = query();
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
};

/** The amount to draw this frame. For sighted display only; announce `target` itself. */
export function useCountUp(target: bigint): bigint {
  const reduced = useSyncExternalStore(watch, () => query().matches);
  const [shown, setShown] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    const from = current.current;
    let start: number | undefined;
    let frame = 0;
    const draw = (value: bigint) => {
      current.current = value;
      setShown(value);
    };
    const tick = (now: number) => {
      start ??= now;
      const value = countUpValue(from, target, now - start, DURATION_MS, false);
      draw(value);
      if (value !== target) frame = requestAnimationFrame(tick);
    };
    if (reduced) draw(target);
    else if (from !== target) frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, reduced]);

  return reduced ? target : shown;
}
