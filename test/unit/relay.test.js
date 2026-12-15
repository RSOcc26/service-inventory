import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relayOutbox } from '../../src/events/relay.js';
import { fakeDb } from './fake-db.js';

test('relay: one runner at a time, ID order, marks only what Kafka accepted', async () => {
  const rows = [
    { id: '01', topic: 'inventory.events', key: 'u1', payload: { type: 'inventory.x.updated' } },
    { id: '02', topic: 'inventory.events', key: 'u1', payload: { type: 'inventory.x.deleted' } },
  ];
  const db = fakeDb([[/pg_try_advisory_lock/, () => [{ locked: true }]], [/FROM outbox WHERE published_at IS NULL/, () => rows]]);
  const sent = [];
  assert.equal(await relayOutbox({ db, publisher: { send: async (topic, messages) => sent.push(...messages) } }), 2);
  assert.match(db.statements(/FROM outbox/)[0].sql, /ORDER BY id/);
  assert.deepEqual(sent.map((m) => JSON.parse(m.value).type), ['inventory.x.updated', 'inventory.x.deleted']);
  assert.deepEqual(db.statements(/SET published_at/)[0].params, [['01', '02']]);
  assert.equal(db.statements(/pg_advisory_unlock/).length, 1);

  const failing = fakeDb([[/pg_try_advisory_lock/, () => [{ locked: true }]], [/FROM outbox WHERE published_at IS NULL/, () => rows]]);
  await assert.rejects(relayOutbox({ db: failing, publisher: { send: async () => { throw new Error('broker down'); } } }));
  assert.equal(failing.statements(/SET published_at/).length, 0, 'nothing marked when Kafka failed');
  assert.equal(failing.statements(/pg_advisory_unlock/).length, 1);

  const busy = fakeDb([[/pg_try_advisory_lock/, () => [{ locked: false }]]]);
  assert.equal(await relayOutbox({ db: busy, publisher: {} }), 0);
});
