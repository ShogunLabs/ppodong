import { useWallet } from '@solana/wallet-adapter-react';
import { SendTransactionError, type PublicKey } from '@solana/web3.js';
import bs58 from 'bs58';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { connection, scan, txUrl } from '../app/chain';
import { useServiceFee } from '../app/fee';
import { runFlow, usePayFlow } from '../app/payStore';
import { pendingStore } from '../app/storage';
import { awaitConfirmation } from '../chain/confirm';
import { followPayment, payShare, type PayPorts } from '../chain/pay';
import { buildPaymentTransaction } from '../chain/payment';
import { loadPreflight } from '../chain/preflightData';
import { memoFor, type Bill, type Share } from '../domain/bill';
import type { ServiceFee } from '../domain/fee';
import { formatAmount } from '../domain/money';
import { preflight } from '../domain/preflight';
import { transferRequestUrl } from '../domain/solanaPay';
import type { PayFlow, ShareStatus } from '../domain/status';
import { Money, plain } from './bits';
import { useOpenWallet } from './Wallet';

type Props = { bill: Bill; share: Share; status: ShareStatus; onChange(): void };

/** Keeps the recipient and any new message clear of the pinned Pay button on phones. */
const reveal = (node: Element | null) => {
  node?.scrollIntoView({ block: 'nearest' });
};

/** The fee each running attempt was built with, so a reopened panel shows what is being signed. */
const attemptFees = new Map<string, ServiceFee | null>();

