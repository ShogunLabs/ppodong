import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { PublicKey, SystemProgram, Transaction, TransactionInstruction, type Connection } from '@solana/web3.js';
import { Buffer } from 'buffer';
import { ASSETS } from '../domain/asset';
import { memoFor, type Bill, type Share } from '../domain/bill';
import type { ServiceFee } from '../domain/fee';
import { MEMO_PROGRAM_ID } from '../domain/verify';

/**
 * Instructions for one Payment: a memo naming the Share, then the transfer with the
 * Reference attached as a read-only, non-signer key so getSignaturesForAddress finds it.
 * USDC first makes sure the Organizer's token account exists (idempotent).
 * A service fee is a second transfer, without the Reference, into an account that already
 * exists; the payer never pays to create one for it.
 */
export function buildPaymentInstructions(
  bill: Bill,
  share: Share,
  payer: PublicKey,
  fee: ServiceFee | null = null,
): TransactionInstruction[] {
  const organizer = new PublicKey(bill.organizer.wallet);
  const referenceKey = { pubkey: new PublicKey(share.reference), isSigner: false, isWritable: false };
  const memo = new TransactionInstruction({
    programId: new PublicKey(MEMO_PROGRAM_ID),
    keys: [],
    data: Buffer.from(memoFor(bill, share), 'utf8'),
  });

  const { mint, decimals } = ASSETS[bill.asset];
  if (mint === null) {
    const transfer = SystemProgram.transfer({ fromPubkey: payer, toPubkey: organizer, lamports: share.amount });
    transfer.keys.push(referenceKey);
    if (!fee) return [memo, transfer];
    const toFee = new PublicKey(fee.address);
    return [memo, transfer, SystemProgram.transfer({ fromPubkey: payer, toPubkey: toFee, lamports: fee.amount })];
  }

  const mintKey = new PublicKey(mint);
  const source = getAssociatedTokenAddressSync(mintKey, payer, true);
  const destination = getAssociatedTokenAddressSync(mintKey, organizer, true);
  const transfer = createTransferCheckedInstruction(source, mintKey, destination, payer, share.amount, decimals);
  transfer.keys.push(referenceKey);
  const instructions = [
    createAssociatedTokenAccountIdempotentInstruction(payer, destination, organizer, mintKey),
    memo,
    transfer,
  ];
  if (!fee) return instructions;
  const feeAccount = getAssociatedTokenAddressSync(mintKey, new PublicKey(fee.address), true);
  return [...instructions, createTransferCheckedInstruction(source, mintKey, feeAccount, payer, fee.amount, decimals)];
}

export type BuiltPayment = { transaction: Transaction; blockhash: string; lastValidBlockHeight: number };

export async function buildPaymentTransaction(
  connection: Connection,
  bill: Bill,
  share: Share,
  payer: PublicKey,
  fee: ServiceFee | null = null,
): Promise<BuiltPayment> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const transaction = new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight }).add(
    ...buildPaymentInstructions(bill, share, payer, fee),
  );
  return { transaction, blockhash, lastValidBlockHeight };
}
