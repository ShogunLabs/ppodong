import { describe, expect, test } from 'bun:test';
import type { Address } from './bill';
import { decideFee, feeAmount, parseFeeConfig, type FeeConfig, type FeeFacts } from './fee';

const TREASURY = '4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T' as Address;
const PAYER = 'HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH';

describe('parseFeeConfig', () => {
  test('turns the fee on only with a valid address and 1 to 100 basis points', () => {
    expect(parseFeeConfig(TREASURY, '50')).toEqual({ address: TREASURY, bps: 50 });
    expect(parseFeeConfig(TREASURY, '1')).toEqual({ address: TREASURY, bps: 1 });
    expect(parseFeeConfig(TREASURY, '100')).toEqual({ address: TREASURY, bps: 100 });
  });

  test('leaves the fee off for anything else', () => {
    expect(parseFeeConfig(undefined, undefined)).toBeNull();
    expect(parseFeeConfig(TREASURY, undefined)).toBeNull();
    expect(parseFeeConfig(undefined, '50')).toBeNull();
    expect(parseFeeConfig('not-an-address', '50')).toBeNull();
    for (const bps of ['', '0', '101', '1.5', '-1', '1e1', '0x10', 'abc']) {
      expect(parseFeeConfig(TREASURY, bps)).toBeNull();
    }
  });
});

describe('feeAmount', () => {
  test('rounds down to a whole base unit', () => {
    expect(feeAmount(1_000_000n, 50)).toBe(5_000n);
    expect(feeAmount(199n, 100)).toBe(1n);
    expect(feeAmount(99n, 100)).toBe(0n);
    expect(feeAmount(18_446_744_073_709_551_615n, 100)).toBe(184_467_440_737_095_516n);
  });
});

describe('decideFee', () => {
  const config: FeeConfig = { address: TREASURY, bps: 100 };
  const sol: FeeFacts = {
    asset: 'SOL',
    shareAmount: 10_000_000n,
    payer: PAYER,
    feeLamports: 1_000_000n,
    rentExemptMinimum: 890_880n,
    feeTokenAccountExists: false,
    payerSpendable: null,
  };
  const usdc: FeeFacts = { ...sol, asset: 'USDC', feeLamports: 0n, feeTokenAccountExists: true };

  test('charges the fee on top of the Share', () => {
    expect(decideFee(config, sol)).toEqual({ address: TREASURY, bps: 100, amount: 100_000n });
    expect(decideFee(config, usdc)).toEqual({ address: TREASURY, bps: 100, amount: 100_000n });
    expect(decideFee(config, { ...sol, payer: null })?.amount).toBe(100_000n);
  });

  test('skips a fee that rounds to zero', () => {
    expect(decideFee(config, { ...usdc, shareAmount: 99n })).toBeNull();
  });

  test('skips the fee when the payer is the fee address', () => {
    expect(decideFee(config, { ...sol, payer: TREASURY })).toBeNull();
  });

  test('skips a SOL fee that would leave the fee address below the rent minimum', () => {
    expect(decideFee(config, { ...sol, feeLamports: 0n })).toBeNull();
    expect(decideFee(config, { ...sol, feeLamports: 790_879n })).toBeNull();
    expect(decideFee(config, { ...sol, feeLamports: 790_880n })?.amount).toBe(100_000n);
    expect(decideFee(config, { ...sol, feeLamports: 0n, shareAmount: 90_000_000n })?.amount).toBe(900_000n);
  });

  test('charges only whole steps, so a USDC fee is whole cents', () => {
    // 1% of 17.76 USDC is 0.1776
    expect(decideFee(config, { ...usdc, shareAmount: 17_760_000n })?.amount).toBe(170_000n);
    expect(decideFee(config, { ...usdc, shareAmount: 999_999n })).toBeNull();
  });

  test('skips the fee rather than block a payer who cannot cover it', () => {
    expect(decideFee(config, { ...usdc, payerSpendable: 10_000_000n })).toBeNull();
    expect(decideFee(config, { ...usdc, payerSpendable: 10_099_999n })).toBeNull();
    expect(decideFee(config, { ...usdc, payerSpendable: 10_100_000n })?.amount).toBe(100_000n);
  });

  test('skips a token fee when the fee owner has no token account', () => {
    expect(decideFee(config, { ...usdc, feeTokenAccountExists: false })).toBeNull();
  });
});
