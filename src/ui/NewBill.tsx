import { useWallet } from '@solana/wallet-adapter-react';
import { useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { rememberBill } from '../app/storage';
import { NAME_MAX, TITLE_MAX } from '../domain/bill';
import {
  billFromDraft,
  draftTotal,
  previewSplit,
  removeParticipant,
  type Draft,
  type DraftError,
  type Field,
} from '../domain/draft';
import { billHash } from '../domain/link';
import { MAX_PARTICIPANTS } from '../domain/split';
import { Money, plain } from './bits';
import { useOpenWallet } from './Wallet';

const RULES = [
  ['equal', 'Equally'],
  ['exact', 'Exact amounts'],
  ['percent', 'Percent'],
  ['itemized', 'By item'],
] as const;

const ASSET_OPTIONS = [
  ['USDC', 'USDC'],
  ['SOL', 'SOL'],
] as const;

type Person = Draft['participants'][number] & { key: number };
type Item = Draft['items'][number] & { key: number };
type Form = Omit<Draft, 'participants' | 'items'> & { participants: Person[]; items: Item[] };

const EMPTY: Form = {
  title: '',
  asset: 'USDC',
  total: '',
  organizerName: '',
  rule: 'equal',
  participants: [{ key: 0, name: '', value: '' }],
  items: [{ key: 0, name: '', price: '', people: [] }],
  tax: '',
  tip: '',
};

export function NewBill() {
  const { publicKey } = useWallet();
  const openWallet = useOpenWallet();
  const [form, setForm] = useState(EMPTY);
  const [submitted, setSubmitted] = useState<DraftError | null>(null);
  const nextKey = useRef(1);
  const preview = previewSplit(form);
  const itemized = form.rule === 'itemized';
  const valued = form.rule === 'exact' || form.rule === 'percent';

  const patch = (change: Partial<Form>) => {
    setForm((f) => ({ ...f, ...change }));
    setSubmitted(null);
  };
  const patchPerson = (index: number, change: Partial<Person>) =>
    patch({ participants: form.participants.map((p, i) => (i === index ? { ...p, ...change } : p)) });
  const patchItem = (index: number, change: Partial<Item>) =>
    patch({ items: form.items.map((item, i) => (i === index ? { ...item, ...change } : item)) });

  // A split that cannot add up is shown as soon as it happens, other errors after Create.
  const shown = submitted ?? (!preview.ok && preview.error.field === 'split' ? preview.error : null);
  const errorFor = (field: Field) => (shown?.field === field ? shown.message : undefined);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!publicKey) return openWallet();
    const result = billFromDraft(form, publicKey.toBase58());
    if (!result.ok) {
      setSubmitted(result.error);
      event.currentTarget.querySelector<HTMLElement>(`[data-field="${result.error.field}"]`)?.focus();
      return;
    }
    rememberBill(result.value, 'organizer');
    window.location.hash = billHash(result.value);
  };

  return (
    <form className="form" onSubmit={submit} noValidate>
      <h1 className="page-title">New bill</h1>

      <TextField
        id="title"
        label="What was it for?"
        placeholder="Dinner on Friday"
        maxLength={TITLE_MAX}
        value={form.title}
        error={errorFor('title')}
        onChange={(e) => patch({ title: e.target.value })}
      />

      <div className="field">
        {itemized ? (
          <>
            <span className="label">Total from items, tax and tip</span>
            <p className="total-readout">
              <Money units={draftTotal(form)} asset={form.asset} hero />
            </p>
          </>
        ) : (
          <>
            <label htmlFor="total">Total you paid</label>
            <input
              id="total"
              data-field="total"
              name="total"
              className="total-input"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={form.total}
              aria-invalid={errorFor('total') ? true : undefined}
              aria-describedby={errorFor('total') ? 'total-error' : undefined}
              onChange={(e) => patch({ total: e.target.value })}
            />
            <FieldError id="total-error" message={errorFor('total')} />
          </>
        )}
        <Segmented
          legend="Currency"
          name="asset"
          options={ASSET_OPTIONS}
          value={form.asset}
          onChange={(asset) => patch({ asset })}
        />
      </div>

      <TextField
        id="organizer"
        label="Your name"
        autoComplete="given-name"
        maxLength={NAME_MAX}
        value={form.organizerName}
        error={errorFor('organizer')}
        onChange={(e) => patch({ organizerName: e.target.value })}
      />

      <Segmented legend="Split" name="rule" options={RULES} value={form.rule} onChange={(rule) => patch({ rule })} />

      <fieldset className="people">
        <legend>Who owes you?</legend>
        <ul className="stack">
          {form.participants.map((person, i) => (
            <li key={person.key} className="person">
              <div className="person-inputs">
                <input
                  data-field={`name-${i}`}
                  name={`participant-${i}`}
                  className="grow"
                  aria-label={`Participant ${i + 1} name`}
                  aria-invalid={errorFor(`name-${i}`) ? true : undefined}
                  placeholder="Name"
                  maxLength={NAME_MAX}
                  value={person.name}
                  onChange={(e) => patchPerson(i, { name: e.target.value })}
                />
                {valued && (
                  <input
                    data-field={`value-${i}`}
                    name={`value-${i}`}
                    className="value-input"
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={`Participant ${i + 1} ${form.rule === 'exact' ? `amount in ${form.asset}` : 'percent'}`}
                    aria-invalid={errorFor(`value-${i}`) ? true : undefined}
                    placeholder={form.rule === 'exact' ? '0.00' : '%'}
                    value={person.value}
                    onChange={(e) => patchPerson(i, { value: e.target.value })}
                  />
                )}
                <button
                  type="button"
                  className="btn btn-quiet btn-icon"
                  aria-label={`Remove Participant ${i + 1}`}
                  disabled={form.participants.length === 1}
                  onClick={() => patch(removeParticipant(form, i))}
                >
                  ×
                </button>
              </div>
              <FieldError message={errorFor(`name-${i}`) ?? errorFor(`value-${i}`)} />
              {preview.ok && <p className="muted small">Owes {plain(preview.value.shares[i]!, form.asset)}</p>}
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="btn"
          disabled={form.participants.length >= MAX_PARTICIPANTS}
          onClick={() => patch({ participants: [...form.participants, { key: nextKey.current++, name: '', value: '' }] })}
        >
          Add person
        </button>
      </fieldset>

      {itemized && (
        <fieldset className="items">
          <legend>What was on the bill?</legend>
          <ul className="stack">
            {form.items.map((item, i) => (
              <li key={item.key} className="item">
                <div className="person-inputs">
                  <input
                    name={`item-${i}`}
                    className="grow"
                    aria-label={`Item ${i + 1} name`}
                    placeholder="Item"
                    maxLength={NAME_MAX}
                    value={item.name}
                    onChange={(e) => patchItem(i, { name: e.target.value })}
                  />
                  <input
                    data-field={`price-${i}`}
                    name={`price-${i}`}
                    className="value-input"
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={`Item ${i + 1} price in ${form.asset}`}
                    aria-invalid={errorFor(`price-${i}`) ? true : undefined}
                    placeholder="0.00"
                    value={item.price}
                    onChange={(e) => patchItem(i, { price: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn btn-quiet btn-icon"
                    aria-label={`Remove item ${i + 1}`}
                    disabled={form.items.length === 1}
                    onClick={() => patch({ items: form.items.filter((_, j) => j !== i) })}
                  >
                    ×
                  </button>
                </div>
                <div className="chips" role="group" aria-label={`Who had item ${i + 1}`}>
                  {['You', ...form.participants.map((p, n) => p.name.trim() || `Person ${n + 1}`)].map((name, slot) => {
                    const on = item.people.includes(slot);
                    return (
                      <button
                        key={slot === 0 ? 'you' : form.participants[slot - 1]!.key}
                        type="button"
                        className="chip"
                        data-field={slot === 0 ? `people-${i}` : undefined}
                        aria-pressed={on}
                        onClick={() =>
                          patchItem(i, { people: on ? item.people.filter((p) => p !== slot) : [...item.people, slot] })
                        }
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
                <FieldError message={errorFor(`price-${i}`) ?? errorFor(`people-${i}`)} />
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="btn"
            onClick={() => patch({ items: [...form.items, { key: nextKey.current++, name: '', price: '', people: [] }] })}
          >
            Add item
          </button>
          <div className="charges">
            {(['tax', 'tip'] as const).map((key) => (
              <TextField
                key={key}
                id={key}
                label={key === 'tax' ? 'Tax' : 'Tip'}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={form[key]}
                error={errorFor(key)}
                onChange={(e) => patch({ [key]: e.target.value })}
              />
            ))}
          </div>
          <p className="muted small">
            Tax and tip follow what each person had. People see only their amount. The item list is not saved and is not
            in the bill link.
          </p>
        </fieldset>
      )}

      <div className="summary">
        {itemized && !preview.ok && !shown && <p className="muted small">{preview.error.message}</p>}
        {preview.ok && (
          <p>
            Your own part, not collected: <Money units={preview.value.organizer} asset={form.asset} />
          </p>
        )}
        <FieldError message={errorFor('split')} />
        <p className="muted small">
          {publicKey ? (
            <>
              Payments go to your connected wallet <span className="address">{publicKey.toBase58()}</span>
            </>
          ) : (
            'Connect the wallet that should receive the money.'
          )}
        </p>
        <p className="muted small">A bill cannot be edited after you share it.</p>
      </div>

      <div className="action-bar">
        <button type="submit" className="btn btn-primary btn-large">
          {publicKey ? 'Create bill' : 'Connect wallet'}
        </button>
      </div>
    </form>
  );
}

function FieldError({ id, message }: { id?: string; message?: string }) {
  return message ? (
    <p id={id} role="alert" className="error-text">
      {message}
    </p>
  ) : null;
}

function TextField({
  id,
  label,
  error,
  ...input
}: { id: Field; label: string; error?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        data-field={id}
        name={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        {...input}
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

function Segmented<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange(value: T): void;
}) {
  return (
    <fieldset className="segmented">
      <legend>{legend}</legend>
      <div>
        {options.map(([option, label]) => (
          <label key={option}>
            <input type="radio" name={name} checked={value === option} onChange={() => onChange(option)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
