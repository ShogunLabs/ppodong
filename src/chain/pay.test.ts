import { describe, expect, test } from 'bun:test';
import type { PayFlow, ShareStatus } from '../domain/status';
import type { Confirmation } from './confirm';
import { payShare, type PayPorts, type PendingPayment } from './pay';

type Script = {
  statuses?: ShareStatus[];
  confirmation?: Confirmation;
  signError?: Error;
  refusal?: string;
  pending?: PendingPayment | null;
};

function harness(script: Script = {}) {
  const statuses = [...(script.statuses ?? [])];
  const log = { signed: 0, sent: 0, flows: [] as PayFlow['kind'][], pending: script.pending ?? null };
  const ports: PayPorts = {
    scan: async () => statuses.shift() ?? { kind: 'unpaid' },
    preflight: async () => null,
    sign: async () => {
      log.signed++;
      if (script.signError) throw script.signError;
      return {
        signature: 'new-sig',
        lastValidBlockHeight: 100,
        send: async () => {
          log.sent++;
          return script.refusal ?? null;
        },
      };
    },
    confirm: async () => script.confirmation ?? { kind: 'confirmed' },
    pending: {
      get: () => log.pending,
      set: (p) => void (log.pending = p),
      clear: () => void (log.pending = null),
    },
  };
  let last: PayFlow = { kind: 'idle' };
  const run = async () => {
    await payShare(ports, (flow) => {
      last = flow;
      log.flows.push(flow.kind);
    });
    return last;
  };
  return { run, log };
}

describe('payShare', () => {
  test('walks preparing, signing, confirming, settled and sends once', async () => {
    const { run, log } = harness();
    expect(await run()).toEqual({ kind: 'settled', signature: 'new-sig' });
    expect(log.flows).toEqual(['preparing', 'signing', 'confirming', 'settled']);
    expect(log.sent).toBe(1);
  });

  test('does not ask the wallet to sign a Share that is already settled', async () => {
    const { run, log } = harness({ statuses: [{ kind: 'settled', signature: 'old', blockTime: null }] });
    expect(await run()).toEqual({ kind: 'blocked', problem: { kind: 'already-settled' } });
    expect(log.signed).toBe(0);
  });

  test('does not sign when the status cannot be checked', async () => {
    for (const status of [{ kind: 'error', message: 'rpc down' }, { kind: 'checking' }] as const) {
      const { run, log } = harness({ statuses: [status] });
      expect(await run()).toEqual({ kind: 'blocked', problem: { kind: 'status-unknown' } });
      expect(log.signed).toBe(0);
    }
  });

  test('does not send if the Share was paid while the wallet prompt was open', async () => {
    const { run, log } = harness({ statuses: [{ kind: 'unpaid' }, { kind: 'settled', signature: 'qr', blockTime: null }] });
    expect(await run()).toEqual({ kind: 'blocked', problem: { kind: 'already-settled' } });
    expect(log.sent).toBe(0);
  });

  test('does not send if the re-check after signing cannot prove the Share is unpaid', async () => {
    for (const status of [{ kind: 'error', message: 'rpc down' }, { kind: 'checking' }] as const) {
      const { run, log } = harness({ statuses: [{ kind: 'unpaid' }, status] });
      expect(await run()).toEqual({ kind: 'blocked', problem: { kind: 'status-unknown' } });
      expect(log.sent).toBe(0);
    }
  });

  test('a declined wallet prompt is rejected, not failed', async () => {
    const { run, log } = harness({ signError: new Error('User rejected the request.') });
    expect(await run()).toEqual({ kind: 'rejected' });
    expect(log.pending).toBeNull();
  });

  test('a confirmation timeout stays unconfirmed and remembers the signature', async () => {
    const { run, log } = harness({ confirmation: { kind: 'timeout' } });
    expect(await run()).toEqual({ kind: 'unconfirmed', signature: 'new-sig' });
    expect(log.pending).toEqual({ signature: 'new-sig', lastValidBlockHeight: 100 });
  });

  test('a remembered Payment is followed up instead of signing a second one', async () => {
    const { run, log } = harness({ pending: { signature: 'earlier', lastValidBlockHeight: 50 } });
    expect(await run()).toEqual({ kind: 'settled', signature: 'earlier' });
    expect(log.signed).toBe(0);
  });

  test('an expired transaction is forgotten so it can be retried', async () => {
    const { run, log } = harness({ confirmation: { kind: 'expired' } });
    expect((await run()).kind).toBe('failed');
    expect(log.pending).toBeNull();
  });

  test('a transaction the network refuses is failed and forgotten', async () => {
    const { run, log } = harness({ refusal: 'Transaction simulation failed' });
    expect(await run()).toEqual({ kind: 'failed', message: 'Transaction simulation failed' });
    expect(log.pending).toBeNull();
  });
});
