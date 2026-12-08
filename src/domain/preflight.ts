import type { Asset } from './asset';

/** Everything the chain says about a Payment before the wallet is asked to sign it. */
export type PreflightInput = {
  asset: Asset;
  amount: bigint;
  /** Paid on top of the amount, in the same asset. 0 when there is no fee. */
  serviceFee: bigint;
  payer: string;
  organizer: string;
  payerLamports: bigint;
  /** null when the payer has no token account for the asset. */
  payerTokenUnits: bigint | null;
  organizerLamports: bigint;
  organizerHasTokenAccount: boolean;
  /** Rent-exempt minimum for a 0-byte account; every funded wallet must hold at least this. */
  rentExemptMinimum: bigint;
  tokenAccountRent: bigint;
  feeLamports: bigint;
};

export type PreflightProblem =
  | { kind: 'payer-is-organizer' }
  | { kind: 'insufficient-sol'; needed: bigint; available: bigint }
  | { kind: 'insufficient-token'; needed: bigint; available: bigint }
  | { kind: 'below-rent-minimum'; minimum: bigint };

export function preflight(input: PreflightInput): PreflightProblem | null {
  if (input.payer === input.organizer) return { kind: 'payer-is-organizer' };

  if (input.asset === 'SOL') {
    if (input.organizerLamports + input.amount < input.rentExemptMinimum) {
      return { kind: 'below-rent-minimum', minimum: input.rentExemptMinimum };
    }
    const needed = input.amount + input.serviceFee + input.feeLamports + input.rentExemptMinimum;
    if (input.payerLamports < needed) return { kind: 'insufficient-sol', needed, available: input.payerLamports };
    return null;
  }

  const available = input.payerTokenUnits ?? 0n;
  const owed = input.amount + input.serviceFee;
  if (available < owed) return { kind: 'insufficient-token', needed: owed, available };
  const needed =
    input.feeLamports + input.rentExemptMinimum + (input.organizerHasTokenAccount ? 0n : input.tokenAccountRent);
  if (input.payerLamports < needed) return { kind: 'insufficient-sol', needed, available: input.payerLamports };
  return null;
}
