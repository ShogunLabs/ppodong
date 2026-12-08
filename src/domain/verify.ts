import bs58 from 'bs58';
import type { ParsedInstruction, ParsedTransactionWithMeta, PartiallyDecodedInstruction } from '@solana/web3.js';
import { ASSETS } from './asset';
import { memoFor, type Bill, type Share } from './bill';

export const MEMO_PROGRAM_ID = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const MEMO_PROGRAMS = new Set([MEMO_PROGRAM_ID, 'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo']);
const MEMO_PREFIX = 'ppodong:';

export type RejectReason = 'failed' | 'reference' | 'memo' | 'not-paid';
export type PaymentVerdict = { kind: 'accepted' } | { kind: 'rejected'; reason: RejectReason };

/**
 * Decides whether one confirmed transaction settles one Share. The transaction must have
 * succeeded, carry the Reference, carry exactly one ppodong memo (top level or inner) and
 * that memo must name this Share, and the Organizer's balance of the Bill's asset must
 * have grown by at least the Share amount.
 */
export function verifyPayment(tx: ParsedTransactionWithMeta, bill: Bill, share: Share): PaymentVerdict {
  const { meta } = tx;
  if (!meta || meta.err !== null) return { kind: 'rejected', reason: 'failed' };

  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey.toBase58());
  if (!keys.includes(share.reference)) return { kind: 'rejected', reason: 'reference' };

  const instructions = [
    ...tx.transaction.message.instructions,
    ...(meta.innerInstructions ?? []).flatMap((inner) => inner.instructions),
  ];
  const memos = instructions.map(memoText).filter((m): m is string => m !== null && m.startsWith(MEMO_PREFIX));
  if (memos.length !== 1 || memos[0] !== memoFor(bill, share)) return { kind: 'rejected', reason: 'memo' };

  const organizer = bill.organizer.wallet;
  const mint = ASSETS[bill.asset].mint;
  let received: bigint;
  if (mint === null) {
    const index = keys.indexOf(organizer);
    received = index === -1 ? 0n : BigInt(meta.postBalances[index] ?? 0) - BigInt(meta.preBalances[index] ?? 0);
  } else {
    const held = (balances: typeof meta.postTokenBalances) =>
      (balances ?? [])
        .filter((b) => b.owner === organizer && b.mint === mint)
        .reduce((sum, b) => sum + BigInt(b.uiTokenAmount.amount), 0n);
    received = held(meta.postTokenBalances) - held(meta.preTokenBalances);
  }
  return received >= share.amount ? { kind: 'accepted' } : { kind: 'rejected', reason: 'not-paid' };
}

function memoText(ix: ParsedInstruction | PartiallyDecodedInstruction): string | null {
  if (!MEMO_PROGRAMS.has(ix.programId.toBase58())) return null;
  if ('parsed' in ix) return typeof ix.parsed === 'string' ? ix.parsed : null;
  try {
    return new TextDecoder().decode(bs58.decode(ix.data));
  } catch {
    return null;
  }
}