export function PayPanel({ bill, share, status, onChange }: Props) {
  const { publicKey, signTransaction } = useWallet();
  const openWallet = useOpenWallet();
  const key = memoFor(bill, share);
  const flow = usePayFlow(key);
  const [qr, setQr] = useState(false);
  const pending = pendingStore(key).get();
  const [attempt, setAttempt] = useState(0);
  const decidedFee = useServiceFee(bill, share, publicKey, attempt);
  // Only a panel with nothing to report unfolds; payment news is never held back by motion.
  const [unfold] = useState(() => flow.kind === 'idle' && pending === null);
  const panel = unfold ? 'panel expand' : 'panel';

  const ports = (payer: PublicKey | null, fee: ServiceFee | null): PayPorts => ({
    scan: () => scan(bill, share),
    preflight: async () => preflight(await loadPreflight(connection, bill, share, payer!, fee?.amount)),
    sign: async () => {
      const built = await buildPaymentTransaction(connection, bill, share, payer!, fee);
      const signed = await signTransaction!(built.transaction);
      const raw = signed.serialize();
      // A wallet may swap in a newer blockhash. The current one is then a safe upper bound.
      const lastValidBlockHeight =
        signed.recentBlockhash === built.blockhash
          ? built.lastValidBlockHeight
          : (await connection.getLatestBlockhash('confirmed')).lastValidBlockHeight;
      return {
        signature: bs58.encode(signed.signature!),
        lastValidBlockHeight,
        send: () =>
          connection.sendRawTransaction(raw).then(
            () => null,
            (error: unknown) => {
              if (error instanceof SendTransactionError) {
                return `The network refused the transaction, so nothing was sent. ${error.transactionError.message}`;
              }
              throw error;
            },
          ),
      };
    },
    confirm: (payment) => awaitConfirmation(connection, payment.signature, payment.lastValidBlockHeight),
    pending: pendingStore(key),
  });

  const follow = () =>
    runFlow(key, async (emit) => {
      const earlier = pendingStore(key).get();
      if (earlier) await followPayment(ports(null, null), earlier, emit);
      onChange();
    });

  const pay = () => {
    if (decidedFee === undefined) return;
    runFlow(key, async (emit) => {
      attemptFees.set(key, decidedFee);
      await payShare(ports(publicKey, decidedFee), emit);
      setAttempt((n) => n + 1);
      onChange();
    });
  };

  // A Payment sent before a reload is picked up again before anything else is offered.
  useEffect(() => {
    if (pending && flow.kind === 'idle' && status.kind !== 'settled') follow();
  });

  if (status.kind === 'settled') {
    return (
      <div className="panel">
        <p className="money-in strong">{share.name} has paid.</p>
        <p>
          <Receipt signature={status.signature} label="View receipt on Solana Explorer" />
        </p>
      </div>
    );
  }

  const busy = flow.kind === 'preparing' || flow.kind === 'signing' || flow.kind === 'confirming';
  const sent = flow.kind === 'settled' || flow.kind === 'unconfirmed' || pending !== null;

  if (status.kind !== 'unpaid' && !busy && !sent) {
    return (
      <div className={status.kind === 'checking' ? panel : 'panel'}>
        {status.kind === 'checking' ? (
          <p role="status">Checking the chain for a Payment…</p>
        ) : (
          <>
            <p role="alert">We could not check whether this Share is paid, so Pay is off to avoid paying twice.</p>
            <button type="button" className="btn" onClick={onChange}>
              Check again
            </button>
          </>
        )}
      </div>
    );
  }

  const isOrganizer = publicKey?.toBase58() === bill.organizer.wallet;
  const unsupported = publicKey !== null && !signTransaction;
  const fee = busy ? attemptFees.get(key) : decidedFee;
  const deciding = publicKey !== null && fee === undefined;

  return (
    <div className={panel} ref={reveal}>
      {!sent && (
        <>
          <dl className="review">
            {fee ? (
              <>
                <Line label={`${share.name}'s Share`} units={share.amount} asset={bill.asset} />
                <Line label={`Service fee (${formatAmount(BigInt(fee.bps), 2)}%)`} units={fee.amount} asset={bill.asset} />
                <div className="review-total">
                  <dt>{share.name} pays in total</dt>
                  <dd>
                    <Money units={share.amount + fee.amount} asset={bill.asset} />
                  </dd>
                </div>
              </>
            ) : (
              <div>
                <dt>{share.name} pays</dt>
                <dd>
                  <Money units={share.amount} asset={bill.asset} />
                </dd>
              </div>
            )}
            <div>
              <dt>{fee ? `${bill.organizer.name} receives the Share at` : `To ${bill.organizer.name}`}</dt>
              <dd className="address">{bill.organizer.wallet}</dd>
            </div>
          </dl>
          <p className="notice">
            Devnet only, so this moves test funds. Check that the address belongs to {bill.organizer.name}. Anyone can
            make a bill link.
          </p>
        </>
      )}

      {flow.kind !== 'idle' && (
        <div key={flow.kind} className="flow" ref={reveal}>
          <FlowMessage flow={flow} bill={bill} />
        </div>
      )}

      {sent ? (
        (flow.kind === 'unconfirmed' || flow.kind === 'settled') && (
          <button type="button" className="btn" onClick={() => (follow(), onChange())}>
            Check again
          </button>
        )
      ) : (
        <>
          {isOrganizer && <p role="status">This wallet receives the bill. Switch wallets to pay a Share.</p>}
          {unsupported && <p role="status">This wallet cannot sign here. Use the QR code instead.</p>}
          <div className="action-bar">
            <button
              type="button"
              className="btn btn-primary btn-large"
              disabled={busy || deciding || isOrganizer || unsupported}
              onClick={publicKey ? pay : openWallet}
            >
              {busy
                ? busyLabel(flow)
                : !publicKey
                  ? 'Connect wallet to pay'
                  : fee === undefined
                    ? 'Checking…'
                    : `Pay ${plain(share.amount + (fee?.amount ?? 0n), bill.asset)}`}
            </button>
          </div>
          {!busy && (
            <button type="button" className="btn" aria-expanded={qr} onClick={() => setQr((v) => !v)}>
              {qr ? 'Hide QR code' : 'Pay by phone'}
            </button>
          )}
          {qr && !busy && (
            <QrCode
              url={transferRequestUrl(bill, share)}
              name={share.name}
              sends={fee ? `The code sends ${plain(share.amount, bill.asset)} to ${bill.organizer.name}.` : null}
            />
          )}
        </>
      )}
    </div>
  );
}

