/**
 * Devnet end-to-end check using the same modules the app uses:
 * createBill -> link -> preflight -> build -> send -> confirm -> scan.
 *
 *   bun run e2e
 *
 * Env:
 *   E2E_PAYER_SECRET         funded devnet key, JSON byte array or base58 (see README)
 *   RPC_URL / VITE_RPC_URL   devnet RPC (default https://api.devnet.solana.com)
 *
 * Without E2E_PAYER_SECRET it runs the checks that cost nothing, then exits 2. That is
 * not a pass: nothing is sent and no Payment is detected.
 */
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { Connection, Keypair, PublicKey, SystemProgram } from '@solana/web3.js';
import bs58 from 'bs58';
import { awaitConfirmation } from '../src/chain/confirm';
import { loadFee } from '../src/chain/feeData';
import { buildPaymentTransaction } from '../src/chain/payment';
import { loadPreflight } from '../src/chain/preflightData';
import { createScanner } from '../src/chain/scan';
import { ASSETS, type Asset } from '../src/domain/asset';
import { createBill, memoFor, type Bill } from '../src/domain/bill';
import { parseFeeConfig, type ServiceFee } from '../src/domain/fee';
import { decodeBill, encodeBill } from '../src/domain/link';
import { preflight } from '../src/domain/preflight';

const RPC = process.env.RPC_URL ?? process.env.VITE_RPC_URL ?? 'https://api.devnet.solana.com';
const connection = new Connection(RPC, 'confirmed');
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const log = (step: string, detail = '') => console.log(`  ${step}${detail ? `  ${detail}` : ''}`);
const json = (value: unknown) => JSON.stringify(value, (_, v) => (typeof v === 'bigint' ? v.toString() : v));

function fail(message: string): never {
  console.error(`\nFAIL  ${message}`);
  process.exit(1);
}

function payerFromEnv(): Keypair | null {
  const secret = process.env.E2E_PAYER_SECRET?.trim();
  if (!secret) return null;
  try {
    const bytes = secret.startsWith('[') ? Uint8Array.from(JSON.parse(secret) as number[]) : bs58.decode(secret);
    return Keypair.fromSecretKey(bytes);
  } catch {
    // The parser's own message is not printed because it can echo part of the key.
    fail('E2E_PAYER_SECRET is not a 64-byte secret key (JSON byte array or base58).');
  }
}

/** Shares of 0.01 SOL, well above the rent minimum, so a brand-new Organizer needs no funding. */
function newBill(asset: Asset): Bill {
  const result = createBill({
    title: 'Devnet e2e',
    asset,
    total: asset === 'SOL' ? 30_000_000n : 6_000_000n,
    organizerName: 'Organizer',
    organizerWallet: Keypair.generate().publicKey.toBase58(),
    participantNames: ['Payer', 'Other'],
    rule: { kind: 'equal' },
  });
  if (!result.ok) fail(`createBill: ${json(result.error)}`);
  return result.value;
}

async function checkShape(bill: Bill, payer: PublicKey, fee: ServiceFee | null = null) {
  const share = bill.shares[0]!;
  const { transaction } = await buildPaymentTransaction(connection, bill, share, payer, fee);
  const message = transaction.compileMessage();
  const index = message.accountKeys.findIndex((k) => k.toBase58() === share.reference);
  if (index === -1 || message.isAccountSigner(index) || message.isAccountWritable(index)) {
    fail('the Reference must be a read-only, non-signer account of the transaction');
  }
  const memo = transaction.instructions.some((ix) => ix.data.toString() === memoFor(bill, share));
  if (!memo) fail('the transaction does not carry the Share memo');
  return transaction;
}

/**
 * Finds real devnet wallets holding SOL and USDC. The first acts as an unsigned simulation
 * payer, the second as a fee address that can really receive.
 */
async function findHolders(count: number): Promise<PublicKey[]> {
  const mint = new PublicKey(ASSETS.USDC.mint!);
  const found = new Map<string, PublicKey>();
  const recent = await connection.getSignaturesForAddress(mint, { limit: 60 });
  for (const { signature } of recent) {
    // The public RPC limits this call hard.
    await sleep(1_500);
    const tx = await connection.getParsedTransaction(signature, { maxSupportedTransactionVersion: 1 });
    for (const balance of tx?.meta?.postTokenBalances ?? []) {
      if (balance.mint !== ASSETS.USDC.mint || !balance.owner || found.has(balance.owner)) continue;
      if (BigInt(balance.uiTokenAmount.amount) < 3_000_000n) continue;
      const owner = new PublicKey(balance.owner);
      if (!PublicKey.isOnCurve(owner.toBytes())) continue;
      const account = await connection.getAccountInfo(owner);
      if (!account?.owner.equals(SystemProgram.programId) || account.lamports < 50_000_000) continue;
      const token = await connection.getAccountInfo(getAssociatedTokenAddressSync(mint, owner));
      if (token) found.set(balance.owner, owner);
      if (found.size === count) return [...found.values()];
    }
  }
  return [...found.values()];
}

async function simulate(label: string, asset: Asset, payer: PublicKey, fee: ServiceFee | null) {
  const transaction = await checkShape(newBill(asset), payer, fee);
  const { value } = await connection.simulateTransaction(transaction);
  if (value.err) fail(`devnet rejected the ${label} in simulation: ${json(value.err)}\n${value.logs?.join('\n')}`);
  log(`ok  devnet simulates the ${label} without error`, '(unsigned, nothing sent)');
}

