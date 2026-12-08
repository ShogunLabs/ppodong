import type { Connection } from '@solana/web3.js';

export type Confirmation =
  | { kind: 'confirmed' }
  | { kind: 'failed'; error: unknown }
  /** The blockhash expired and the network never saw it. Safe to try again. */
  | { kind: 'expired' }
  /** We stopped waiting. It may still land. */
  | { kind: 'timeout' };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Polls signature status over HTTP (no websockets) until it lands, fails, expires or we give up. */
export async function awaitConfirmation(
  connection: Connection,
  signature: string,
  lastValidBlockHeight: number,
  { timeoutMs = 90_000, intervalMs = 2_000 } = {},
): Promise<Confirmation> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const outcome = await checkOnce(connection, signature, lastValidBlockHeight);
      if (outcome) return outcome;
    } catch {
      // Rate limits and flaky RPC: keep polling until the deadline.
    }
    await sleep(intervalMs);
  }
  return { kind: 'timeout' };
}

/** One look at a signature. null means still in flight. */
export async function checkOnce(
  connection: Connection,
  signature: string,
  lastValidBlockHeight: number,
): Promise<Confirmation | null> {
  const status = (await connection.getSignatureStatuses([signature], { searchTransactionHistory: true })).value[0];
  if (status) {
    if (status.err) return { kind: 'failed', error: status.err };
    if (status.confirmationStatus === 'confirmed' || status.confirmationStatus === 'finalized') {
      return { kind: 'confirmed' };
    }
    return null;
  }
  const height = await connection.getBlockHeight('confirmed');
  if (height <= lastValidBlockHeight) return null;
  const again = (await connection.getSignatureStatuses([signature], { searchTransactionHistory: true })).value[0];
  return again ? null : { kind: 'expired' };
}
