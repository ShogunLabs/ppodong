import { describe, expect, test } from 'bun:test';
import { decodeTransferCheckedInstruction, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { PublicKey, SystemInstruction, SystemProgram, type TransactionInstruction } from '@solana/web3.js';
import { createBill } from '../domain/bill';
import type { ServiceFee } from '../domain/fee';
import { buildPaymentInstructions } from './payment';

const ORGANIZER = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';
const TREASURY = '4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T';
const PAYER = new PublicKey('HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH');
const USDC = new PublicKey('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU');
const fee = { address: TREASURY, bps: 50, amount: 5_000n } as ServiceFee;

function bill(asset: 'SOL' | 'USDC') {
  const result = createBill({
    title: 'Dinner',
    asset,
    total: 2_000_000n,
    organizerName: 'Mina',
    organizerWallet: ORGANIZER,
    participantNames: ['Joon'],
    rule: { kind: 'equal' },
  });
  if (!result.ok) throw new Error('fixture');
  return result.value;
}

const carriers = (instructions: TransactionInstruction[], reference: string) =>
  instructions.flatMap((ix, i) => (ix.keys.some((k) => k.pubkey.toBase58() === reference) ? [i] : []));

const solTransfers = (instructions: TransactionInstruction[]) =>
  instructions
    .filter((ix) => ix.programId.equals(SystemProgram.programId))
    .map((ix) => {
      const { toPubkey, lamports } = SystemInstruction.decodeTransfer(ix);
      return [toPubkey.toBase58(), BigInt(lamports)];
    });

const tokenTransfers = (instructions: TransactionInstruction[]) =>
  instructions
    .filter((ix) => ix.programId.equals(TOKEN_PROGRAM_ID))
    .map((ix) => {
      const decoded = decodeTransferCheckedInstruction(ix);
      return [decoded.keys.destination.pubkey.toBase58(), decoded.data.amount];
    });

const ata = (owner: string) => getAssociatedTokenAddressSync(USDC, new PublicKey(owner), true).toBase58();

describe('buildPaymentInstructions', () => {
  test('SOL with a fee pays the Organizer the exact Share and adds the fee on top', () => {
    const b = bill('SOL');
    const instructions = buildPaymentInstructions(b, b.shares[0]!, PAYER, fee);
    expect(solTransfers(instructions)).toEqual([
      [ORGANIZER, 1_000_000n],
      [TREASURY, 5_000n],
    ]);
    expect(carriers(instructions, b.shares[0]!.reference)).toEqual([1]);
  });

  test('USDC with a fee never creates a token account for the fee owner', () => {
    const b = bill('USDC');
    const instructions = buildPaymentInstructions(b, b.shares[0]!, PAYER, fee);
    expect(tokenTransfers(instructions)).toEqual([
      [ata(ORGANIZER), 1_000_000n],
      [ata(TREASURY), 5_000n],
    ]);
    expect(instructions).toHaveLength(4);
    expect(carriers(instructions, b.shares[0]!.reference)).toEqual([2]);
  });

  test('without a fee there is one transfer', () => {
    const b = bill('SOL');
    expect(solTransfers(buildPaymentInstructions(b, b.shares[0]!, PAYER, null))).toEqual([[ORGANIZER, 1_000_000n]]);
  });
});
