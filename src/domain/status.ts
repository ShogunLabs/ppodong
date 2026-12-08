import type { Bill } from './bill';
import type { PreflightProblem } from './preflight';

/** What the chain says about one Share. Derived on every load, never stored. */
export type ShareStatus =
  | { kind: 'checking' }
  | { kind: 'unpaid' }
  | { kind: 'settled'; signature: string; blockTime: number | null }
  | { kind: 'error'; message: string };

/** One payer's attempt to pay one Share from a connected wallet. */
export type PayFlow =
  | { kind: 'idle' }
  | { kind: 'preparing' }
  | { kind: 'blocked'; problem: PreflightProblem | { kind: 'already-settled' } | { kind: 'status-unknown' } }
  | { kind: 'signing' }
  | { kind: 'confirming'; signature: string }
  | { kind: 'settled'; signature: string }
  | { kind: 'rejected' }
  | { kind: 'failed'; message: string }
  /** Sent, but confirmation timed out. The money may still land, so no fresh Pay button. */
  | { kind: 'unconfirmed'; signature: string };

export function progress(bill: Bill, statuses: ReadonlyMap<string, ShareStatus>) {
  const owed = bill.shares.reduce((sum, s) => sum + s.amount, 0n);
  const settled = bill.shares.filter((s) => statuses.get(s.reference)?.kind === 'settled');
  const collected = settled.reduce((sum, s) => sum + s.amount, 0n);
  return { owed, collected, settledCount: settled.length, complete: settled.length === bill.shares.length };
}
