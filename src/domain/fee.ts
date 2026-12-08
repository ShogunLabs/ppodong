import { ASSETS, type Asset } from './asset';
import { parseAddress, type Address } from './bill';

export type FeeConfig = { address: Address; bps: number };

/** The service fee one Payment will carry. It is paid on top of the Share. */
export type ServiceFee = FeeConfig & { amount: bigint };

export type FeeFacts = {
  asset: Asset;
  shareAmount: bigint;
  /** null before a wallet is connected. */
  payer: string | null;
  /** SOL only: what the fee address holds now. */
  feeLamports: bigint;
  rentExemptMinimum: bigint;
  /** Token assets only: whether the fee owner's associated token account exists. */
  feeTokenAccountExists: boolean;
  /** What the payer can send of the asset. null before a wallet is connected. */
  payerSpendable: bigint | null;
};

export const MAX_FEE_BPS = 100;

/** Build config only. Anything short of a valid address and 1..100 basis points means no fee. */
export function parseFeeConfig(address: unknown, bps: unknown): FeeConfig | null {
  if (typeof address !== 'string' || typeof bps !== 'string' || !/^[0-9]+$/.test(bps)) return null;
  const parsed = parseAddress(address.trim());
  const points = Number(bps);
  return parsed && points >= 1 && points <= MAX_FEE_BPS ? { address: parsed, bps: points } : null;
}

/** Floored to `step`, so the fee never shows sub-cent amounts and never exceeds the rate. */
export const feeAmount = (units: bigint, bps: number, step: bigint = 1n): bigint =>
  ((units * BigInt(bps)) / 10_000n / step) * step;

/** null whenever adding the fee could make the Payment fail, or there is nothing to charge. */
export function decideFee(config: FeeConfig, facts: FeeFacts): ServiceFee | null {
  const amount = feeAmount(facts.shareAmount, config.bps, ASSETS[facts.asset].step);
  if (amount === 0n || facts.payer === config.address) return null;
  if (facts.payerSpendable !== null && facts.payerSpendable < facts.shareAmount + amount) return null;
  const receivable =
    facts.asset === 'SOL' ? facts.feeLamports + amount >= facts.rentExemptMinimum : facts.feeTokenAccountExists;
  return receivable ? { ...config, amount } : null;
}
