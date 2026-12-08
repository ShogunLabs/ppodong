import { isAsset } from './asset';
import {
  billTotal,
  cleanText,
  isU64Amount,
  NAME_MAX,
  parseAddress,
  parseBillId,
  TITLE_MAX,
  type Bill,
  type Share,
} from './bill';
import { err, ok, type Result } from './result';
import { MAX_PARTICIPANTS, MIN_PARTICIPANTS } from './split';

/**
 * Bill link wire format, version 1: base64url of UTF-8 JSON.
 * { v: 1, id, t: title, a: asset, c: createdAt, o: { n, w, a }, s: [{ n, a, r }] }
 * Amounts are base-unit integers written as decimal strings.
 */
const VERSION = 1;
const MAX_PAYLOAD = 4000;

export type LinkError = { kind: 'malformed' } | { kind: 'unsupported-version' };

export function encodeBill(bill: Bill): string {
  const wire = {
    v: VERSION,
    id: bill.id,
    t: bill.title,
    a: bill.asset,
    c: bill.createdAt,
    o: { n: bill.organizer.name, w: bill.organizer.wallet, a: bill.organizer.amount.toString() },
    s: bill.shares.map((s) => ({ n: s.name, a: s.amount.toString(), r: s.reference })),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(wire));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const billHash = (bill: Bill): string => `#/b/${encodeBill(bill)}`;

const MALFORMED: Result<never, LinkError> = err({ kind: 'malformed' });

export function decodeBill(payload: string): Result<Bill, LinkError> {
  if (payload.length === 0 || payload.length > MAX_PAYLOAD || !/^[A-Za-z0-9_-]+$/.test(payload)) return MALFORMED;
  let wire: unknown;
  try {
    const binary = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    wire = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return MALFORMED;
  }
  if (!isRecord(wire)) return MALFORMED;
  if (wire.v !== VERSION) return typeof wire.v === 'number' ? err({ kind: 'unsupported-version' }) : MALFORMED;
  const bill = parseWire(wire);
  return bill ? ok(bill) : MALFORMED;
}

function parseWire(wire: Record<string, unknown>): Bill | null {
  const id = typeof wire.id === 'string' ? parseBillId(wire.id) : null;
  const title = typeof wire.t === 'string' ? cleanText(wire.t, TITLE_MAX) : null;
  const asset = isAsset(wire.a) ? wire.a : null;
  const createdAt = typeof wire.c === 'number' && Number.isSafeInteger(wire.c) && wire.c >= 0 ? wire.c : null;
  const o = isRecord(wire.o) ? wire.o : null;
  if (!id || !title || !asset || createdAt === null || !o) return null;

  const organizerName = text(o.n);
  const wallet = typeof o.w === 'string' ? parseAddress(o.w) : null;
  const organizerAmount = amount(o.a);
  if (!organizerName || !wallet || organizerAmount === null) return null;

  if (!Array.isArray(wire.s) || wire.s.length < MIN_PARTICIPANTS || wire.s.length > MAX_PARTICIPANTS) return null;
  const shares: Share[] = [];
  const references = new Set<string>([wallet]);
  for (const raw of wire.s) {
    if (!isRecord(raw)) return null;
    const name = text(raw.n);
    const shareAmount = amount(raw.a);
    const reference = typeof raw.r === 'string' ? parseAddress(raw.r) : null;
    if (!name || shareAmount === null || shareAmount === 0n || !reference || references.has(reference)) return null;
    references.add(reference);
    shares.push({ name, amount: shareAmount, reference });
  }

  const bill: Bill = { id, title, asset, createdAt, organizer: { name: organizerName, wallet, amount: organizerAmount }, shares };
  return isU64Amount(billTotal(bill)) ? bill : null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown): string | null => (typeof value === 'string' ? cleanText(value, NAME_MAX) : null);

function amount(value: unknown): bigint | null {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,19})$/.test(value)) return null;
  const units = BigInt(value);
  return isU64Amount(units) ? units : null;
}
