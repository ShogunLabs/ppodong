import type { Bill } from '../domain/bill';
import { parseHistory, recordVisit, serializeHistory, type HistoryEntry, type Role } from '../domain/history';
import { parsePending, serializePending, type PendingPayment } from '../domain/pending';

/** Holds values in memory when storage is blocked, so the session still works. */
const memory = new Map<string, string | null>();

function read(key: string): string | null {
  if (memory.has(key)) return memory.get(key)!;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    memory.delete(key);
  } catch {
    memory.set(key, value);
  }
}

const HISTORY = 'ppodong:history';

export const loadHistory = (): HistoryEntry[] => parseHistory(read(HISTORY));

export function rememberBill(bill: Bill, role: Role): void {
  write(HISTORY, serializeHistory(recordVisit(loadHistory(), bill, role, Date.now())));
}

export const pendingStore = (memo: string) => ({
  get: (): PendingPayment | null => parsePending(read(`ppodong:pending:${memo}`)),
  set: (payment: PendingPayment) => write(`ppodong:pending:${memo}`, serializePending(payment)),
  clear: () => write(`ppodong:pending:${memo}`, null),
});

/** Remembers that this browser has already celebrated a settled Bill. */
export const celebrationStore = (billId: string) => ({
  seen: (): boolean => read(`ppodong:celebrated:${billId}`) !== null,
  mark: () => write(`ppodong:celebrated:${billId}`, '1'),
});

export const saveTheme = (theme: 'light' | 'dark') => write('ppodong:theme', theme);
