import { useCallback, useEffect, useRef, useState } from 'react';
import { memoFor, type Bill } from '../domain/bill';
import type { ShareStatus } from '../domain/status';
import { scan } from './chain';
import { pendingStore } from './storage';

const EVERY_MS = 10_000;
const MAX_BACKOFF_MS = 60_000;

/**
 * The board's view of the chain. Scans unsettled Shares one at a time, pauses while the tab
 * is hidden, backs off while the RPC is failing and stops once everything is settled.
 */
export function useStatuses(bill: Bill) {
  const [statuses, setStatuses] = useState<ReadonlyMap<string, ShareStatus>>(new Map());
  const wake = useRef<() => void>(() => {});

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let busy = false;
    let delay = EVERY_MS;
    const settled = new Set<string>();

    const round = async () => {
      if (busy || stopped) return;
      clearTimeout(timer);
      busy = true;
      let failed = false;
      for (const share of bill.shares) {
        if (settled.has(share.reference)) continue;
        // After one failure the rest of the round is unknown, not unpaid, and not asked for.
        const status: ShareStatus = failed ? { kind: 'error', message: 'RPC unavailable' } : await scan(bill, share);
        if (stopped) return;
        failed ||= status.kind === 'error';
        if (status.kind === 'settled') {
          settled.add(share.reference);
          pendingStore(memoFor(bill, share)).clear();
        }
        setStatuses((previous) => new Map(previous).set(share.reference, status));
      }
      busy = false;
      if (settled.size === bill.shares.length) return;
      delay = failed ? Math.min(delay * 2, MAX_BACKOFF_MS) : EVERY_MS;
      if (!document.hidden) timer = setTimeout(round, delay);
    };

    const onVisibility = () => {
      if (document.hidden) clearTimeout(timer);
      else void round();
    };
    wake.current = () => void round();
    document.addEventListener('visibilitychange', onVisibility);
    void round();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [bill]);

  const refresh = useCallback(() => wake.current(), []);
  return { statuses, refresh };
}
