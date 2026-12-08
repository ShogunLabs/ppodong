# The MVP has no custom program and no backend

A Bill travels inside its Bill link, and Payments are ordinary SOL or USDC transfers tagged with a Reference and a memo. The chain is the only record of who paid. We considered an Anchor program holding a Bill account per bill. We rejected it for the MVP because it adds rent, a deploy, and an audit surface without changing what a Participant can do, and because the Anchor toolchain is not installed on the development machine.

## Consequences

- A Bill cannot be edited after its link is shared. Edit means make a new Bill.
- Bill history lives in one browser.
- Anyone can craft a link with any recipient. The pay screen shows the recipient address, and users must trust who sent the link.
- A Payment is only accepted when the transaction carries exactly one ppodong memo naming that Share. This stops one transfer from settling two Shares.
