import { err, ok, type Result } from './result';

export const MIN_PARTICIPANTS = 1;
export const MAX_PARTICIPANTS = 10;

/**
 * How the total is divided. Exact amounts and percents name each Participant's Share;
 * the Organizer keeps whatever is left. Equal divides by Participants + Organizer.
 */
export type SplitRule =
  | { kind: 'equal' }
  | { kind: 'exact'; amounts: bigint[] }
  | { kind: 'percent'; basisPoints: number[] }
  | { kind: 'itemized'; items: Item[]; tax: bigint; tip: bigint };

/** One line of a receipt. `people` are slots: 0 is the Organizer, 1.. the Participants. */
export type Item = { price: bigint; people: number[] };

export type SplitError =
  | { kind: 'participant-count'; count: number }
  | { kind: 'arity' }
  | { kind: 'exceeds-total'; over: bigint }
  | { kind: 'percent-over'; basisPoints: number }
  | { kind: 'percent-invalid'; index: number }
  | { kind: 'item-price'; index: number }
  | { kind: 'item-people'; index: number }
  | { kind: 'no-items' }
  | { kind: 'total-mismatch' }
  | { kind: 'zero-share'; index: number };

export type SplitAmounts = { organizer: bigint; shares: bigint[] };

/**
 * Largest-remainder allocation of `total` by `weights`. Leftover base units go to the
 * largest remainders; ties go to the earlier slot. The result always sums to `total`.
 */
export function allocate(total: bigint, weights: readonly bigint[]): bigint[] {
  const weightSum = weights.reduce((a, b) => a + b, 0n);
  const base = weights.map((w) => (total * w) / weightSum);
  let leftover = total - base.reduce((a, b) => a + b, 0n);
  const order = weights
    .map((w, index) => ({ index, remainder: (total * w) % weightSum }))
    .sort((a, b) => (a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1));
  for (const { index } of order) {
    if (leftover === 0n) break;
    base[index] = base[index]! + 1n;
    leftover -= 1n;
  }
  return base;
}

/**
 * Slot 0 is the Organizer, so the Organizer absorbs rounding first. Equal and percent
 * Shares are whole multiples of `step` (a cent, for USDC) unless the total is too small.
 */
export function split(
  total: bigint,
  participants: number,
  rule: SplitRule,
  step: bigint = 1n,
): Result<SplitAmounts, SplitError> {
  if (participants < MIN_PARTICIPANTS || participants > MAX_PARTICIPANTS) {
    return err({ kind: 'participant-count', count: participants });
  }
  const amounts = slotAmounts(total, participants, rule, step);
  if (!amounts.ok) return amounts;
  const [organizer, ...shares] = amounts.value;
  const zero = shares.findIndex((s) => s <= 0n);
  if (zero !== -1) return err({ kind: 'zero-share', index: zero });
  return ok({ organizer: organizer!, shares });
}

function slotAmounts(
  total: bigint,
  participants: number,
  rule: SplitRule,
  step: bigint,
): Result<bigint[], SplitError> {
  const unit = total >= step * BigInt(participants + 1) ? step : 1n;
  const rounded = (weights: bigint[]) => {
    const slots = allocate(total / unit, weights).map((n) => n * unit);
    slots[0] = slots[0]! + (total % unit);
    return slots;
  };
  switch (rule.kind) {
    case 'itemized':
      return itemizedAmounts(total, participants, rule, unit);
    case 'equal':
      return ok(rounded(Array.from({ length: participants + 1 }, () => 1n)));
    case 'exact': {
      if (rule.amounts.length !== participants) return err({ kind: 'arity' });
      const covered = rule.amounts.reduce((a, b) => a + b, 0n);
      if (covered > total) return err({ kind: 'exceeds-total', over: covered - total });
      return ok([total - covered, ...rule.amounts]);
    }
    case 'percent': {
      if (rule.basisPoints.length !== participants) return err({ kind: 'arity' });
      const bad = rule.basisPoints.findIndex((bp) => !Number.isInteger(bp) || bp < 0);
      if (bad !== -1) return err({ kind: 'percent-invalid', index: bad });
      const covered = rule.basisPoints.reduce((a, b) => a + b, 0);
      if (covered > 10_000) return err({ kind: 'percent-over', basisPoints: covered });
      return ok(rounded([10_000 - covered, ...rule.basisPoints].map(BigInt)));
    }
  }
}

/**
 * Each item is shared among its people, then tax and tip follow each slot's item subtotal.
 * Participants round down to `unit`, so the Organizer takes what rounding leaves over.
 */
function itemizedAmounts(
  total: bigint,
  participants: number,
  { items, tax, tip }: Extract<SplitRule, { kind: 'itemized' }>,
  unit: bigint,
): Result<bigint[], SplitError> {
  if (items.length === 0) return err({ kind: 'no-items' });
  const subtotals = Array.from({ length: participants + 1 }, () => 0n);
  for (const [index, item] of items.entries()) {
    if (item.price <= 0n) return err({ kind: 'item-price', index });
    // Slot order, so an indivisible base unit goes to the Organizer first.
    const people = [...new Set(item.people)].sort((a, b) => a - b);
    const known = people.every((p) => Number.isInteger(p) && p >= 0 && p <= participants);
    if (people.length === 0 || people.length !== item.people.length || !known) {
      return err({ kind: 'item-people', index });
    }
    allocate(item.price, people.map(() => 1n)).forEach((part, i) => {
      subtotals[people[i]!] = subtotals[people[i]!]! + part;
    });
  }
  if (subtotals.reduce((a, b) => a + b, tax + tip) !== total) return err({ kind: 'total-mismatch' });

  const charges = allocate(tax + tip, subtotals);
  const shares = subtotals.slice(1).map((subtotal, i) => ((subtotal + charges[i + 1]!) / unit) * unit);
  return ok([shares.reduce((rest, share) => rest - share, total), ...shares]);
}
