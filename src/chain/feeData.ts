import { getAssociatedTokenAddressSync, unpackAccount } from '@solana/spl-token';
import { PublicKey, SystemProgram, type Connection } from '@solana/web3.js';
import { ASSETS } from '../domain/asset';
import type { Bill, Share } from '../domain/bill';
import { decideFee, type FeeConfig, type ServiceFee } from '../domain/fee';

export type FeeRpc = Pick<Connection, 'getAccountInfo' | 'getMinimumBalanceForRentExemption'>;

/** A lookup slower than this is treated as failed, so the fee can never hold up a Payment. */
const LOOKUP_MS = 5_000;

/**
 * Reads what the chain says about the fee address and decides the fee for one Share. Any
 * failure means no fee.
 */
export async function loadFee(
  rpc: FeeRpc,
  config: FeeConfig,
  bill: Bill,
  share: Share,
  payer: PublicKey | null,
): Promise<ServiceFee | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const gaveUp = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), LOOKUP_MS);
  });
  try {
    return await Promise.race([lookUp(rpc, config, bill, share, payer), gaveUp]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function lookUp(
  rpc: FeeRpc,
  config: FeeConfig,
  bill: Bill,
  share: Share,
  payer: PublicKey | null,
): Promise<ServiceFee | null> {
  const owner = new PublicKey(config.address);
  const { mint } = ASSETS[bill.asset];
  const facts = {
    asset: bill.asset,
    shareAmount: share.amount,
    payer: payer?.toBase58() ?? null,
    feeLamports: 0n,
    rentExemptMinimum: 0n,
    feeTokenAccountExists: false,
  };

  if (mint === null) {
    const [account, rent] = await Promise.all([
      rpc.getAccountInfo(owner, 'confirmed'),
      rpc.getMinimumBalanceForRentExemption(0),
    ]);
    // A program or data account may refuse the transfer, which would sink the whole Payment.
    if (account && (account.executable || !account.owner.equals(SystemProgram.programId))) return null;
    return decideFee(config, { ...facts, feeLamports: BigInt(account?.lamports ?? 0), rentExemptMinimum: BigInt(rent) });
  }

  const address = getAssociatedTokenAddressSync(new PublicKey(mint), owner, true);
  const info = await rpc.getAccountInfo(address, 'confirmed');
  if (!info) return null;
  const token = unpackAccount(address, info);
  return decideFee(config, { ...facts, feeTokenAccountExists: token.isInitialized && !token.isFrozen });
}
