import { withAdvisoryLock } from '../data/tx.js';

// Publishes pending outbox rows in ID order, one relay across replicas.
// A crash between send and update means a resend (at-least-once), never a loss.
export const relayOutbox = ({ db, publisher, batchSize = 100 }) => withAdvisoryLock(db, 'service-inventory.outbox-relay', async (lock) => {
  const { rows } = await lock.query(
    'SELECT id, topic, key, payload FROM outbox WHERE published_at IS NULL ORDER BY id LIMIT $1',
    [batchSize],
  );
  if (rows.length === 0) return 0;
  for (const [topic, messages] of Map.groupBy(rows, (r) => r.topic)) {
    await publisher.send(topic, messages.map((m) => ({ key: m.key, value: JSON.stringify(m.payload) })));
  }
  await lock.query('UPDATE outbox SET published_at = now() WHERE id = ANY($1)', [rows.map((r) => r.id)]);
  return rows.length;
}, 0);
