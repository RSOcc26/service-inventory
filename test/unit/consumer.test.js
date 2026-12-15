import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleMessage } from '../../src/events/consumer.js';
import { fakeDb, silentLogger } from './fake-db.js';

const event = { id: '0193b6a0-0000-7000-8000-000000000001', type: 'production.operation.completed', tenantId: null };
const message = (value) => ({ topic: 'production.events', message: { key: 'k', value: Buffer.from(value), offset: '7' } });
const dlt = () => {
  const sent = [];
  return { sent, send: async (topic, messages) => { sent.push({ topic, messages }); } };
};
const ctx = (db, handlers, publisher) => ({ db, handlers, publisher, dltTopic: 'inventory.dlt', logger: silentLogger, delayMs: 0 });

test('a new event is recorded in inbox and handled', async () => {
  const db = fakeDb([[/INSERT INTO inbox/, () => [{ event_id: event.id }]]]);
  const handled = [];
  const ok = await handleMessage(ctx(db, { [event.type]: async (c, e) => handled.push(e.id) }, dlt()), message(JSON.stringify(event)));
  assert.equal(ok, true);
  assert.deepEqual(handled, [event.id]);
  assert.equal(db.statements(/COMMIT/).length, 1);
});

test('a duplicate event is skipped', async () => {
  const db = fakeDb([[/INSERT INTO inbox/, () => []]]);
  let called = false;
  const ok = await handleMessage(ctx(db, { [event.type]: async () => { called = true; } }, dlt()), message(JSON.stringify(event)));
  assert.equal(ok, false);
  assert.equal(called, false);
});

test('an event that keeps failing goes to the dead-letter topic after 3 attempts', async () => {
  const db = fakeDb([[/INSERT INTO inbox/, () => [{ event_id: event.id }]]]);
  let calls = 0;
  const publisher = dlt();
  const ok = await handleMessage(ctx(db, { [event.type]: async () => { calls++; throw new Error('boom'); } }, publisher), message(JSON.stringify(event)));
  assert.equal(ok, false);
  assert.equal(calls, 3);
  assert.equal(db.statements(/ROLLBACK/).length, 3);
  assert.equal(publisher.sent[0].topic, 'inventory.dlt');
  assert.equal(publisher.sent[0].messages[0].headers['x-error'], 'boom');
});

test('a message that is not JSON goes to the dead-letter topic', async () => {
  const publisher = dlt();
  assert.equal(await handleMessage(ctx(fakeDb(), {}, publisher), message('not json')), false);
  assert.equal(publisher.sent.length, 1);
});
