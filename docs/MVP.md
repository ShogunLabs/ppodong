# ppodong MVP

Split a bill, send one link, get paid back on Solana. Terms are defined in [GLOSSARY.md](../GLOSSARY.md).

## Core loop

1. The Organizer connects a wallet and creates a Bill.
2. The Organizer sends the Bill link.
3. Each Participant opens it, picks their name, and pays by wallet or QR.
4. Everyone watches the same board fill up until the Bill is settled.

## In the MVP

| # | Feature | Done when |
|---|---------|-----------|
| 1 | Connect any Wallet Standard wallet | Connect, show short address, disconnect |
| 2 | Create a Bill | Title, total, SOL or USDC, Organizer name, 1 to 10 Participants |
| 3 | Four split rules | Equal, exact, percent, itemized. Equal, percent and itemized Shares are whole cents (0.00001 for SOL). Shares plus the Organizer's portion equal the total to the last base unit |
| 3a | Itemized split with tax and tip | Each Item is shared among the people who had it, tax and tip follow each person's subtotal, the total is derived. Items are not in the Bill link |
| 4 | Bill link | Copy button and native share. A broken or malformed link shows a clear error |
| 5 | Pay with connected wallet | Signing, confirming, settled and failed states are all visible |
| 6 | Pay by phone | Solana Pay QR per Share |
| 7 | Live board | Amount collected, progress, status per Participant, refreshes without reload |
| 8 | Receipt | Each settled Share links to its transaction on the explorer |
| 9 | History | Bills created or opened in this browser |
| 10 | States and access | Empty, loading and error states. Keyboard use, visible focus, 44px targets, light and dark, reduced motion |

Devnet only. Mainnet is a deliberate later step.

## Not in the MVP

| Feature | Why it waits |
|---------|--------------|
| Receipt photo scanning | Needs a server and a model |
| On-chain Bill program (Anchor) | See [ADR 0001](adr/0001-no-custom-program-for-mvp.md) |
| Accounts, sync across devices | Needs a backend or the program |
| Reminders and notifications | Needs a backend |
| `.sol` names, contacts | Convenience only |
| Netting debts across many Bills | A different product shape |
| Fiat on-ramp, other tokens | Not needed to prove the loop |

## Design direction

The `spacious` system supplies the foundation: 8pt grid, Montserrat for display, Open Sans for body, IBM Plex Mono for addresses, WCAG 2.2 AA.

- From ElevenLabs: near-monochrome surfaces, hairline borders, pill buttons, lots of air.
- From Robinhood: very large money numerals, one green accent that means money has arrived, a single clear action pinned at the bottom on phones.

Primary buttons are ink on paper, not `#3B82F6`, because white on `#3B82F6` is below 4.5:1. Blue is kept for focus rings and links. Small green text uses `#15803D` for the same reason.

## Test seams

| Seam | Catches | Misses |
|------|---------|--------|
| Split: total and rule to Share amounts | Rounding and sum errors | UI input parsing |
| Money: text to base units and back | Float and decimal errors | Locale formats |
| Bill link: encode and decode | Malformed links | A well formed link from a stranger |
| Payment check: transaction to accepted or not | Underpayment, wrong token, reused transfer | RPC outages |
| Devnet script: build, send, detect | Real transaction shape | Wallet extension behaviour |
