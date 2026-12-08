import { PublicKey, type ConfirmedSignatureInfo, type Connection } from '@solana/web3.js';
import { memoFor, type Bill, type Share } from '../domain/bill';
import type { ShareStatus } from '../domain/status';
import { verifyPayment } from '../domain/verify';

const PAGE = 1000;
const MAX_PAGES = 3;
const BATCH = 5;
/** Transactions fetched per scan. Anything past this is picked up on the next poll. */
const MAX_FETCHES_PER_SCAN = 25;

export type ScanRpc = Pick<Connection, 'getSignaturesForAddress' | 'getParsedTransactions'>;
export type Scanner = (bill: Bill, share: Share) => Promise<ShareStatus>;

/**
 * Finds the Payment for a Share. Anyone can tag junk transactions with a Reference, so it
 * walks every successful signature for the Reference whose memo carries this Share's memo,
 * oldest first, and verifies each one until one is accepted.
 *
 * "unpaid" is a claim that nothing has paid, and it enables the Pay button. It is only
 * returned after every candidate was fetched and rejected; otherwise the answer is
 * "checking" or "error".
 */
export function createScanner(connection: ScanRpc): Scanner {
  const settled = new Map<string, ShareStatus & { kind: 'settled' }>();
  const rejected = new Set<string>();

  return async (bill, share) => {
    const memo = memoFor(bill, share);
    // Everything a verdict depends on, so a second link reusing a Reference inherits nothing.
    const claim = `${memo}|${bill.organizer.wallet}|${bill.asset}|${share.amount}`;
    const known = settled.get(claim);
    if (known) return known;
    try {
      const { signatures, complete } = await readSignatures(connection, new PublicKey(share.reference));
      const candidates = signatures
        .filter((s) => s.err === null && s.memo?.includes(memo) && !rejected.has(`${claim}|${s.signature}`))
        .reverse();
      const batchOfThisScan = candidates.slice(0, MAX_FETCHES_PER_SCAN);
      let unresolved = candidates.length > batchOfThisScan.length;

      for (let i = 0; i < batchOfThisScan.length; i += BATCH) {
        const chunk = batchOfThisScan.slice(i, i + BATCH);
        const txs = await connection.getParsedTransactions(
          chunk.map((c) => c.signature),
          { maxSupportedTransactionVersion: 1, commitment: 'confirmed' },
        );
        for (const [j, { signature }] of chunk.entries()) {
          const tx = txs[j];
          if (!tx) {
            unresolved = true;
            continue;
          }
          if (verifyPayment(tx, bill, share).kind === 'accepted') {
            const status = { kind: 'settled' as const, signature, blockTime: tx.blockTime ?? null };
            settled.set(claim, status);
            return status;
          }
          rejected.add(`${claim}|${signature}`);
        }
      }
      if (!complete) return { kind: 'error', message: 'Too many transactions on this Reference to check.' };
      return unresolved ? { kind: 'checking' } : { kind: 'unpaid' };
    } catch (error) {
      return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
    }
  };
}

async function readSignatures(
  connection: ScanRpc,
  reference: PublicKey,
): Promise<{ signatures: ConfirmedSignatureInfo[]; complete: boolean }> {
  const signatures: ConfirmedSignatureInfo[] = [];
  let before: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const batch = await connection.getSignaturesForAddress(reference, { before, limit: PAGE }, 'confirmed');
    signatures.push(...batch);
    if (batch.length < PAGE) return { signatures, complete: true };
    before = batch[batch.length - 1]!.signature;
  }
  return { signatures, complete: false };
}
