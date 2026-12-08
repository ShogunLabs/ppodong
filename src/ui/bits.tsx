import { useState, type CSSProperties, type ReactNode } from 'react';
import { useCountUp } from '../app/countUp';
import { ASSETS, type Asset } from '../domain/asset';
import { formatGrouped } from '../domain/money';

export const shortAddress = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;

/** An amount inside a sentence or button label, grouped like the numerals. */
export const plain = (units: bigint, asset: Asset) => {
  const { whole, fraction } = formatGrouped(units, ASSETS[asset].decimals);
  return `${whole}.${fraction} ${asset}`;
};

/** Position in a list, for the staggered entrance. */
export const stagger = (index: number) => ({ '--i': index }) as CSSProperties;

/** A visual count-up. Hide it from assistive tech and announce the final amount separately. */
export function CountUp({ units, asset }: { units: bigint; asset: Asset }) {
  const shown = useCountUp(units);
  if (shown === units) return plain(units, asset);
  const { decimals } = ASSETS[asset];
  const places = formatGrouped(units, decimals).fraction.length;
  const { whole, fraction } = formatGrouped(shown, decimals);
  // Same number of decimals on every frame, so the text does not jitter.
  return `${whole}.${fraction.padEnd(places, '0').slice(0, places)} ${asset}`;
}

export function Money({ units, asset, hero = false }: { units: bigint; asset: Asset; hero?: boolean }) {
  const { whole, fraction } = formatGrouped(units, ASSETS[asset].decimals);
  // The hero size shrinks with the digit count so any u64 amount fits a phone.
  const style = hero ? ({ '--digits': whole.length + fraction.length + 3 } as CSSProperties) : undefined;
  return (
    <span className={hero ? 'money money-hero' : 'money'} style={style}>
      {whole}
      <span className="money-fraction">.{fraction}</span> <span className="money-asset">{asset}</span>
    </span>
  );
}

export function CopyButton({ text, children, className = 'btn' }: { text: string; children: ReactNode; className?: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      setState('failed');
    }
    setTimeout(() => setState('idle'), 2500);
  };
  return (
    <button type="button" className={className} onClick={copy}>
      <span aria-live="polite">
        {state === 'copied' ? 'Copied' : state === 'failed' ? 'Could not copy' : children}
      </span>
    </button>
  );
}
