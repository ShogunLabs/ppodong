import type { PreflightProblem } from '../domain/preflight';
import type { PendingPayment } from '../domain/pending';
import type { PayFlow, ShareStatus } from '../domain/status';
import type { Confirmation } from './confirm';

export type { PendingPayment };

export type SignedPayment = PendingPayment & {
  /** Resolves to a refusal reason if the network certainly did not accept it, else null. */
  send(): Promise<string | null>;
};

export type PayPorts = {
  scan(): Promise<ShareStatus>;
  preflight(): Promise<PreflightProblem | null>;
  /** Builds the Payment and has the wallet sign it. */
  sign(): Promise<SignedPayment>;
  confirm(payment: PendingPayment): Promise<Confirmation>;
  /** The sent but unverified Payment for this Share, surviving reloads. */
  pending: { get(): PendingPayment | null; set(payment: PendingPayment): void; clear(): void };
};

type Emit = (flow: PayFlow) => void;

const ALREADY_SETTLED: PayFlow = { kind: 'blocked', problem: { kind: 'already-settled' } };

/**
 * One attempt to pay one Share. Nothing is signed unless the chain says unpaid and no
 * earlier Payment is still in flight, and a sent Payment is only forgotten once it is
 * known to have failed or expired.
 */
export async function payShare(ports: PayPorts, emit: Emit): Promise<void> {
  const earlier = ports.pending.get();
  if (earlier) return followPayment(ports, earlier, emit);

  let signed: SignedPayment;
  try {
    emit({ kind: 'preparing' });
    const status = await ports.scan();
    if (status.kind === 'settled') return emit(ALREADY_SETTLED);
    if (status.kind !== 'unpaid') return emit({ kind: 'blocked', problem: { kind: 'status-unknown' } });
    const problem = await ports.preflight();
    if (problem) return emit({ kind: 'blocked', problem });
    emit({ kind: 'signing' });
    signed = await ports.sign();
    // The wallet prompt can sit open while a QR code or another tab pays.
    const latest = await ports.scan();
    if (latest.kind === 'settled') return emit(ALREADY_SETTLED);
    if (latest.kind !== 'unpaid') return emit({ kind: 'blocked', problem: { kind: 'status-unknown' } });
  } catch (error) {
    return emit(isRejection(error) ? { kind: 'rejected' } : { kind: 'failed', message: messageOf(error) });
  }

  const elsewhere = ports.pending.get();
  if (elsewhere) return followPayment(ports, elsewhere, emit);

  const payment = { signature: signed.signature, lastValidBlockHeight: signed.lastValidBlockHeight };
  ports.pending.set(payment);
  // A thrown send may still have reached the network, so only an explicit refusal counts.
  const refusal = await signed.send().catch(() => null);
  if (refusal !== null) {
    ports.pending.clear();
    return emit({ kind: 'failed', message: refusal });
  }
  return followPayment(ports, payment, emit);
}

/** Waits for a sent Payment. Used right after sending and again after a reload. */
export async function followPayment(ports: PayPorts, payment: PendingPayment, emit: Emit): Promise<void> {
  const { signature } = payment;
  emit({ kind: 'confirming', signature });
  const outcome = await ports.confirm(payment).catch((): Confirmation => ({ kind: 'timeout' }));
  switch (outcome.kind) {
    case 'confirmed':
      // Kept as pending until the scanner sees it, so a reload cannot offer Pay again.
      return emit({ kind: 'settled', signature });
    case 'timeout':
      return emit({ kind: 'unconfirmed', signature });
    case 'failed':
      ports.pending.clear();
      return emit({ kind: 'failed', message: 'The transaction failed on chain. Nothing was transferred.' });
    case 'expired':
      ports.pending.clear();
      return emit({ kind: 'failed', message: 'The transaction never reached the network. It is safe to try again.' });
  }
}

const messageOf = (error: unknown): string => (error instanceof Error && error.message ? error.message : String(error));

export const isRejection = (error: unknown): boolean =>
  /reject|declin|denied|cancell?ed/i.test(messageOf(error)) || (error as { error?: { code?: number } })?.error?.code === 4001;
