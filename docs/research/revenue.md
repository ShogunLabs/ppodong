# Revenue integration research

Date: 2026-12-08. Tags: **[fact]** read on an official page or tested, **[reported]** third-party source, **[estimate]** assumption-based, **[inference]** my reasoning.

## 1. Summary

Add **"pay your Share with any token"** using Jupiter's `/build` swap API, with a small platform fee. The Organizer still receives exact USDC. Of the integrations compared, it is the one that earns money, helps the payer, and fits an app with no server.

It will not earn much without volume. The most realistic first money is a hackathon prize or grant.

## 2. Key findings

### Jupiter swap

- **[fact]** `/build` takes `platformFeeBps` and `feeAccount`. Jupiter charges no swap fee of its own there. Custom instructions (memo, transfers) can be added. [Build docs](https://developers.jup.ag/docs/swap/build)
- **[fact]** Tested 2026-12-08: `GET /swap/v2/build` without an API key returned HTTP 200 with swap instructions. Keyless is limited to 0.5 requests per second. [Order docs](https://developers.jup.ag/docs/swap/order-and-execute)
- **[fact]** `/order` allows a 50 to 255 bps referral fee and Jupiter keeps 20% of it. Some of its routes cannot be modified, so our memo and Reference could not be added. Not usable for us.
- **[fact]** The tested response was `ExactIn`. No current page documents asking for an exact output.
- **[inference]** So: swap into the payer's own USDC account with a slippage buffer, then run our existing exact transfer in the same transaction. Leftover stays with the payer. If the swap falls short, nothing moves. The payment check stays unchanged.
- **Not checked:** `platformFeeBps` on a keyless call, which token accounts may collect the fee, plan prices, transaction size with our extra instructions. No page read mentions devnet.

### Cash-to-crypto (Transak)

- **[fact]** Partners can add up to 5%. Payouts are monthly in USDC or USDT, and amounts under $20 roll over. [Partner fees](https://docs.transak.com/guides/managing-partner-payouts-and-configuring-partner-fees.md)
- **[fact]** A production key needs business verification. [Account setup](https://docs.transak.com/guides/how-to-create-partner-dashboard-account.md)
- **[fact]** India is not on the [coverage list](https://transak.com/global-coverage). Not listed is not the same as banned.
- **[reported]** MoonPay also allows partner fees. Coinbase Onramp appears to offer no general revenue share. [Comparison](https://eco.com/support/en/articles/15210390-best-stablecoin-onramps-2026-moonpay-transak-coinbase-onramp-compared)

### Competitors

- **[reported]** Solana bill splitters already exist: [SnapSplit](https://github.com/iborazzi/Snapsplit) (receipt scanning, USDC), [Longtail Split](https://github.com/UtkuBuba/longtail-split) (pay with any token), [Solsplit](https://github.com/duybao01/solsplit-solana), [SplitSOL](https://blockscopex.com/news/splitsol-new-expense-app-solana-users-launch/). Several are hackathon builds. Live usage was not checked.
- **[reported]** Splitwise sells a Pro subscription. Reported prices range from about $40 to $60 a year. [Pricing summary](https://usefairsplit.com/blog/splitwise-pricing/)

### Grants

- **[reported]** Colosseum runs hackathons with an accelerator for selected winners. Prize figures differ between sources. [Example listing](https://superteam.fun/earn/listing/colosseum-crypto-worlds-fair-hackathon-solanacze-track)
- **[reported]** Superteam offers small grants in markets including India. Amounts unverified, the grants page would not load.
- **[reported]** The Solana Foundation takes grant applications on a rolling basis. [Guide](https://hub.causo.ai/guides/how-to-apply-to-solana-foundation-grants-2026)

## 3. Implications

Monthly revenue for 1,000 paid Shares of $40. All **[estimate]**.

| Model | Assumption | Per month |
|---|---|---|
| Fee on every wallet payment | 0.5% | $200 |
| Swap fee | 30% of payers swap, 0.5% | $60 |
| On-ramp partner fee | 10% buy USDC, 1% | $40 |
| Subscription | 1,000 users, 3% pay $40 a year | $100 |

- **[inference]** A flat fee earns the most but charges for the action people expect to be free, and our QR payments cannot carry it without a server.
- **[inference]** "Any token" and receipt scanning are not unique. A hackathon entry needs a sharper angle.

## 4. Risks and caveats

- Mainnet is required for real revenue. Our own live payment test has not run yet, and the code is unaudited.
- A shared public RPC and keyless Jupiter limits are unlikely to hold up under real traffic.
- Slippage means the payer may spend slightly more than the Share's value.
- **If you or your users are in India:** crypto service providers must register with FIU-IND, and crypto income is taxed at 30% plus 1% TDS. Whether a non-custodial app taking a swap fee counts as a provider is **unresolved**. Ask a lawyer before charging. [Overview](https://cryptoslate.com/crypto-laws/india-pmla-vda-service-provider-aml-cft-regime/)

## 5. Recommendation

1. Finish the live devnet payment test.
2. Pick an angle and enter a hackathon or apply for a grant.
3. Get real groups using it, for free.
4. Move to mainnet after a security review.
5. Add the Jupiter "any token" payment with a 0.5% fee, shown before signing.
6. Revisit on-ramps once you have a registered company and a supported market.

## 6. Sources

Linked inline above.
