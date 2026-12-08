/** A Payment that was sent from this browser and is not yet verified on chain. */
export type PendingPayment = { signature: string; lastValidBlockHeight: number };

export const serializePending = (payment: PendingPayment): string => JSON.stringify(payment);

export function parsePending(raw: string | null): PendingPayment | null {
  try {
    const data = JSON.parse(raw ?? 'null') as Partial<PendingPayment> | null;
    const { signature, lastValidBlockHeight } = data ?? {};
    if (typeof signature !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature)) return null;
    if (!Number.isSafeInteger(lastValidBlockHeight)) return null;
    return { signature, lastValidBlockHeight: lastValidBlockHeight! };
  } catch {
    return null;
  }
}
