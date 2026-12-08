import { describe, expect, test } from 'bun:test';
import { parsePending, serializePending } from './pending';

const SIGNATURE = '5'.repeat(88);

describe('parsePending', () => {
  test('reads back what was stored', () => {
    const payment = { signature: SIGNATURE, lastValidBlockHeight: 321 };
    expect(parsePending(serializePending(payment))).toEqual(payment);
  });

  test('treats anything else in storage as nothing', () => {
    for (const raw of [null, '', '{', '[]', '{"signature":"<script>","lastValidBlockHeight":1}', `{"signature":"${SIGNATURE}"}`]) {
      expect(parsePending(raw)).toBeNull();
    }
  });
});
