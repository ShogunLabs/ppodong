import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { PublicKey, type Connection } from '@solana/web3.js';
import { ASSETS } from '../domain/asset';
import type { Bill, Share } from '../domain/bill';
import type { PreflightInput } from '../domain/preflight';

/** Base fee for one signature plus headroom for a wallet-added priority fee. */
export const FEE_RESERVE = 20_000n;
const TOKEN_ACCOUNT_SIZE = 165;

export async function loadPreflight(
  connection: Connection,
  bill: Bill,
  share: Share,
  payer: PublicKey,
  serviceFee = 0n,
): Promise<PreflightInput> {
  const organizer = new PublicKey(bill.organizer.wallet);
  const { mint } = ASSETS[bill.asset];
  const [payerLamports, organizerLamports, rentExemptMinimum, tokenAccountRent] = await Promise.all([
    connection.getBalance(payer, 'confirmed'),
    connection.getBalance(organizer, 'confirmed'),
    connection.getMinimumBalanceForRentExemption(0),
    connection.getMinimumBalanceForRentExemption(TOKEN_ACCOUNT_SIZE),
  ]);

  let payerTokenUnits: bigint | null = null;
  let organizerHasTokenAccount = false;
  if (mint) {
    const mintKey = new PublicKey(mint);
    const [payerAccount, organizerAccount] = await connection.getMultipleParsedAccounts(
      [getAssociatedTokenAddressSync(mintKey, payer, true), getAssociatedTokenAddressSync(mintKey, organizer, true)],
      { commitment: 'confirmed' },
    ).then((r) => r.value);
    const data = payerAccount?.data;
    if (data && 'parsed' in data) payerTokenUnits = BigInt(data.parsed?.info?.tokenAmount?.amount ?? '0');
    organizerHasTokenAccount = organizerAccount != null;
  }

  return {
    asset: bill.asset,
    amount: share.amount,
    serviceFee,
    payer: payer.toBase58(),
    organizer: bill.organizer.wallet,
    payerLamports: BigInt(payerLamports),
    payerTokenUnits,
    organizerLamports: BigInt(organizerLamports),
    organizerHasTokenAccount,
    rentExemptMinimum: BigInt(rentExemptMinimum),
    tokenAccountRent: BigInt(tokenAccountRent),
    feeLamports: FEE_RESERVE,
  };
}
