import { describe, expect, test } from 'bun:test';
import { billTotal, createBill, memoFor, type Entropy } from './bill';

const ORGANIZER = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';
const REFS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'];

function fixedEntropy(): Entropy {
  let next = 0;
  return { id: () => 'Bi11Rd42', reference: () => REFS[next++]!, now: () => 1_765_000_000_000 };
}

const input = {
  title: '  Friday dinner ',
  asset: 'USDC' as const,
  total: 90_000_000n,
  organizerName: 'Mina',
  organizerWallet: ORGANIZER,
  participantNames: ['Joon', 'Ari'],
  rule: { kind: 'equal' as const },
};

describe('createBill', () => {
  test('builds a Bill whose Shares and Organizer portion add up to the total', () => {
    const result = createBill(input, fixedEntropy());
    expect<unknown>(result).toEqual({
      ok: true,
      value: {
        id: 'Bi11Rd42',
        title: 'Friday dinner',
        asset: 'USDC',
        createdAt: 1_765_000_000_000,
        organizer: { name: 'Mina', wallet: ORGANIZER, amount: 30_000_000n },
        shares: [
          { name: 'Joon', amount: 30_000_000n, reference: REFS[0] },
          { name: 'Ari', amount: 30_000_000n, reference: REFS[1] },
        ],
      },
    });
    if (result.ok) expect<unknown>(billTotal(result.value)).toBe(90_000_000n);
  });

  test('names the memo after the Bill and the Share Reference', () => {
    const result = createBill(input, fixedEntropy());
    if (!result.ok) throw new Error('expected a bill');
    expect<unknown>(memoFor(result.value, result.value.shares[0]!)).toBe(`ppodong:Bi11Rd42:${REFS[0]}`);
  });

  test('refuses an Organizer address that is not a public key', () => {
    expect<unknown>(createBill({ ...input, organizerWallet: 'not-a-key' }, fixedEntropy())).toEqual({
      ok: false,
      error: { kind: 'organizer-wallet' },
    });
  });

  test('refuses blank or duplicate names', () => {
    expect<unknown>(createBill({ ...input, participantNames: ['Joon', '  '] }, fixedEntropy())).toEqual({
      ok: false,
      error: { kind: 'participant-name', index: 1 },
    });
    expect<unknown>(createBill({ ...input, participantNames: ['Joon', 'joon'] }, fixedEntropy())).toEqual({
      ok: false,
      error: { kind: 'duplicate-name', index: 1 },
    });
    expect<unknown>(createBill({ ...input, participantNames: ['mina'] }, fixedEntropy())).toEqual({
      ok: false,
      error: { kind: 'duplicate-name', index: 0 },
    });
  });

  test('refuses a blank title', () => {
    expect<unknown>(createBill({ ...input, title: '   ' }, fixedEntropy())).toEqual({ ok: false, error: { kind: 'title' } });
  });

  test('passes split errors through', () => {
    expect<unknown>(createBill({ ...input, total: 2n }, fixedEntropy())).toEqual({
      ok: false,
      error: { kind: 'split', error: { kind: 'zero-share', index: 1 } },
    });
  });

  test('gives every Share a distinct Reference by default', () => {
    const result = createBill({ ...input, participantNames: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'], total: 110n });
    if (!result.ok) throw new Error('expected a bill');
    expect<unknown>(new Set(result.value.shares.map((s) => s.reference)).size).toBe(10);
    expect<unknown>(result.value.id).toMatch(/^[1-9A-HJ-NP-Za-km-z]{8,16}$/);
  });
});
