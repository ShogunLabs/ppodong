# US and Canada market, and feature gaps

Date: 2026-12-08. Follows [revenue.md](revenue.md). Tags: **[fact]** official page, **[reported]** third party, **[known]** general knowledge not re-checked, **[inference]** my reasoning, **[estimate]** assumption-based.

## Open question first

Where are the developers based? Excluding Indian customers does not remove Indian tax or registration rules for a team living in India.

## Summary

The app should work technically in the US and Canada once on mainnet. Winning there is the hard part. **[inference]** Do not compete with Venmo for dinner between Americans. Target groups Venmo serves badly: cross-border trips, retreats, hackathon and remote teams that already hold USDC.

## Rules

| Place | Finding |
|---|---|
| US federal | **[reported]** FinCEN 2019 guidance turns on control of funds. Writing a non-custodial app is not by itself money transmission, but using it to transmit money can be. [Commentary](https://astraea.law/insights/do-crypto-companies-need-a-money-transmitter-license). The primary PDF would not load. |
| US states | **[reported]** States apply their own laws, New York separately (BitLicense). |
| US users' tax | **[reported]** Paying with USDC is generally a taxable disposal, even when the gain is near zero. [1099-DA instructions](https://www.irs.gov/pub/irs-pdf/i1099da.pdf), [commentary](https://stablecoininsider.org/stablecoin-taxes/) |
| Canada | **[fact]** Dealing in virtual currency is a money services business, "payment services for goods and services" are named, and foreign firms that direct services at Canada are covered. [FINTRAC](https://fintrac-canafe.canada.ca/msb-esm/msb-eng). The page does not address non-custodial software. |

**[inference]** Target a use case (cross-border trips, remote teams holding USDC) rather than one country first. With no fee, regulatory risk is probably low. Charging any fee is where legal work starts. Default US users to USDC, since paying in SOL can create real capital gains. If we add email sign-in, only the user may control the wallet keys, or we lose the non-custodial position.

## Competitors

- **[fact]** Venmo added receipt scanning with item assignment and proportional tax and tip in November 2026. [Release](https://newsroom.paypal-corp.com/2026-11-09-Venmo-Launches-Receipt-Scanning-Feature-to-Split-Bills-by-Item)
- **[reported]** Venmo Groups handle shared and recurring costs; every member needs an account.
- **[reported]** Splitwise charges for receipt scanning and multi-currency (about $40 to $60 a year) and caps free daily entries. [Comparison](https://hipposplit.com/blog/best-expense-splitting-apps/)
- **[reported]** Tricount is free. Splid works offline without an account. Settle Up charges for recurring expenses. [Comparison](https://splitterup.app/blog/best-expense-splitting-apps)
- **[known]** Venmo is US only. Canadians mostly use Interac e-Transfer.

## Feature gaps

| Missing here | Who has it | Needs a server | Priority |
|---|---|---|---|
| Sign in with email, no wallet to install | Venmo, Splitwise have ordinary sign-up | Wallet provider | 1 |
| Add money with a card | Venmo (bank/card) | Partner, business verification | 1 |
| Cash out to a bank | Venmo, PayPal | Partner, business verification | 1 |
| Itemized split with tax and tip | Venmo, Splitwise Pro | No | 2 |
| Groups or trips with running balances | Venmo Groups, Splitwise, Tricount | Yes | 2 |
| Netting debts into fewest payments | Splitwise **[known]** | With groups | 2 |
| Mark as paid in cash | Splitwise **[known]** | With groups | 3 |
| Local currency entry (CAD, EUR) | Splitwise Pro, Solsplit | Price feed | 3 |
| Receipt photo scanning | Venmo, Splitwise Pro, SnapSplit | Yes | 3 |
| Reminders | Splitwise **[known]** | Yes | 3 |
| Pay with any token | Longtail Split | No (Jupiter) | 3 |
| Recurring expenses | Settle Up, Venmo Groups | Yes | 4 |

What we have (payers still need a crypto wallet, which is more friction than a Venmo account): no app account, status is verified from the chain rather than self-reported, and a wallet in any country can pay.

## Revenue

**[inference]** Ordinary splitting must be free: Venmo and Tricount are.

| Source | Example **[estimate]** | Per month | Legal exposure **[inference]** |
|---|---|---|---|
| Paid trip features | 1,000 users, 3% pay $40 a year | $100 | Lowest |
| Swap fee | see revenue.md | $60 per 1,000 shares | A fee on a transaction, needs an opinion |
| Event and retreat organizers collecting from a group | 20 organizers x $5,000 x 1% | $1,000 | Highest: close to FINTRAC's "payment services for goods and services" |

The organizer model is untested, is a different product from bill splitting, and its QR payments cannot carry a fee without a server. Interview organizers and get a legal opinion before building for it.