const busyLabel = (flow: PayFlow) =>
  flow.kind === 'signing' ? 'Approve in your wallet…' : flow.kind === 'confirming' ? 'Confirming…' : 'Checking…';

function FlowMessage({ flow, bill }: { flow: PayFlow; bill: Bill }) {
  switch (flow.kind) {
    case 'idle':
      return null;
    case 'preparing':
      return <p role="status">Checking this Share and your balance…</p>;
    case 'signing':
      return <p role="status">Approve the transaction in your wallet.</p>;
    case 'confirming':
      return (
        <p role="status">
          Sent. Waiting for Solana to confirm. <Receipt signature={flow.signature} />
        </p>
      );
    case 'settled':
      return (
        <p role="status" className="money-in">
          Confirmed. Updating the board. <Receipt signature={flow.signature} />
        </p>
      );
    case 'unconfirmed':
      return (
        <p role="alert" className="notice">
          Sent, but not confirmed yet. It may still arrive, so do not pay again. <Receipt signature={flow.signature} />
        </p>
      );
    case 'rejected':
      return <p role="status">You declined in your wallet. Nothing was sent.</p>;
    case 'failed':
      return (
        <p role="alert" className="error-text">
          {flow.message}
        </p>
      );
    case 'blocked':
      return (
        <p role="alert" className="error-text">
          {blockedMessage(flow.problem, bill)}
        </p>
      );
  }
}

function blockedMessage(problem: Extract<PayFlow, { kind: 'blocked' }>['problem'], bill: Bill): string {
  switch (problem.kind) {
    case 'already-settled':
      return 'This Share is already paid. You were not charged.';
    case 'status-unknown':
      return 'We could not confirm this Share is unpaid. Nothing was sent. Try again shortly.';
    case 'payer-is-organizer':
      return 'This wallet receives the bill. Switch wallets to pay a Share.';
    case 'insufficient-sol':
      return `Not enough SOL. You need about ${plain(problem.needed, 'SOL')} including fees and have ${plain(problem.available, 'SOL')}.`;
    case 'insufficient-token':
      return `Not enough ${bill.asset}. You need ${plain(problem.needed, bill.asset)} and have ${plain(problem.available, bill.asset)}.`;
    case 'below-rent-minimum':
      return `${bill.organizer.name}'s wallet is empty, and Solana needs at least ${plain(problem.minimum, 'SOL')} to open it. This Share is too small to send.`;
  }
}

function Receipt({ signature, label = 'View transaction' }: { signature: string; label?: string }) {
  return (
    <a href={txUrl(signature)} target="_blank" rel="noreferrer">
      {label}
    </a>
  );
}

function Line({ label, units, asset }: { label: string; units: bigint; asset: Bill['asset'] }) {
  return (
    <div className="review-line">
      <dt>{label}</dt>
      <dd>
        <Money units={units} asset={asset} />
      </dd>
    </div>
  );
}

function QrCode({ url, name, sends }: { url: string; name: string; sends: string | null }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    void QRCode.toString(url, { type: 'svg', margin: 2 }).then((svg) => {
      if (live) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    });
    return () => {
      live = false;
    };
  }, [url]);
  return (
    <figure className="qr expand" ref={src ? reveal : undefined}>
      {src ? <img src={src} alt={`Solana Pay QR code for ${name}'s Share`} width={240} height={240} /> : <p>Making code…</p>}
      <figcaption className="muted small">
        Scan once with a wallet set to devnet. {sends} The board updates by itself.
      </figcaption>
      <a href={url}>Open in a wallet on this device</a>
    </figure>
  );
}
