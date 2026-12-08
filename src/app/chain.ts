import { Connection } from '@solana/web3.js';
import { createScanner } from '../chain/scan';

const RPC_URL: string = import.meta.env.VITE_RPC_URL || 'https://api.devnet.solana.com';

/** Rate limits surface as errors so polling can back off instead of retrying in a tight loop. */
export const connection = new Connection(RPC_URL, { commitment: 'confirmed', disableRetryOnRateLimit: true });

export const scan = createScanner(connection);

export const txUrl = (signature: string) => `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
