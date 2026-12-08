import { describe, expect, test } from 'bun:test';
import { PublicKey, type ParsedTransactionWithMeta, type TokenBalance } from '@solana/web3.js';
import { createBill, type Bill } from './bill';
import { verifyPayment } from './verify';

const ORGANIZER = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';
const PAYER = 'HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH';
const STRANGER = '4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T';
const REF_A = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const REF_B = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const USDC = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';
const OTHER_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const SYSTEM_PROGRAM = '11111111111111111111111111111111';

function bill(asset: 'SOL' | 'USDC'): Bill {
  const refs = [REF_A, REF_B];
  const result = createBill(
    {
      title: 'Dinner',
      asset,
      total: 3_000_000n,
      organizerName: 'Mina',
      organizerWallet: ORGANIZER,
      participantNames: ['Joon', 'Ari'],
      rule: { kind: 'equal' },
    },
    { id: () => 'Bi11Rd42', reference: () => refs.shift()!, now: () => 0 },
  );
  if (!result.ok) throw new Error('fixture');
  return result.value;
}

const MEMO_A = `ppodong:Bi11Rd42:${REF_A}`;
const MEMO_B = `ppodong:Bi11Rd42:${REF_B}`;

type Fixture = {
  err?: unknown;
  memos?: string[];
  innerMemos?: string[];
  lamports?: Array<[string, number, number]>;
  tokens?: Array<{ owner: string; mint: string; pre: string | null; post: string }>;
  extraKeys?: string[];
};

/** Builds the shape `getParsedTransaction` returns, the only input the checker sees. */
function tx(f: Fixture): ParsedTransactionWithMeta {
  const lamports = f.lamports ?? [
    [PAYER, 10_000_000, 8_995_000],
    [ORGANIZER, 5_000_000, 6_000_000],
  ];
  const keys = [...lamports.map(([k]) => k), ...(f.extraKeys ?? [REF_A]), SYSTEM_PROGRAM, MEMO_PROGRAM];
  const memoIx = (text: string) => ({ program: 'spl-memo', programId: new PublicKey(MEMO_PROGRAM), parsed: text });
  const pre: TokenBalance[] = [];
  const post: TokenBalance[] = [];
  (f.tokens ?? []).forEach((t, i) => {
    const amount = (a: string) => ({ amount: a, decimals: 6, uiAmount: null, uiAmountString: a });
    if (t.pre !== null) pre.push({ accountIndex: 10 + i, mint: t.mint, owner: t.owner, uiTokenAmount: amount(t.pre) });
    post.push({ accountIndex: 10 + i, mint: t.mint, owner: t.owner, uiTokenAmount: amount(t.post) });
  });
  return {
    slot: 1,
    blockTime: 1_765_000_000,
    meta: {
      err: (f.err ?? null) as never,
      fee: 5000,
      preBalances: lamports.map(([, p]) => p),
      postBalances: lamports.map(([, , p]) => p),
      preTokenBalances: pre,
      postTokenBalances: post,
      innerInstructions: f.innerMemos
        ? [{ index: 0, instructions: f.innerMemos.map(memoIx) }]
        : [],
      logMessages: [],
    },
    transaction: {
      signatures: ['sig'],
      message: {
        accountKeys: keys.map((k, i) => ({ pubkey: new PublicKey(k), signer: i === 0, writable: i < 2, source: 'transaction' as const })),
        instructions: [
          ...(f.memos ?? [MEMO_A]).map(memoIx),
          {
            program: 'system',
            programId: new PublicKey(SYSTEM_PROGRAM),
            parsed: { type: 'transfer', info: { source: PAYER, destination: ORGANIZER, lamports: 1_000_000 } },
          },
        ],
        recentBlockhash: SYSTEM_PROGRAM,
      },
    },
  };
}

