import { describe, expect, test } from 'bun:test';
import { AccountLayout, AccountState, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { PublicKey, SystemProgram, type AccountInfo } from '@solana/web3.js';
import { Buffer } from 'buffer';
import { createBill } from '../domain/bill';
import type { FeeConfig } from '../domain/fee';
import { loadFee, type FeeRpc } from './feeData';

const TREASURY = '4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T';
const USDC = new PublicKey('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU');
const config = { address: TREASURY, bps: 100 } as FeeConfig;

function bill(asset: 'SOL' | 'USDC') {
  const result = createBill({
    title: 'Dinner',
    asset,
    total: 20_000_000n,
    organizerName: 'Mina',
    organizerWallet: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
    participantNames: ['Joon'],
    rule: { kind: 'equal' },
  });
  if (!result.ok) throw new Error('fixture');
  return result.value;
}

const account = (owner: PublicKey, data: Buffer = Buffer.alloc(0), lamports = 2_000_000): AccountInfo<Buffer> => ({
  owner,
  data,
  lamports,
  executable: false,
});

function tokenAccount(state: AccountState): AccountInfo<Buffer> {
  const data = Buffer.alloc(AccountLayout.span);
  AccountLayout.encode(
    {
      mint: USDC,
      owner: new PublicKey(TREASURY),
      amount: 0n,
      delegateOption: 0,
      delegate: PublicKey.default,
      state,
      isNativeOption: 0,
      isNative: 0n,
      delegatedAmount: 0n,
      closeAuthorityOption: 0,
      closeAuthority: PublicKey.default,
    },
    data,
  );
  return account(TOKEN_PROGRAM_ID, data);
}

const rpc = (accounts: Record<string, AccountInfo<Buffer>>): FeeRpc => ({
  getAccountInfo: async (key: PublicKey) => accounts[key.toBase58()] ?? null,
  getMinimumBalanceForRentExemption: async () => 890_880,
});

const ata = getAssociatedTokenAddressSync(USDC, new PublicKey(TREASURY), true).toBase58();

const fee = (asset: 'SOL' | 'USDC', accounts: Record<string, AccountInfo<Buffer>>) => {
  const b = bill(asset);
  return loadFee(rpc(accounts), config, b, b.shares[0]!, null);
};

describe('loadFee', () => {
  test('SOL: charges when the fee address is a funded wallet', async () => {
    expect((await fee('SOL', { [TREASURY]: account(SystemProgram.programId) }))?.amount).toBe(100_000n);
  });

  test('SOL: skips an unfunded fee address and one that is not a plain wallet', async () => {
    expect(await fee('SOL', {})).toBeNull();
    expect(await fee('SOL', { [TREASURY]: account(TOKEN_PROGRAM_ID) })).toBeNull();
  });

  test('USDC: charges only into an existing, usable token account', async () => {
    expect((await fee('USDC', { [ata]: tokenAccount(AccountState.Initialized) }))?.amount).toBe(100_000n);
    expect(await fee('USDC', {})).toBeNull();
    expect(await fee('USDC', { [ata]: tokenAccount(AccountState.Frozen) })).toBeNull();
  });

  test('SOL: skips the fee when the payer only has enough for the Share', async () => {
    const payer = new PublicKey('HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH');
    const b = bill('SOL');
    const withPayer = (lamports: number) =>
      loadFee(
        rpc({
          [TREASURY]: account(SystemProgram.programId),
          [payer.toBase58()]: account(SystemProgram.programId, Buffer.alloc(0), lamports),
        }),
        config,
        b,
        b.shares[0]!,
        payer,
      );
    // Share 10,000,000 + reserve 20,000 + rent 890,880 = 10,910,880
    expect(await withPayer(10_910_880)).toBeNull();
    expect((await withPayer(11_010_880))?.amount).toBe(100_000n);
  });

  test('skips the fee when the lookup fails', async () => {
    const b = bill('SOL');
    const down: FeeRpc = {
      getAccountInfo: async () => {
        throw new Error('429 Too Many Requests');
      },
      getMinimumBalanceForRentExemption: async () => 890_880,
    };
    expect(await loadFee(down, config, b, b.shares[0]!, null)).toBeNull();
  });
});
