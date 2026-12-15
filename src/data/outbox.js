import { randomUUID } from 'node:crypto';

export const TOPIC = process.env.KAFKA_TOPIC || 'inventory.events';

// Writes an event in the caller's transaction (architecture §5 envelope)
export const enqueueEvent = (client, { type, key, data, correlationId, tenantId = null }) => client.query(
  'INSERT INTO outbox (topic, key, payload) VALUES ($1, $2, $3)',
  [TOPIC, key, {
    id: randomUUID(),
    type,
    version: 1,
    occurredAt: new Date().toISOString(),
    tenantId,
    correlationId: correlationId ?? null,
    producer: 'service-inventory',
    data,
  }],
);
