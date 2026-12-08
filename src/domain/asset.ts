export type Asset = 'SOL' | 'USDC';

/** `step` is the smallest amount an equal or percent split hands out, in base units. */
type AssetInfo = { decimals: number; mint: string | null; step: bigint };

/** Devnet only. Mainnet is a deliberate later step (docs/MVP.md). */
export const ASSETS: Record<Asset, AssetInfo> = {
  SOL: { decimals: 9, mint: null, step: 10_000n },
  USDC: { decimals: 6, mint: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU', step: 10_000n },
};

export const isAsset = (value: unknown): value is Asset => value === 'SOL' || value === 'USDC';
