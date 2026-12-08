import { ASSETS, type Asset } from './asset';
import { createBill, type Bill, type BillError, type Entropy } from './bill';
import { formatAmount, parseAmount, U64_MAX, type AmountError } from './money';
import { err, ok, type Result } from './result';
import { split, type SplitAmounts, type SplitError, type SplitRule } from './split';

/** The New bill form exactly as typed. */
export type Draft = {
  title: string;
  asset: Asset;
  total: string;
  organizerName: string;
  rule: SplitRule['kind'];
  participants: Array<{ name: string; value: string }>;
  /** Itemized only. Item names stay on this device. `people` are slots, 0 is the Organizer. */
  items: Array<{ name: string; price: string; people: number[] }>;
  tax: string;
  tip: string;
};

export type Field =
  | 'title'
  | 'total'
  | 'organizer'
  | 'split'
  | 'tax'
  | 'tip'
  | `name-${number}`
  | `value-${number}`
  | `price-${number}`
  | `people-${number}`;
export type DraftError = { field: Field; message: string };

const fail = (field: Field, message: string): Result<never, DraftError> => err({ field, message });

function amountMessage(error: AmountError, decimals: number): string {
  switch (error) {
    case 'empty':
      return 'Enter an amount.';
    case 'format':
      return 'Use digits and a dot, like 42.50.';
    case 'precision':
      return `At most ${decimals} decimal places.`;
    case 'range':
      return 'That amount is too large.';
  }
}

/** What the items, tax and tip typed so far add up to. Unreadable fields count as nothing. */
export function draftTotal(draft: Draft): bigint {
  const { decimals } = ASSETS[draft.asset];
  return [...draft.items.map((i) => i.price), draft.tax, draft.tip].reduce((sum, text) => {
    const amount = parseAmount(text, decimals);
    return amount.ok ? sum + amount.value : sum;
  }, 0n);
}

/** Drops a Participant and renumbers item slots so every item keeps the same people. */
export function removeParticipant<D extends Draft>(draft: D, index: number): D {
  const slot = index + 1;
  return {
    ...draft,
    participants: draft.participants.filter((_, i) => i !== index),
    items: draft.items.map((item) => ({
      ...item,
      people: item.people.filter((p) => p !== slot).map((p) => (p > slot ? p - 1 : p)),
    })),
  };
}

const NO_ITEMS = 'Add at least one item.';

function readItemized(draft: Draft): Result<{ total: bigint; rule: SplitRule }, DraftError> {
  const { decimals } = ASSETS[draft.asset];
  if (draft.items.length === 0) return fail('split', NO_ITEMS);
  const items: Array<{ price: bigint; people: number[] }> = [];
  for (const [i, item] of draft.items.entries()) {
    const price = parseAmount(item.price, decimals);
    if (!price.ok) return fail(`price-${i}`, `Item ${i + 1}: ${amountMessage(price.error, decimals)}`);
    if (price.value === 0n) return fail(`price-${i}`, `Item ${i + 1}: the price must be more than zero.`);
    if (item.people.length === 0) return fail(`people-${i}`, `Item ${i + 1}: pick who had it.`);
    items.push({ price: price.value, people: item.people });
  }
  const charges = { tax: 0n, tip: 0n };
  for (const key of ['tax', 'tip'] as const) {
    if (draft[key].trim() === '') continue;
    const amount = parseAmount(draft[key], decimals);
    if (!amount.ok) return fail(key, amountMessage(amount.error, decimals));
    charges[key] = amount.value;
  }
  const total = draftTotal(draft);
  if (total > U64_MAX) return fail('split', amountMessage('range', decimals));
  return ok({ total, rule: { kind: 'itemized', items, ...charges } });
}

function readSplit(draft: Draft): Result<{ total: bigint; rule: SplitRule }, DraftError> {
  if (draft.rule === 'itemized') return readItemized(draft);
  const { decimals } = ASSETS[draft.asset];
  const total = parseAmount(draft.total, decimals);
  if (!total.ok) return fail('total', amountMessage(total.error, decimals));
  if (total.value === 0n) return fail('total', 'The total must be more than zero.');
  if (draft.rule === 'equal') return ok({ total: total.value, rule: { kind: 'equal' } });

  const places = draft.rule === 'exact' ? decimals : 2;
  const values: bigint[] = [];
  for (const [i, participant] of draft.participants.entries()) {
    const value = parseAmount(participant.value, places);
    if (!value.ok) return fail(`value-${i}`, amountMessage(value.error, places));
    values.push(value.value);
  }
  const rule: SplitRule =
    draft.rule === 'exact' ? { kind: 'exact', amounts: values } : { kind: 'percent', basisPoints: values.map(Number) };
  return ok({ total: total.value, rule });
}

function splitFailure(error: SplitError, draft: Draft): Result<never, DraftError> {
  const { asset } = draft;
  switch (error.kind) {
    case 'zero-share': {
      if (draft.rule !== 'itemized') return fail(`value-${error.index}`, 'Every Share must be more than zero.');
      const name = draft.participants[error.index]?.name.trim() || `Person ${error.index + 1}`;
      return fail(`name-${error.index}`, `${name} owes nothing yet. Give them an item or remove them.`);
    }
    case 'no-items':
      return fail('split', NO_ITEMS);
    case 'item-price':
      return fail(`price-${error.index}`, `Item ${error.index + 1}: the price must be more than zero.`);
    case 'item-people':
      return fail(`people-${error.index}`, `Item ${error.index + 1}: pick who had it.`);
    case 'total-mismatch':
      return fail('split', 'The items, tax and tip do not add up to the total.');
    case 'exceeds-total':
      return fail('split', `Shares are ${formatAmount(error.over, ASSETS[asset].decimals)} ${asset} over the total.`);
    case 'percent-over':
      return fail('split', `Percents add up to ${formatAmount(BigInt(error.basisPoints), 2)}%.`);
    case 'percent-invalid':
      return fail(`value-${error.index}`, 'Enter a percent.');
    case 'participant-count':
    case 'arity':
      return fail('split', 'A Bill needs 1 to 10 Participants.');
  }
}

/** Live amounts for the form, available before names are filled in. */
export function previewSplit(draft: Draft): Result<SplitAmounts, DraftError> {
  const read = readSplit(draft);
  if (!read.ok) return read;
  const amounts = split(read.value.total, draft.participants.length, read.value.rule, ASSETS[draft.asset].step);
  return amounts.ok ? amounts : splitFailure(amounts.error, draft);
}

function billFailure(error: BillError, draft: Draft): Result<never, DraftError> {
  switch (error.kind) {
    case 'title':
      return fail('title', 'Give the Bill a short title.');
    case 'organizer-name':
      return fail('organizer', 'Enter your name.');
    case 'organizer-wallet':
      return fail('split', 'The connected wallet address is not valid.');
    case 'participant-name':
      return fail(`name-${error.index}`, 'Enter a name.');
    case 'duplicate-name':
      return fail(`name-${error.index}`, 'Names must be different.');
    case 'split':
      return splitFailure(error.error, draft);
  }
}

export function billFromDraft(draft: Draft, organizerWallet: string, entropy?: Entropy): Result<Bill, DraftError> {
  const read = readSplit(draft);
  if (!read.ok) return read;
  const bill = createBill(
    {
      title: draft.title,
      asset: draft.asset,
      total: read.value.total,
      organizerName: draft.organizerName,
      organizerWallet,
      participantNames: draft.participants.map((p) => p.name),
      rule: read.value.rule,
    },
    entropy,
  );
  return bill.ok ? bill : billFailure(bill.error, draft);
}
