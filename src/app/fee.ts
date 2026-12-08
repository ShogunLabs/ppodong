import type { PublicKey } from '@solana/web3.js';
import { useEffect, useState } from 'react';
import { loadFee } from '../chain/feeData';
import { memoFor, type Bill, type Share } from '../domain/bill';
import { parseFeeConfig, type ServiceFee } from '../domain/fee';
import { connection } from './chain';

/** Fixed at build time. A Bill link can never set or change it. */
const FEE = parseFeeConfig(import.meta.env.VITE_FEE_ADDRESS, import.meta.env.VITE_FEE_BPS);

/**
 * The fee for one view of one Share. undefined while it is being decided. The same value
 * is shown, preflighted and signed. Bump `attempt` to decide again.
 */
export function useServiceFee(
  bill: Bill,
  share: Share,
  payer: PublicKey | null,
  attempt: number,
): ServiceFee | null | undefined {
  const key = `${memoFor(bill, share)}|${payer?.toBase58() ?? ''}|${attempt}`;
  const [decided, setDecided] = useState<{ key: string; fee: ServiceFee | null }>();

  useEffect(() => {
    if (!FEE) return;
    let live = true;
    void loadFee(connection, FEE, bill, share, payer).then((fee) => {
      if (live) setDecided({ key, fee });
    });
    return () => {
      live = false;
    };
  }, [key]);

  if (!FEE) return null;
  return decided?.key === key ? decided.fee : undefined;
}
