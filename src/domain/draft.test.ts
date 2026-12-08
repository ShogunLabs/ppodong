import { describe, expect, test } from 'bun:test';
import { billFromDraft, previewSplit, type Draft } from './draft';

const WALLET = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';

const draft = (over: Partial<Draft> = {}): Draft => ({
  title: 'Dinner',
  asset: 'USDC',
  total: '10',
  organizerName: 'Mina',
  rule: 'equal',
  participants: [
    { name: 'Joon', value: '' },
    { name: 'Ari', value: '' },
  ],
  ...over,
});

const people = (a: string, b: string) => [
  { name: 'Joon', value: a },
  { name: 'Ari', value: b },
];

describe('previewSplit', () => {
  test('equal split of typed text, in cents', () => {
    expect(previewSplit(draft())).toEqual({ ok: true, value: { organizer: 3_340_000n, shares: [3_330_000n, 3_330_000n] } });
  });

  test('works before any name is typed', () => {
    const preview = previewSplit(draft({ participants: [{ name: '', value: '' }] }));
    expect(preview).toEqual({ ok: true, value: { organizer: 5_000_000n, shares: [5_000_000n] } });
  });

  test('exact amounts leave the rest to the Organizer', () => {
    const preview = previewSplit(draft({ rule: 'exact', participants: people('2.5', '4') }));
    expect(preview).toEqual({ ok: true, value: { organizer: 3_500_000n, shares: [2_500_000n, 4_000_000n] } });
  });

  test('percents accept two decimals', () => {
    const preview = previewSplit(draft({ rule: 'percent', participants: people('33.33', '10') }));
    expect(preview).toEqual({ ok: true, value: { organizer: 5_670_000n, shares: [3_330_000n, 1_000_000n] } });
  });

  test('points at the field that is wrong', () => {
    const field = (over: Partial<Draft>) => {
      const result = previewSplit(draft(over));
      return result.ok ? 'ok' : result.error.field;
    };
    expect(field({ total: '' })).toBe('total');
    expect(field({ total: '1,5' })).toBe('total');
    expect(field({ total: '0' })).toBe('total');
    expect(field({ total: '1.1234567' })).toBe('total');
    expect(field({ rule: 'exact', participants: people('1', 'x') })).toBe('value-1');
    expect(field({ rule: 'percent', participants: people('0', '5') })).toBe('value-0');
    expect(field({ rule: 'exact', participants: people('6', '6') })).toBe('split');
    expect(field({ rule: 'percent', participants: people('60', '50') })).toBe('split');
  });
});

describe('billFromDraft', () => {
  test('makes a Bill paid to the connected wallet', () => {
    const result = billFromDraft(draft(), WALLET);
    expect(result.ok && result.value.organizer.wallet).toBe(WALLET as never);
    expect(result.ok && result.value.shares.map((s) => s.name)).toEqual(['Joon', 'Ari']);
  });

  test('names the missing or repeated field', () => {
    const field = (over: Partial<Draft>) => {
      const result = billFromDraft(draft(over), WALLET);
      return result.ok ? 'ok' : result.error.field;
    };
    expect(field({ title: '  ' })).toBe('title');
    expect(field({ organizerName: '' })).toBe('organizer');
    expect(field({ participants: [{ name: '', value: '' }] })).toBe('name-0');
    expect(field({ participants: [{ name: 'Joon', value: '' }, { name: 'joon', value: '' }] })).toBe('name-1');
  });
});
