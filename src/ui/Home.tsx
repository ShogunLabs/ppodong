import { useState } from 'react';
import { loadHistory } from '../app/storage';
import { billTotal } from '../domain/bill';
import { billHash } from '../domain/link';
import { Money, stagger } from './bits';

const date = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export function Home() {
  const [history] = useState(loadHistory);
  return (
    <>
      <section className="hero">
        <h1 className="display">
          Split the bill.
          <br />
          Get paid back.
        </h1>
        <p className="lede">Make a bill, send one link, and watch each person pay in SOL or USDC. No account needed.</p>
        <div className="action-bar">
          <a className="btn btn-primary btn-large" href="#/new">
            New bill
          </a>
        </div>
      </section>

      <section aria-labelledby="history-title">
        <h2 id="history-title" className="section-title">
          Your bills
        </h2>
        {history.length === 0 ? (
          <div className="empty">
            <p className="strong">No bills yet</p>
            <p className="muted">Bills you make or open in this browser show up here.</p>
          </div>
        ) : (
          <ul className="list">
            {history.map(({ bill, role }, index) => (
              <li key={bill.id} style={stagger(Math.min(index, 8))}>
                <a className="list-row" href={billHash(bill)}>
                  <span className="grow">
                    <span className="strong">{bill.title}</span>
                    <span className="muted small">
                      {role === 'organizer' ? 'You organized' : `${bill.organizer.name} organized`} ·{' '}
                      {date.format(bill.createdAt)}
                    </span>
                  </span>
                  <Money units={billTotal(bill)} asset={bill.asset} />
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
