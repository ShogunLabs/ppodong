import { ASSETS, type Asset } from './asset';
import { createBill, type Bill, type BillError, type Entropy } from './bill';
import { formatAmount, parseAmount, type AmountError } from './money';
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
};

export type Field = 'title' | 'total' | 'organizer' | 'split' | `name-${number}` | `value-${number}`;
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

function readSplit(draft: Draft): Result<{ total: bigint; rule: SplitRule }, DraftError> {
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

function splitFailure(error: SplitError, asset: Asset): Result<never, DraftError> {
  switch (error.kind) {
    case 'zero-share':
      return fail(`value-${error.index}`, 'Every Share must be more than zero.');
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
  return amounts.ok ? amounts : splitFailure(amounts.error, draft.asset);
}

function billFailure(error: BillError, asset: Asset): Result<never, DraftError> {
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
      return splitFailure(error.error, asset);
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
  return bill.ok ? bill : billFailure(bill.error, draft.asset);
}
