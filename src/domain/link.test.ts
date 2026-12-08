import { describe, expect, test } from 'bun:test';
import { createBill } from './bill';
import { decodeBill, encodeBill } from './link';

const ORGANIZER = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';
const REF_A = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const REF_B = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';

function makeBill() {
  const refs = [REF_A, REF_B];
  const result = createBill(
    {
      title: '삼겹살 & soju',
      asset: 'SOL',
      total: 3_000_000_000n,
      organizerName: 'Mina',
      organizerWallet: ORGANIZER,
      participantNames: ['Joon', 'Ari'],
      rule: { kind: 'equal' },
    },
    { id: () => 'Bi11Rd42', reference: () => refs.shift()!, now: () => 1_765_000_000_000 },
  );
  if (!result.ok) throw new Error('fixture bill failed');
  return result.value;
}

function toPayload(wire: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(wire));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const goodWire = {
  v: 1,
  id: 'Bi11Rd42',
  t: 'Lunch',
  a: 'SOL',
  c: 1_765_000_000_000,
  o: { n: 'Mina', w: ORGANIZER, a: '1000000000' },
  s: [
    { n: 'Joon', a: '1000000000', r: REF_A },
    { n: 'Ari', a: '1000000000', r: REF_B },
  ],
};

describe('Bill link', () => {
  test('a Bill survives encode and decode unchanged, including non-Latin text', () => {
    const bill = makeBill();
    const payload = encodeBill(bill);
    expect<unknown>(payload).toMatch(/^[A-Za-z0-9_-]+$/);
    expect<unknown>(decodeBill(payload)).toEqual({ ok: true, value: bill });
  });

  test('a hand-built version 1 payload decodes', () => {
    const result = decodeBill(toPayload(goodWire));
    expect<unknown>(result.ok).toBe(true);
    if (result.ok) expect<unknown>(result.value.shares[1]).toEqual({ name: 'Ari', amount: 1_000_000_000n, reference: REF_B });
  });

  test('an unknown version is reported as such', () => {
    expect<unknown>(decodeBill(toPayload({ ...goodWire, v: 2 }))).toEqual({ ok: false, error: { kind: 'unsupported-version' } });
  });

  test('garbage and truncated links are malformed', () => {
    const payload = encodeBill(makeBill());
    for (const bad of ['', '!!!', 'abc', payload.slice(0, payload.length - 9), 'x'.repeat(5000)]) {
      const result = decodeBill(bad);
      expect<unknown>(result.ok).toBe(false);
      if (!result.ok) expect<unknown>(result.error.kind).toBe('malformed');
    }
  });

  const malformed: Array<[string, unknown]> = [
    ['no shares', { ...goodWire, s: [] }],
    ['eleven shares', { ...goodWire, s: Array.from({ length: 11 }, () => goodWire.s[0]) }],
    ['zero share', { ...goodWire, s: [{ ...goodWire.s[0], a: '0' }, goodWire.s[1]] }],
    ['negative share', { ...goodWire, s: [{ ...goodWire.s[0], a: '-5' }, goodWire.s[1]] }],
    ['fractional share', { ...goodWire, s: [{ ...goodWire.s[0], a: '1.5' }, goodWire.s[1]] }],
    ['numeric share', { ...goodWire, s: [{ ...goodWire.s[0], a: 1000 }, goodWire.s[1]] }],
    ['share above u64', { ...goodWire, s: [{ ...goodWire.s[0], a: '18446744073709551616' }, goodWire.s[1]] }],
    [
      'total above u64',
      { ...goodWire, s: [{ ...goodWire.s[0], a: '18446744073709551615' }, goodWire.s[1]] },
    ],
    ['duplicate references', { ...goodWire, s: [goodWire.s[0], { ...goodWire.s[1], r: REF_A }] }],
    ['reference equals organizer', { ...goodWire, s: [{ ...goodWire.s[0], r: ORGANIZER }, goodWire.s[1]] }],
    ['bad organizer key', { ...goodWire, o: { ...goodWire.o, w: 'nope' } }],
    ['bad reference key', { ...goodWire, s: [{ ...goodWire.s[0], r: '0OIl' }, goodWire.s[1]] }],
    ['unknown asset', { ...goodWire, a: 'BONK' }],
    ['blank title', { ...goodWire, t: ' ' }],
    ['long title', { ...goodWire, t: 'x'.repeat(61) }],
    ['blank name', { ...goodWire, s: [{ ...goodWire.s[0], n: '' }, goodWire.s[1]] }],
    ['bad id', { ...goodWire, id: 'has spaces' }],
    ['missing organizer', { ...goodWire, o: undefined }],
    ['array root', [goodWire]],
  ];
  for (const [name, wire] of malformed) {
    test(`rejects a link with ${name}`, () => {
      const result = decodeBill(toPayload(wire));
      expect<unknown>(result).toEqual({ ok: false, error: { kind: 'malformed' } });
    });
  }
});