describe('verifyPayment, SOL Bill', () => {
  const b = bill('SOL');
  const [shareA, shareB] = b.shares as [Bill['shares'][0], Bill['shares'][0]];

  test('accepts a transfer of the full Share with the matching memo', () => {
    expect(verifyPayment(tx({}), b, shareA)).toEqual({ kind: 'accepted' });
  });

  test('accepts an overpayment', () => {
    const lamports: Fixture['lamports'] = [
      [PAYER, 10_000_000, 7_995_000],
      [ORGANIZER, 5_000_000, 7_000_000],
    ];
    expect(verifyPayment(tx({ lamports }), b, shareA)).toEqual({ kind: 'accepted' });
  });

  test('ignores memos that are not ppodong memos', () => {
    expect(verifyPayment(tx({ memos: ['thanks!', MEMO_A] }), b, shareA)).toEqual({ kind: 'accepted' });
  });

  test('rejects an underpayment by one lamport', () => {
    const lamports: Fixture['lamports'] = [
      [PAYER, 10_000_000, 8_995_001],
      [ORGANIZER, 5_000_000, 5_999_999],
    ];
    expect(verifyPayment(tx({ lamports }), b, shareA)).toEqual({ kind: 'rejected', reason: 'not-paid' });
  });

  test('rejects money sent to someone other than the Organizer', () => {
    const lamports: Fixture['lamports'] = [
      [PAYER, 10_000_000, 8_995_000],
      [STRANGER, 0, 1_000_000],
    ];
    expect(verifyPayment(tx({ lamports }), b, shareA)).toEqual({ kind: 'rejected', reason: 'not-paid' });
  });

  test('rejects a failed transaction even though balances look right', () => {
    expect(verifyPayment(tx({ err: { InstructionError: [1, 'Custom'] } }), b, shareA)).toEqual({
      kind: 'rejected',
      reason: 'failed',
    });
  });

  test('one transfer cannot settle two Shares', () => {
    const twoMemos = tx({ memos: [MEMO_A, MEMO_B], extraKeys: [REF_A, REF_B] });
    expect(verifyPayment(twoMemos, b, shareA)).toEqual({ kind: 'rejected', reason: 'memo' });
    expect(verifyPayment(twoMemos, b, shareB)).toEqual({ kind: 'rejected', reason: 'memo' });
  });

  test('a second ppodong memo hidden in an inner instruction still counts', () => {
    expect(verifyPayment(tx({ innerMemos: [MEMO_B] }), b, shareA)).toEqual({ kind: 'rejected', reason: 'memo' });
  });

  test('rejects a memo naming a different Share', () => {
    expect(verifyPayment(tx({ memos: [MEMO_B] }), b, shareA)).toEqual({ kind: 'rejected', reason: 'memo' });
  });

  test('rejects a transfer with no memo', () => {
    expect(verifyPayment(tx({ memos: [] }), b, shareA)).toEqual({ kind: 'rejected', reason: 'memo' });
  });

  test('rejects a transaction that does not carry the Reference', () => {
    expect(verifyPayment(tx({ extraKeys: [REF_B] }), b, shareA)).toEqual({ kind: 'rejected', reason: 'reference' });
  });

  test('rejects a transaction with no status metadata', () => {
    expect(verifyPayment({ ...tx({}), meta: null }, b, shareA)).toEqual({ kind: 'rejected', reason: 'failed' });
  });
});

describe('verifyPayment with a service fee in the same transaction', () => {
  const b = bill('SOL');
  const shareA = b.shares[0]!;

  test('the Share settles when the fee goes to another address', () => {
    const lamports: Fixture['lamports'] = [
      [PAYER, 10_000_000, 8_990_000],
      [ORGANIZER, 5_000_000, 6_000_000],
      [STRANGER, 5_000_000, 5_005_000],
    ];
    expect(verifyPayment(tx({ lamports }), b, shareA)).toEqual({ kind: 'accepted' });
  });

  test('the Share settles when the fee address is the Organizer', () => {
    const lamports: Fixture['lamports'] = [
      [PAYER, 10_000_000, 8_990_000],
      [ORGANIZER, 5_000_000, 6_005_000],
    ];
    expect(verifyPayment(tx({ lamports }), b, shareA)).toEqual({ kind: 'accepted' });
  });

  test('a fee paid elsewhere does not make up for a short Share', () => {
    const lamports: Fixture['lamports'] = [
      [PAYER, 10_000_000, 8_990_001],
      [ORGANIZER, 5_000_000, 5_999_999],
      [STRANGER, 5_000_000, 5_005_000],
    ];
    expect(verifyPayment(tx({ lamports }), b, shareA)).toEqual({ kind: 'rejected', reason: 'not-paid' });
  });
});

describe('verifyPayment, USDC Bill', () => {
  const b = bill('USDC');
  const shareA = b.shares[0]!;
  const noLamportChange: Fixture['lamports'] = [
    [PAYER, 10_000_000, 9_995_000],
    [ORGANIZER, 5_000_000, 5_000_000],
  ];

  test('accepts USDC arriving at the Organizer, including into a token account made in the same transaction', () => {
    const tokens = [
      { owner: PAYER, mint: USDC, pre: '5000000', post: '4000000' },
      { owner: ORGANIZER, mint: USDC, pre: null, post: '1000000' },
    ];
    expect(verifyPayment(tx({ lamports: noLamportChange, tokens }), b, shareA)).toEqual({ kind: 'accepted' });
  });

  test('rejects the wrong token', () => {
    const tokens = [{ owner: ORGANIZER, mint: OTHER_MINT, pre: '0', post: '1000000' }];
    expect(verifyPayment(tx({ lamports: noLamportChange, tokens }), b, shareA)).toEqual({
      kind: 'rejected',
      reason: 'not-paid',
    });
  });

  test('rejects USDC sent to another owner', () => {
    const tokens = [{ owner: STRANGER, mint: USDC, pre: '0', post: '1000000' }];
    expect(verifyPayment(tx({ lamports: noLamportChange, tokens }), b, shareA)).toEqual({
      kind: 'rejected',
      reason: 'not-paid',
    });
  });

  test('rejects SOL sent for a USDC Share', () => {
    expect(verifyPayment(tx({}), b, shareA)).toEqual({ kind: 'rejected', reason: 'not-paid' });
  });

  test('rejects a USDC underpayment', () => {
    const tokens = [{ owner: ORGANIZER, mint: USDC, pre: '100', post: '1000099' }];
    expect(verifyPayment(tx({ lamports: noLamportChange, tokens }), b, shareA)).toEqual({
      kind: 'rejected',
      reason: 'not-paid',
    });
  });
});
