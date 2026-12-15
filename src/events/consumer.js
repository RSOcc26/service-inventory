import { setTimeout } from 'node:timers/promises';
import { withTransaction, setContext } from '../data/tx.js';

// Records the event in inbox and runs its handler in one transaction; false for a duplicate.
// handlers: { [event.type]: (client, event) => Promise }; unknown types are recorded and skipped.
export const processEvent = (db, handlers, event) => withTransaction(db, async (client) => {
  const { rows } = await client.query(
    'INSERT INTO inbox (event_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING event_id',
    [event.id],
  );
  if (rows.length === 0) return false;
  await setContext(client, { tenantId: event.tenantId });
  await handlers[event.type]?.(client, event);
  return true;
});

// Retries a failing message, then sends it to the dead-letter topic.
// Throws only if the DLT send fails, so Kafka redelivers instead of losing it.
export const handleMessage = async ({ db, handlers, publisher, dltTopic, logger, attempts = 3, delayMs = 1000 }, { topic, message }) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await processEvent(db, handlers, JSON.parse(message.value));
    } catch (err) {
      if (attempt < attempts) {
        await setTimeout(delayMs * attempt);
        continue;
      }
      logger.error({ err, topic, offset: message.offset }, 'event sent to dead-letter topic');
      await publisher.send(dltTopic, [{
        key: message.key,
        value: message.value,
        headers: { 'x-source-topic': topic, 'x-error': err.message },
      }]);
      return false;
    }
  }
};

// The offset is committed only after eachMessage resolves
export const startConsumer = async ({ kafka, groupId, topics, ...ctx }) => {
  const consumer = kafka.consumer({ kafkaJS: { groupId, fromBeginning: true } });
  await consumer.connect();
  await consumer.subscribe({ topics });
  await consumer.run({ eachMessage: (payload) => handleMessage(ctx, payload) });
  return consumer;
};
