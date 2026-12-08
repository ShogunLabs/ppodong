import { Buffer } from 'buffer';

// @solana/spl-token and web3.js expect Node's Buffer global. Import this before them.
globalThis.Buffer ??= Buffer;
