import { ASSETS } from './asset';
import { memoFor, type Bill, type Share } from './bill';
import { formatAmount } from './money';

/**
 * Solana Pay transfer request for one Share:
 * solana:<recipient>?amount=&spl-token=&reference=&label=&message=&memo=
 * The amount is in whole units (SOL, USDC), never base units or exponent notation.
 */
export function transferRequestUrl(bill: Bill, share: Share): string {
  const { decimals, mint } = ASSETS[bill.asset];
  const params: Array<[string, string]> = [['amount', formatAmount(share.amount, decimals)]];
  if (mint) params.push(['spl-token', mint]);
  params.push(
    ['reference', share.reference],
    ['label', 'ppodong'],
    ['message', `${bill.title} · ${share.name}`],
    ['memo', memoFor(bill, share)],
  );
  return `solana:${bill.organizer.wallet}?${params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}
