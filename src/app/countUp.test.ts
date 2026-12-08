import { describe, expect, test } from 'bun:test';
import { countUpValue } from './countUp';

describe('countUpValue', () => {
  test('with reduced motion it jumps straight to the final value', () => {
    expect(countUpValue(0n, 42_130_000n, 0, 600, true)).toBe(42_130_000n);
  });

  test('starts at the old value and eases toward the new one', () => {
    expect(countUpValue(100n, 1_100n, 0, 600, false)).toBe(100n);
    expect(countUpValue(100n, 1_100n, 300, 600, false)).toBe(975n);
    expect(countUpValue(100n, 1_100n, -5, 600, false)).toBe(100n);
  });

  test('ends on the exact value, even past what a float can hold', () => {
    expect(countUpValue(0n, 18_446_744_073_709_551_615n, 600, 600, false)).toBe(18_446_744_073_709_551_615n);
    expect(countUpValue(0n, 18_446_744_073_709_551_615n, 9_000, 600, false)).toBe(18_446_744_073_709_551_615n);
    expect(countUpValue(0n, 18_446_744_073_709_551_615n, 300, 600, false)).toBe(16_140_901_064_495_857_663n);
  });
});
