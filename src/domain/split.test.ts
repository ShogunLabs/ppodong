import { describe, expect, test } from 'bun:test';
import { allocate, split } from './split';

describe('allocate', () => {
  test('hands leftover units to the largest remainders', () => {
    expect(allocate(1000n, [3333n, 3333n, 3334n])).toEqual([333n, 333n, 334n]);
  });

  test('breaks remainder ties by position, first slot first', () => {
    expect(allocate(100n, [1n, 1n, 1n])).toEqual([34n, 33n, 33n]);
    expect(allocate(10n, [1n, 1n, 1n, 1n])).toEqual([3n, 3n, 2n, 2n]);
  });

  test('always sums to the total', () => {
    const cases: Array<[bigint, bigint[]]> = [
      [1n, [1n, 1n, 1n]],
      [7n, [5n, 3n, 2n]],
      [18_446_744_073_709_551_615n, [1n, 2n, 3n, 4n, 5n, 6n, 7n]],
      [999_999_999n, [1234n, 4321n, 4445n]],
    ];
    for (const [total, weights] of cases) {
      expect(allocate(total, weights).reduce((a, b) => a + b, 0n)).toBe(total);
    }
  });
});

describe('split', () => {
  test('equal counts the Organizer as one of the people, and the Organizer absorbs rounding', () => {
    expect(split(10n, 2, { kind: 'equal' })).toEqual({ ok: true, value: { organizer: 4n, shares: [3n, 3n] } });
    expect(split(100n, 1, { kind: 'equal' })).toEqual({ ok: true, value: { organizer: 50n, shares: [50n] } });
  });

  test('rounds to the asset step and leaves the extra with the Organizer', () => {
    // 126.40 USDC three ways, in cents
    expect(split(126_400_000n, 2, { kind: 'equal' }, 10_000n)).toEqual({
      ok: true,
      value: { organizer: 42_140_000n, shares: [42_130_000n, 42_130_000n] },
    });
    // sub-cent dust stays with the Organizer
    expect(split(1_000_005n, 1, { kind: 'equal' }, 10_000n)).toEqual({
      ok: true,
      value: { organizer: 500_005n, shares: [500_000n] },
    });
  });

  test('falls back to base units when the total is too small for the step', () => {
    expect(split(10n, 2, { kind: 'equal' }, 10_000n)).toEqual({ ok: true, value: { organizer: 4n, shares: [3n, 3n] } });
  });

  test('exact gives the Organizer whatever the Participants do not cover', () => {
    expect(split(1000n, 2, { kind: 'exact', amounts: [300n, 200n] })).toEqual({
      ok: true,
      value: { organizer: 500n, shares: [300n, 200n] },
    });
    expect(split(1000n, 2, { kind: 'exact', amounts: [500n, 500n] })).toEqual({
      ok: true,
      value: { organizer: 0n, shares: [500n, 500n] },
    });
  });

  test('exact refuses Shares that add up to more than the total', () => {
    expect(split(1000n, 2, { kind: 'exact', amounts: [600n, 500n] })).toEqual({
      ok: false,
      error: { kind: 'exceeds-total', over: 100n },
    });
  });

  test('percent gives the Organizer the remaining percent', () => {
    expect(split(1000n, 2, { kind: 'percent', basisPoints: [2500, 2500] })).toEqual({
      ok: true,
      value: { organizer: 500n, shares: [250n, 250n] },
    });
    expect(split(100n, 2, { kind: 'percent', basisPoints: [3333, 3333] })).toEqual({
      ok: true,
      value: { organizer: 34n, shares: [33n, 33n] },
    });
  });

  test('percent refuses more than 100%', () => {
    expect(split(1000n, 2, { kind: 'percent', basisPoints: [6000, 4001] })).toEqual({
      ok: false,
      error: { kind: 'percent-over', basisPoints: 10001 },
    });
  });

  test('every Share must be more than zero', () => {
    expect(split(2n, 2, { kind: 'equal' })).toEqual({ ok: false, error: { kind: 'zero-share', index: 1 } });
    expect(split(1000n, 2, { kind: 'exact', amounts: [0n, 100n] })).toEqual({
      ok: false,
      error: { kind: 'zero-share', index: 0 },
    });
    expect(split(1000n, 2, { kind: 'percent', basisPoints: [5000, 0] })).toEqual({
      ok: false,
      error: { kind: 'zero-share', index: 1 },
    });
  });

  test('accepts 1 to 10 Participants', () => {
    expect(split(100n, 0, { kind: 'equal' })).toEqual({ ok: false, error: { kind: 'participant-count', count: 0 } });
    expect(split(100n, 11, { kind: 'equal' })).toEqual({ ok: false, error: { kind: 'participant-count', count: 11 } });
    expect(split(110n, 10, { kind: 'equal' }).ok).toBe(true);
  });

  test('rule arity must match the Participants', () => {
    expect(split(100n, 2, { kind: 'exact', amounts: [10n] })).toEqual({ ok: false, error: { kind: 'arity' } });
  });
});
