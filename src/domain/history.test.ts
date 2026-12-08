import { describe, expect, test } from 'bun:test';
import { createBill } from './bill';
import { parseHistory, recordVisit, serializeHistory } from './history';

const ORGANIZER = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';

function bill(id: string) {
  const result = createBill(
    {
      title: `Bill ${id}`,
      asset: 'SOL',
      total: 2_000_000_000n,
      organizerName: 'Mina',
      organizerWallet: ORGANIZER,
      participantNames: ['Joon'],
      rule: { kind: 'equal' },
    },
    { id: () => id, reference: () => 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', now: () => 0 },
  );
  if (!result.ok) throw new Error('fixture');
  return result.value;
}

describe('history', () => {
  test('empty or corrupt storage reads as no history', () => {
    for (const raw of [null, '', 'not json', '{}', '[1,2]', '[{"payload":"zzz","role":"organizer","at":1}]']) {
      expect<unknown>(parseHistory(raw)).toEqual([]);
    }
  });

  test('a recorded Bill reads back, newest first', () => {
    let entries = recordVisit([], bill('AAAAAAAA'), 'organizer', 100);
    entries = recordVisit(entries, bill('BBBBBBBB'), 'participant', 200);
    const read = parseHistory(serializeHistory(entries));
    expect<unknown>(read.map((e) => [e.bill.id, e.role, e.at])).toEqual([
      ['BBBBBBBB', 'participant', 200],
      ['AAAAAAAA', 'organizer', 100],
    ]);
  });

  test('reopening a Bill moves it to the top and keeps the Organizer role', () => {
    let entries = recordVisit([], bill('AAAAAAAA'), 'organizer', 100);
    entries = recordVisit(entries, bill('BBBBBBBB'), 'participant', 200);
    entries = recordVisit(entries, bill('AAAAAAAA'), 'participant', 300);
    expect<unknown>(entries.map((e) => [e.bill.id, e.role, e.at])).toEqual([
      ['AAAAAAAA', 'organizer', 300],
      ['BBBBBBBB', 'participant', 200],
    ]);
  });

  test('one bad entry does not take the rest down', () => {
    const good = serializeHistory(recordVisit([], bill('AAAAAAAA'), 'organizer', 100));
    const mixed = JSON.stringify([{ payload: 'garbage', role: 'organizer', at: 5 }, ...JSON.parse(good)]);
    expect<unknown>(parseHistory(mixed).map((e) => e.bill.id)).toEqual(['AAAAAAAA']);
  });
});
