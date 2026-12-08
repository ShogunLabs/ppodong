import type { Bill } from './bill';
import { decodeBill, encodeBill } from './link';

export type Role = 'organizer' | 'participant';
export type HistoryEntry = { bill: Bill; role: Role; at: number };

const MAX_ENTRIES = 50;

/** localStorage is untrusted input: every entry goes back through the Bill link parser. */
export function parseHistory(raw: string | null): HistoryEntry[] {
  let data: unknown;
  try {
    data = JSON.parse(raw ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const entries: HistoryEntry[] = [];
  for (const item of data.slice(0, MAX_ENTRIES)) {
    if (typeof item !== 'object' || item === null) continue;
    const { payload, role, at } = item as Record<string, unknown>;
    if (typeof payload !== 'string' || (role !== 'organizer' && role !== 'participant')) continue;
    if (typeof at !== 'number' || !Number.isFinite(at)) continue;
    const bill = decodeBill(payload);
    if (bill.ok) entries.push({ bill: bill.value, role, at });
  }
  return entries;
}

export function serializeHistory(entries: HistoryEntry[]): string {
  return JSON.stringify(entries.map((e) => ({ payload: encodeBill(e.bill), role: e.role, at: e.at })));
}

/** Moves the Bill to the top. Once the Organizer, always the Organizer. */
export function recordVisit(entries: HistoryEntry[], bill: Bill, role: Role, at: number): HistoryEntry[] {
  const previous = entries.find((e) => e.bill.id === bill.id);
  const kept = previous?.role === 'organizer' ? 'organizer' : role;
  return [{ bill, role: kept, at }, ...entries.filter((e) => e.bill.id !== bill.id)].slice(0, MAX_ENTRIES);
}
