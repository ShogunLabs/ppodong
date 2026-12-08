import { describe, expect, test } from 'bun:test';
import { formatAmount, formatGrouped, parseAmount } from './money';

describe('parseAmount', () => {
  test('reads whole and fractional text as exact base units', () => {
    expect(parseAmount('12', 6)).toEqual({ ok: true, value: 12_000_000n });
    expect(parseAmount('12.5', 6)).toEqual({ ok: true, value: 12_500_000n });
    expect(parseAmount('0.000001', 6)).toEqual({ ok: true, value: 1n });
    expect(parseAmount('0.1', 9)).toEqual({ ok: true, value: 100_000_000n });
    expect(parseAmount('  3.30 ', 9)).toEqual({ ok: true, value: 3_300_000_000n });
  });

  test('never goes through floats', () => {
    // 0.1 + 0.2 style errors and long mantissas must stay exact.
    expect(parseAmount('0.3', 9)).toEqual({ ok: true, value: 300_000_000n });
    expect(parseAmount('9007199254.740993', 6)).toEqual({ ok: true, value: 9_007_199_254_740_993n });
  });

  test('rejects text that is not a plain decimal', () => {
    for (const bad of ['', ' ', '-1', '+1', '1e3', '.5', '5.', '1,000', '1.2.3', 'abc', '0x10', '١٢']) {
      expect(parseAmount(bad, 6).ok).toBe(false);
    }
  });

  test('rejects more decimals than the asset has', () => {
    expect(parseAmount('0.0000001', 6)).toEqual({ ok: false, error: 'precision' });
  });

  test('rejects amounts above u64', () => {
    expect(parseAmount('18446744073709.551615', 6)).toEqual({ ok: true, value: 18_446_744_073_709_551_615n });
    expect(parseAmount('18446744073709.551616', 6)).toEqual({ ok: false, error: 'range' });
  });
});

describe('formatAmount', () => {
  test('prints base units as plain decimal text without trailing zeros', () => {
    expect(formatAmount(12_500_000n, 6)).toBe('12.5');
    expect(formatAmount(12_000_000n, 6)).toBe('12');
    expect(formatAmount(1n, 9)).toBe('0.000000001');
    expect(formatAmount(0n, 9)).toBe('0');
  });

  test('round-trips through parseAmount', () => {
    for (const units of [1n, 10n, 999_999n, 1_000_000n, 123_456_789_012n]) {
      expect(parseAmount(formatAmount(units, 6), 6)).toEqual({ ok: true, value: units });
    }
  });
});

describe('formatGrouped', () => {
  test('groups thousands and pads to a minimum of two decimals', () => {
    expect(formatGrouped(1_234_500_000n, 6)).toEqual({ whole: '1,234', fraction: '50' });
    expect(formatGrouped(5n, 6)).toEqual({ whole: '0', fraction: '000005' });
    expect(formatGrouped(7_000_000_000n, 9)).toEqual({ whole: '7', fraction: '00' });
  });
});
