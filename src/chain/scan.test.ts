import { describe, expect, test } from 'bun:test';
import { PublicKey, type ConfirmedSignatureInfo, type ParsedTransactionWithMeta } from '@solana/web3.js';
import { createBill, memoFor, type Bill, type Share } from '../domain/bill';
import { createScanner, type ScanRpc } from './scan';

const ORGANIZER = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';
const OTHER_ORGANIZER = '4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T';
const PAYER = 'HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH';
const REFERENCE = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

function bill(organizerWallet = ORGANIZER): Bill {
  const result = createBill(
    {
      title: 'Dinner',
      asset: 'SOL',
      total: 2_000_000n,
      organizerName: 'Mina',
      organizerWallet,
      participantNames: ['Joon'],
      rule: { kind: 'equal' },
    },
    { id: () => 'Bi11Rd42', reference: () => REFERENCE, now: () => 0 },
  );
  if (!result.ok) throw new Error('fixture');
  return result.value;
}

const BILL = bill();
const SHARE: Share = BILL.shares[0]!;
const MEMO = memoFor(BILL, SHARE);

function payment(received: number, organizer = ORGANIZER): ParsedTransactionWithMeta {
  const keys = [PAYER, organizer, REFERENCE];
  return {
    slot: 1,
    blockTime: 1_765_000_000,
    meta: { err: null, fee: 5000, preBalances: [9_000_000, 0, 0], postBalances: [1_000, received, 0], innerInstructions: [] },
    transaction: {
      signatures: ['sig'],
      message: {
        accountKeys: keys.map((k) => ({ pubkey: new PublicKey(k), signer: false, writable: false })),
        recentBlockhash: '11111111111111111111111111111111',
        instructions: [
          { program: 'spl-memo', programId: new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'), parsed: MEMO },
        ],
      },
    },
  };
}

const info = (signature: string, memo: string | null = `[${MEMO.length}] ${MEMO}`): ConfirmedSignatureInfo => ({
  signature,
  slot: 1,
  err: null,
  memo,
});

/** `history` is newest first, as the RPC returns it. */
function rpc(history: ConfirmedSignatureInfo[], txs: Record<string, ParsedTransactionWithMeta | null>): ScanRpc {
  return {
    async getSignaturesForAddress(_address, options) {
      const start = options?.before ? history.findIndex((h) => h.signature === options.before) + 1 : 0;
      return history.slice(start, start + (options?.limit ?? 1000));
    },
    async getParsedTransactions(signatures) {
      return signatures.map((s) => txs[s] ?? null);
    },
  };
}

describe('createScanner', () => {
  test('a Reference nobody has used is unpaid', async () => {
    expect(await createScanner(rpc([], {}))(BILL, SHARE)).toEqual({ kind: 'unpaid' });
  });

  test('finds the real Payment behind dust that copies the memo', async () => {
    const scan = createScanner(
      rpc([info('real'), info('dust2'), info('dust1')], { real: payment(1_000_000), dust1: payment(1), dust2: payment(1) }),
    );
    expect(await scan(BILL, SHARE)).toEqual({ kind: 'settled', signature: 'real', blockTime: 1_765_000_000 });
  });

  test('is not unpaid while a matching transaction cannot be fetched yet', async () => {
    const txs: Record<string, ParsedTransactionWithMeta | null> = { late: null };
    const scan = createScanner(rpc([info('late')], txs));
    expect(await scan(BILL, SHARE)).toEqual({ kind: 'checking' });
    txs.late = payment(1_000_000);
    expect((await scan(BILL, SHARE)).kind).toBe('settled');
  });

  test('keeps checking past one scan worth of junk, then finds the Payment', async () => {
    const junk = Array.from({ length: 30 }, (_, i) => `junk${i}`);
    const txs = Object.fromEntries(junk.map((s) => [s, payment(1)]));
    const scan = createScanner(rpc([info('real'), ...junk.map((s) => info(s))], { ...txs, real: payment(1_000_000) }));
    expect(await scan(BILL, SHARE)).toEqual({ kind: 'checking' });
    expect((await scan(BILL, SHARE)).kind).toBe('settled');
  });

  test('reports an error, not unpaid, when there is more history than it can read', async () => {
    const flood = Array.from({ length: 3001 }, (_, i) => info(`flood${i}`, null));
    expect((await createScanner(rpc(flood, {}))(BILL, SHARE)).kind).toBe('error');
  });

  test('reads a Payment sent as a version 1 transaction', async () => {
    const base = rpc([info('v1')], { v1: payment(1_000_000) });
    const scan = createScanner({
      ...base,
      // What a real RPC does when the caller cannot take the version it holds.
      getParsedTransactions: async (signatures, config) => {
        const max = typeof config === 'object' ? config.maxSupportedTransactionVersion : undefined;
        if ((max ?? 0) < 1) throw new Error('Transaction version (1) is not supported');
        return base.getParsedTransactions(signatures, config);
      },
    });
    expect((await scan(BILL, SHARE)).kind).toBe('settled');
  });

  test('reports an RPC failure as an error', async () => {
    const scan = createScanner({
      getSignaturesForAddress: async () => {
        throw new Error('429 Too Many Requests');
      },
      getParsedTransactions: async () => [],
    });
    expect(await scan(BILL, SHARE)).toEqual({ kind: 'error', message: '429 Too Many Requests' });
  });

  test('a settled verdict does not carry over to another Bill reusing the Reference and memo', async () => {
    const scan = createScanner(rpc([info('real')], { real: payment(1_000_000) }));
    expect((await scan(BILL, SHARE)).kind).toBe('settled');
    const forged = bill(OTHER_ORGANIZER);
    expect(await scan(forged, forged.shares[0]!)).toEqual({ kind: 'unpaid' });
  });
});
