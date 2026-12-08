import { describe, expect, test } from 'bun:test';
import { createBill } from './bill';
import { transferRequestUrl } from './solanaPay';

const ORGANIZER = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';
const REF = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

function bill(asset: 'SOL' | 'USDC', total: bigint) {
  const result = createBill(
    {
      title: 'Taxi & tolls',
      asset,
      total,
      organizerName: 'Mina',
      organizerWallet: ORGANIZER,
      participantNames: ['Joon'],
      rule: { kind: 'equal' },
    },
    { id: () => 'Bi11Rd42', reference: () => REF, now: () => 0 },
  );
  if (!result.ok) throw new Error('fixture');
  return result.value;
}

describe('transferRequestUrl', () => {
  test('a SOL Share becomes a Solana Pay transfer request in decimal SOL', () => {
    const b = bill('SOL', 50_000_000n);
    expect(transferRequestUrl(b, b.shares[0]!)).toBe(
      `solana:${ORGANIZER}?amount=0.025&reference=${REF}` +
        `&label=ppodong&message=Taxi%20%26%20tolls%20%C2%B7%20Joon&memo=ppodong%3ABi11Rd42%3A${REF}`,
    );
  });

  test('a USDC Share names the token mint', () => {
    const b = bill('USDC', 25_000_000n);
    expect(transferRequestUrl(b, b.shares[0]!)).toBe(
      `solana:${ORGANIZER}?amount=12.5&spl-token=4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU&reference=${REF}` +
        `&label=ppodong&message=Taxi%20%26%20tolls%20%C2%B7%20Joon&memo=ppodong%3ABi11Rd42%3A${REF}`,
    );
  });
});
