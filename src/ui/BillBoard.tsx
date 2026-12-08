import { useWallet } from '@solana/wallet-adapter-react';
import { useEffect, useMemo, useState } from 'react';
import { txUrl } from '../app/chain';
import { celebrationStore, loadHistory, rememberBill } from '../app/storage';
import { useStatuses } from '../app/useStatuses';
import { billTotal, type Bill } from '../domain/bill';
import { billHash, decodeBill, type LinkError } from '../domain/link';
import { progress, type ShareStatus } from '../domain/status';
import { CopyButton, CountUp, Money, plain, stagger } from './bits';
import { PayPanel } from './PayPanel';

export function BillScreen({ payload }: { payload: string }) {
  const decoded = useMemo(() => decodeBill(payload), [payload]);
  if (!decoded.ok) return <BrokenLink error={decoded.error} />;
  return <Board key={payload} bill={decoded.value} />;
}

function BrokenLink({ error }: { error: LinkError }) {
  return (
    <section className="hero">
      <h1 className="page-title">This bill link does not work</h1>
      <p className="lede">
        {error.kind === 'unsupported-version'
          ? 'It was made by a newer version of ppodong. Reload the page and try again.'
          : 'It looks cut off or changed. Ask the sender for the full link.'}
      </p>
      <div className="action-bar">
        <a className="btn btn-primary btn-large" href="#/">
          Go home
        </a>
      </div>
    </section>
  );
}

const CHECKING: ShareStatus = { kind: 'checking' };

function Board({ bill }: { bill: Bill }) {
  const { publicKey } = useWallet();
  const { statuses, refresh } = useStatuses(bill);
  const [open, setOpen] = useState<string | null>(null);
  const [organized] = useState(() => loadHistory().some((e) => e.bill.id === bill.id && e.role === 'organizer'));
  const isOrganizer = organized || publicKey?.toBase58() === bill.organizer.wallet;
  const { owed, collected, settledCount, complete } = progress(bill, statuses);
  const unknown = bill.shares.some((s) => statuses.get(s.reference)?.kind === 'error');
  const percent = Number((collected * 100n) / owed);
  const link = `${window.location.origin}${window.location.pathname}${billHash(bill)}`;
  const [celebrated] = useState(() => celebrationStore(bill.id).seen());
  const paid = complete ? 'Bill settled' : `${settledCount} of ${bill.shares.length} paid`;

  useEffect(() => {
    if (complete) celebrationStore(bill.id).mark();
  }, [bill, complete]);

  useEffect(() => {
    rememberBill(bill, isOrganizer ? 'organizer' : 'participant');
  }, [bill, isOrganizer]);

  const share = () => navigator.share({ title: bill.title, url: link }).catch(() => {});

  return (
    <>
      <section className="board-head">
        <h1 className="page-title">{bill.title}</h1>
        <p className="muted">{bill.organizer.name} paid the bill</p>
        <p className="total">
          <Money units={billTotal(bill)} asset={bill.asset} hero />
        </p>
        {complete && !celebrated && <Celebration />}
        <div
          className="progress"
          role="progressbar"
          aria-label="Collected"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={`${plain(collected, bill.asset)} of ${plain(owed, bill.asset)}`}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
        <p aria-hidden="true">
          <span className={collected > 0n ? 'money-in strong' : 'strong'}>
            <CountUp units={collected} asset={bill.asset} />
          </span>{' '}
          of {plain(owed, bill.asset)} collected · {paid}
        </p>
        <p className="visually-hidden" aria-live="polite">
          {plain(collected, bill.asset)} of {plain(owed, bill.asset)} collected · {paid}
        </p>
        {unknown && (
          <p role="alert" className="notice">
            Solana devnet is not answering, so payment status may be out of date. Retrying automatically.
          </p>
        )}
        {/* The Organizer's one action is sharing; an open Share panel takes the pinned slot over. */}
        <div className={isOrganizer && open === null ? 'action-bar row' : 'row'}>
          <CopyButton text={link} className={isOrganizer ? 'btn btn-primary' : 'btn'}>
            Copy bill link
          </CopyButton>
          {'share' in navigator && (
            <button type="button" className="btn" onClick={share}>
              Share
            </button>
          )}
        </div>
      </section>

      <section aria-labelledby="shares-title">
        <h2 id="shares-title" className="section-title">
          {complete ? 'Everyone has paid' : 'Pick your name to pay'}
        </h2>
        <ul className="list">
          {bill.shares.map((s, index) => {
            const status = statuses.get(s.reference) ?? CHECKING;
            const expanded = open === s.reference;
            return (
              <li key={s.reference} style={stagger(index)}>
                <button
                  type="button"
                  className={status.kind === 'settled' ? 'list-row list-row-settled' : 'list-row'}
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? null : s.reference)}
                >
                  <Avatar name={s.name} settled={status.kind === 'settled'} />
                  <span className="grow">
                    <span className="strong">{s.name}</span>
                    <StatusLabel status={status} />
                  </span>
                  <Money units={s.amount} asset={bill.asset} />
                </button>
                {status.kind === 'settled' && !expanded && (
                  <a className="receipt small" href={txUrl(status.signature)} target="_blank" rel="noreferrer">
                    Receipt<span className="visually-hidden"> for {s.name}</span>
                  </a>
                )}
                {expanded && <PayPanel bill={bill} share={s} status={status} onChange={refresh} />}
              </li>
            );
          })}
          <li className="list-row" style={stagger(bill.shares.length)}>
            <Avatar name={bill.organizer.name} />
            <span className="grow">
              <span className="strong">{bill.organizer.name}</span>
              <span className="muted small">Paid up front, not collected</span>
            </span>
            <Money units={bill.organizer.amount} asset={bill.asset} />
          </li>
        </ul>
        <p className="muted small">
          Payments go to <span className="address">{bill.organizer.wallet}</span>
        </p>
      </section>
    </>
  );
}

function Avatar({ name, settled = false }: { name: string; settled?: boolean }) {
  return (
    <span className={settled ? 'avatar avatar-settled' : 'avatar'} aria-hidden="true">
      {settled ? (
        <svg className="check" viewBox="0 0 24 24" width="20" height="20">
          <path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1" />
        </svg>
      ) : (
        [...name][0]!.toUpperCase()
      )}
    </span>
  );
}

/** One short burst when the whole Bill settles. Invisible once it ends, or with reduced motion. */
function Celebration() {
  return (
    <div className="celebrate" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} style={stagger(i)} />
      ))}
    </div>
  );
}

function StatusLabel({ status }: { status: ShareStatus }) {
  switch (status.kind) {
    case 'checking':
      return <span className="muted small">Checking…</span>;
    case 'unpaid':
      return <span className="muted small">Not paid yet</span>;
    case 'settled':
      return <span className="money-in small strong">Paid</span>;
    case 'error':
      return <span className="warn-text small">Status unknown</span>;
  }
}
