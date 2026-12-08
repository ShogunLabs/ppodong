import { describe, expect, test } from 'bun:test';
import { preflight, type PreflightInput } from './preflight';

const ORGANIZER = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';
const PAYER = 'HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH';

const sol: PreflightInput = {
  asset: 'SOL',
  amount: 10_000_000n,
  serviceFee: 0n,
  payer: PAYER,
  organizer: ORGANIZER,
  payerLamports: 1_000_000_000n,
  payerTokenUnits: null,
  organizerLamports: 0n,
  organizerHasTokenAccount: false,
  rentExemptMinimum: 890_880n,
  tokenAccountRent: 2_039_280n,
  feeLamports: 5_000n,
};

describe('preflight', () => {
  test('passes a payment that will go through', () => {
    expect(preflight(sol)).toBeNull();
  });

  test('stops the Organizer from paying themselves', () => {
    expect(preflight({ ...sol, payer: ORGANIZER })).toEqual({ kind: 'payer-is-organizer' });
  });

  test('stops a SOL payment the wallet cannot cover with fee and rent reserve', () => {
    expect(preflight({ ...sol, payerLamports: 10_895_879n })).toEqual({
      kind: 'insufficient-sol',
      needed: 10_895_880n,
      available: 10_895_879n,
    });
    expect(preflight({ ...sol, payerLamports: 10_895_880n })).toBeNull();
  });

  test('stops a small SOL Share that would leave an unfunded Organizer below the rent minimum', () => {
    expect(preflight({ ...sol, amount: 890_879n })).toEqual({ kind: 'below-rent-minimum', minimum: 890_880n });
    expect(preflight({ ...sol, amount: 890_880n })).toBeNull();
    expect(preflight({ ...sol, amount: 1n, organizerLamports: 2_000_000n })).toBeNull();
  });

  test('a SOL payment must cover the service fee on top of the Share', () => {
    const withFee = { ...sol, serviceFee: 50_000n };
    expect(preflight({ ...withFee, payerLamports: 10_945_879n })).toEqual({
      kind: 'insufficient-sol',
      needed: 10_945_880n,
      available: 10_945_879n,
    });
    expect(preflight({ ...withFee, payerLamports: 10_945_880n })).toBeNull();
  });

  test('a USDC payment must hold the Share plus the service fee', () => {
    const withFee = { ...sol, asset: 'USDC' as const, amount: 5_000_000n, serviceFee: 25_000n };
    expect(preflight({ ...withFee, payerTokenUnits: 5_024_999n })).toEqual({
      kind: 'insufficient-token',
      needed: 5_025_000n,
      available: 5_024_999n,
    });
    expect(preflight({ ...withFee, payerTokenUnits: 5_025_000n })).toBeNull();
  });

  const usdc: PreflightInput = { ...sol, asset: 'USDC', amount: 5_000_000n, payerTokenUnits: 5_000_000n };

  test('stops a USDC payment without enough USDC', () => {
    expect(preflight({ ...usdc, payerTokenUnits: 4_999_999n })).toEqual({
      kind: 'insufficient-token',
      needed: 5_000_000n,
      available: 4_999_999n,
    });
    expect(preflight({ ...usdc, payerTokenUnits: null })).toEqual({
      kind: 'insufficient-token',
      needed: 5_000_000n,
      available: 0n,
    });
  });

  test('a USDC payment also needs SOL for the fee and, if missing, the Organizer token account', () => {
    expect(preflight({ ...usdc, payerLamports: 2_000_000n })).toEqual({
      kind: 'insufficient-sol',
      needed: 2_935_160n,
      available: 2_000_000n,
    });
    expect(preflight({ ...usdc, payerLamports: 2_000_000n, organizerHasTokenAccount: true })).toBeNull();
  });

  test('a tiny USDC Share is fine for an unfunded Organizer', () => {
    expect(preflight({ ...usdc, amount: 1n })).toBeNull();
  });
});