async function dryChecks() {
  const bill = newBill('SOL');
  const share = bill.shares[0]!;

  const decoded = decodeBill(encodeBill(bill));
  if (!decoded.ok || encodeBill(decoded.value) !== encodeBill(bill)) fail('Bill link round trip changed the Bill');
  log('ok  Bill link round trip');

  const status = await createScanner(connection)(bill, share);
  if (status.kind !== 'unpaid') fail(`a fresh Share should be unpaid, got ${json(status)}`);
  log('ok  fresh Share reads unpaid from devnet');

  const stranger = Keypair.generate().publicKey;
  const problem = preflight(await loadPreflight(connection, bill, share, stranger));
  if (problem?.kind !== 'insufficient-sol') fail(`an empty wallet should be insufficient-sol, got ${json(problem)}`);
  log('ok  preflight stops an empty wallet');

  await checkShape(bill, stranger);
  await checkShape(newBill('USDC'), stranger);
  log('ok  SOL and USDC transactions carry the memo and a read-only Reference');

  // The scanner fetches candidates in one batch request. A fresh Reference never reaches that
  // call, so it is exercised here on recent real transactions.
  const recent = await connection.getSignaturesForAddress(new PublicKey(ASSETS.USDC.mint!), { limit: 3 });
  const fetched = await connection.getParsedTransactions(
    recent.map((r) => r.signature),
    { maxSupportedTransactionVersion: 1, commitment: 'confirmed' },
  );
  if (recent.length === 0 || fetched.some((tx) => !tx)) fail('the RPC did not return a batch of parsed transactions');
  log('ok  batch fetch of parsed transactions works on this RPC');

  const [holder, treasury] = await findHolders(2);
  if (!holder) return log('skipped  simulation, no funded USDC holder found in recent devnet activity');
  for (const asset of ['SOL', 'USDC'] as const) await simulate(`${asset} Payment`, asset, holder, null);

  // An unused address cannot receive 1% of 0.01 SOL and has no USDC account, so the fee is skipped.
  const unused = parseFeeConfig(Keypair.generate().publicKey.toBase58(), '100')!;
  for (const asset of ['SOL', 'USDC'] as const) {
    const bill = newBill(asset);
    const fee = await loadFee(connection, unused, bill, bill.shares[0]!, holder);
    if (fee) fail(`an unused fee address should be skipped for ${asset}, got ${json(fee)}`);
  }
  log('ok  fee is skipped for an address that cannot receive it');

  if (!treasury) return log('skipped  fee simulation, no second funded USDC holder found');
  const config = parseFeeConfig(treasury.toBase58(), '100')!;
  for (const asset of ['SOL', 'USDC'] as const) {
    const bill = newBill(asset);
    const fee = await loadFee(connection, config, bill, bill.shares[0]!, holder);
    if (!fee) fail(`expected a fee for ${asset} with a funded fee address`);
    const plain = await buildPaymentTransaction(connection, bill, bill.shares[0]!, holder);
    const charged = await checkShape(bill, holder, fee);
    if (charged.instructions.length !== plain.transaction.instructions.length + 1) fail('the fee transfer is missing');
    await simulate(`${asset} Payment with a ${fee.amount} base unit fee`, asset, holder, fee);
  }
}

async function liveCheck(payer: Keypair) {
  const bill = newBill('SOL');
  const [paid, unpaid] = [bill.shares[0]!, bill.shares[1]!];
  const scan = createScanner(connection);
  log('payer', payer.publicKey.toBase58());

  const problem = preflight(await loadPreflight(connection, bill, paid, payer.publicKey));
  if (problem?.kind === 'insufficient-sol') fail(`the payer needs more devnet SOL (see README): ${json(problem)}`);
  if (problem) fail(`preflight: ${json(problem)}`);

  const { transaction, lastValidBlockHeight } = await buildPaymentTransaction(connection, bill, paid, payer.publicKey);
  transaction.sign(payer);
  const signature = await connection.sendRawTransaction(transaction.serialize());
  log('sent', signature);

  const confirmation = await awaitConfirmation(connection, signature, lastValidBlockHeight);
  if (confirmation.kind !== 'confirmed') fail(`confirmation: ${json(confirmation)}`);
  log('confirmed');

  let status = await scan(bill, paid);
  for (let attempt = 0; attempt < 15 && status.kind !== 'settled'; attempt++) {
    await sleep(2_000);
    status = await scan(bill, paid);
  }
  if (status.kind !== 'settled' || status.signature !== signature) {
    fail(`paid Share: expected settled by ${signature}, got ${json(status)}`);
  }
  log('ok  paid Share reads settled');

  const other = await scan(bill, unpaid);
  if (other.kind !== 'unpaid') fail(`other Share: expected unpaid, got ${json(other)}`);
  log('ok  other Share still unpaid');

  console.log(`\nPASS  https://explorer.solana.com/tx/${signature}?cluster=devnet`);
}

log('rpc', RPC);
const payer = payerFromEnv();
if (payer) {
  await liveCheck(payer);
} else {
  await dryChecks();
  console.error('\nNEEDS FUNDED KEY  Nothing was sent. Set E2E_PAYER_SECRET and run again, see README.');
  process.exit(2);
}
