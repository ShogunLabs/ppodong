import bs58 from 'bs58';
import { ASSETS, type Asset } from './asset';
import { U64_MAX } from './money';
import { err, ok, type Result } from './result';
import { split, type SplitError, type SplitRule } from './split';

/** A base58 Solana public key, checked to decode to 32 bytes. */
export type Address = string & { readonly __brand: 'Address' };
export type BillId = string & { readonly __brand: 'BillId' };

export type Share = { name: string; amount: bigint; reference: Address };

export type Bill = {
  id: BillId;
  title: string;
  asset: Asset;
  createdAt: number;
  organizer: { name: string; wallet: Address; amount: bigint };
  shares: Share[];
};

export const TITLE_MAX = 60;
export const NAME_MAX = 32;

export const billTotal = (bill: Bill): bigint => bill.shares.reduce((sum, s) => sum + s.amount, bill.organizer.amount);

export const memoFor = (bill: Bill, share: Share): string => `ppodong:${bill.id}:${share.reference}`;

export function parseAddress(text: string): Address | null {
  try {
    return bs58.decode(text).length === 32 ? (text as Address) : null;
  } catch {
    return null;
  }
}

export function parseBillId(text: string): BillId | null {
  return /^[1-9A-HJ-NP-Za-km-z]{8,16}$/.test(text) ? (text as BillId) : null;
}

/** Trimmed text of 1..max code points with no control characters, or null. */
export function cleanText(text: string, max: number): string | null {
  const trimmed = text.trim();
  const length = [...trimmed].length;
  // eslint-disable-next-line no-control-regex
  return length >= 1 && length <= max && !/[\u0000-\u001f\u007f]/.test(trimmed) ? trimmed : null;
}

export const isU64Amount = (value: bigint): boolean => value >= 0n && value <= U64_MAX;

export type Entropy = { id(): string; reference(): string; now(): number };

const randomBase58 = (bytes: number) => bs58.encode(crypto.getRandomValues(new Uint8Array(bytes)));

export const defaultEntropy: Entropy = {
  id: () => randomBase58(8),
  reference: () => randomBase58(32),
  now: () => Date.now(),
};

export type BillInput = {
  title: string;
  asset: Asset;
  total: bigint;
  organizerName: string;
  organizerWallet: string;
  participantNames: string[];
  rule: SplitRule;
};

export type BillError =
  | { kind: 'title' }
  | { kind: 'organizer-name' }
  | { kind: 'organizer-wallet' }
  | { kind: 'participant-name'; index: number }
  | { kind: 'duplicate-name'; index: number }
  | { kind: 'split'; error: SplitError };

export function createBill(input: BillInput, entropy: Entropy = defaultEntropy): Result<Bill, BillError> {
  const title = cleanText(input.title, TITLE_MAX);
  if (!title) return err({ kind: 'title' });
  const organizerName = cleanText(input.organizerName, NAME_MAX);
  if (!organizerName) return err({ kind: 'organizer-name' });
  const wallet = parseAddress(input.organizerWallet.trim());
  if (!wallet) return err({ kind: 'organizer-wallet' });

  const seen = new Set([organizerName.toLowerCase()]);
  const names: string[] = [];
  for (const [index, raw] of input.participantNames.entries()) {
    const name = cleanText(raw, NAME_MAX);
    if (!name) return err({ kind: 'participant-name', index });
    if (seen.has(name.toLowerCase())) return err({ kind: 'duplicate-name', index });
    seen.add(name.toLowerCase());
    names.push(name);
  }

  const amounts = split(input.total, names.length, input.rule, ASSETS[input.asset].step);
  if (!amounts.ok) return err({ kind: 'split', error: amounts.error });

  return ok({
    id: entropy.id() as BillId,
    title,
    asset: input.asset,
    createdAt: entropy.now(),
    organizer: { name: organizerName, wallet, amount: amounts.value.organizer },
    shares: names.map((name, i) => ({
      name,
      amount: amounts.value.shares[i]!,
      reference: entropy.reference() as Address,
    })),
  });
}
