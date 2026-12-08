# ppodong

Split a bill, send one link, get paid back on Solana. **Devnet only.**

One person pays the bill and shares a link. Everyone else opens it, picks their name and pays in SOL or USDC, from a browser wallet or by scanning a QR code. The board marks each Share paid by reading the chain. There is no backend, no account and no custom program.

<p align="center">
  <img src="docs/screenshots/board-mobile-light.png" width="32%" alt="Bill board on a phone showing 2 of 3 people paid">
  <img src="docs/screenshots/pay-mobile-dark.png" width="32%" alt="Pay panel in dark mode showing the Share, service fee and total">
  <img src="docs/screenshots/itemized-mobile-light.png" width="32%" alt="Splitting by item, with tax and tip">
</p>

<p align="center">
  <img src="docs/screenshots/home-empty-desktop-light.png" width="80%" alt="Home screen on desktop">
</p>

## Features

- Split equally, by exact amount, by percent, or by item with tax and tip
- SOL or USDC
- One shareable Bill link
- Pay with any Wallet Standard wallet, or by Solana Pay QR
- Live board with progress and a receipt link for each Payment
- Optional service fee for whoever hosts the app, off by default
- Bill history in your browser, light and dark themes, reduced motion support

SOL Payments, with and without the fee, have been sent and detected on devnet. A real USDC Payment, a wallet extension and QR scanning have not been tested yet.

The full feature list, design direction and test seams are in [docs/MVP.md](docs/MVP.md). Terms are in [GLOSSARY.md](GLOSSARY.md).

## Run

Needs [Bun](https://bun.sh) 1.3.

```sh
bun install
bun run dev
```

Use a Wallet Standard wallet (Phantom, Solflare and others) set to devnet.

`VITE_RPC_URL` picks the devnet RPC. The default is `https://api.devnet.solana.com`, which rate limits. Put your own in `.env.local`.

## Service fee

Off by default. To turn it on, set both values in `.env.local` (see [.env.example](.env.example)) and rebuild:

```sh
VITE_FEE_ADDRESS=<your devnet wallet>
VITE_FEE_BPS=50          # 0.5%. Whole number, 1 to 100
```

If either value is missing or invalid, there is no fee. A Bill link cannot set or change it.

The fee is added on top, so the Organizer still receives the exact Share. The pay panel shows the Share, the fee and the total before anything is signed. It is rounded down to a whole cent (0.00001 for SOL), and skipped when it could make a Payment fail:

- SOL: the fee address would still hold less than the rent minimum (about 0.00089 SOL).
- USDC: the fee wallet has no USDC token account. Payers are never asked to create it.
- The payer is the fee address, or the lookup fails or takes over 5 seconds. A rate-limited RPC therefore loses fees, so use your own in production.

A payer who can cover the Share but not the Share plus the fee pays no fee.

Before you rely on it:

- **It is easy to avoid.** QR and Solana Pay payments carry no fee, and anyone can build the transfer themselves. The check that marks a Share paid does not require it.
- **Devnet only.** It moves test funds and earns nothing.
- **Get legal advice before charging real users.** A fee on a payment can change how the app is regulated. See [docs/research/us-canada.md](docs/research/us-canada.md) and [docs/research/revenue.md](docs/research/revenue.md).

## Test

```sh
bun test src        # or: bun run test
bun run typecheck
bun run build
```

## Devnet end to end

```sh
bun run e2e
```

Without a funded key this runs only the free checks: Bill link round trip, an unpaid status read, the empty-wallet preflight, the transaction shape, and an unsigned devnet simulation of SOL and USDC Payments, with and without a service fee. It then exits with code 2 and `NEEDS FUNDED KEY`. That is not a pass.

For the full run (send, confirm, detect):

1. Make a throwaway key. Never use a key that holds real funds.

   ```sh
   bun -e "const {Keypair}=require('@solana/web3.js'); const k=Keypair.generate(); console.log(k.publicKey.toBase58()); console.log(JSON.stringify([...k.secretKey]))"
   ```

2. Open [faucet.solana.com](https://faucet.solana.com) in a browser, pick devnet, and send SOL to the printed address. The `requestAirdrop` RPC call is closed on the public devnet, so the script cannot do this itself. 0.1 SOL covers several runs.

3. Run with the secret (the JSON byte array or base58):

   ```sh
   E2E_PAYER_SECRET='[1,2,...]' bun run e2e
   ```

   PowerShell: `$env:E2E_PAYER_SECRET='[1,2,...]'; bun run e2e`

Each run pays 0.01 SOL to a throwaway Organizer address.

To try USDC in the app, get devnet USDC from [faucet.circle.com](https://faucet.circle.com).

## Deploy

The app is a static site with no backend.

```sh
bun run build
```

Upload `dist/` to any static host. Asset paths are relative and routing uses the URL hash, so it works in a subfolder with no rewrite rules. `VITE_RPC_URL` is read at build time and is visible to anyone, so don't put a secret API key in it without domain restrictions. Serve over HTTPS, which copy and share need.

## Layout

| Path | Holds |
|------|-------|
| `src/domain/` | Pure rules: money, split, Bill, Bill link, payment check, preflight, fee |
| `src/chain/` | RPC work: build, scan, confirm, and the pay sequence |
| `src/app/`, `src/ui/` | Routing, storage, polling and screens |
| `scripts/devnet-e2e.ts` | The devnet check |

## Limits

- Devnet only. Nothing here has been audited.
- Anyone can craft a Bill link with any recipient. Check the address and trust the sender. See [ADR 0001](docs/adr/0001-no-custom-program-for-mvp.md).
- A Bill cannot be edited. Make a new one.
- History lives in one browser's local storage.
- The app cannot stop a second payment made by scanning the same QR code twice, or from two devices at once. Wallet payments from this browser are re-checked before signing.
- If a transaction sent from this browser confirms but fails the payment check, for example because the wallet rewrote it, Pay stays off for that Share here. Check the transaction on the explorer.
- A Payment must arrive in one transaction with the Share's memo. A manual transfer, or a QR wallet that drops the memo, will not mark the Share paid.
- Shares smaller than the rent minimum (about 0.00089 SOL) cannot be sent to an Organizer wallet that holds no SOL.
