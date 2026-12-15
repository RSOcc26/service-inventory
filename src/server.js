import { buildApp } from './app.js';
import { createPool } from './data/db.js';
import { migrate } from './data/migrate.js';
import { createVerifier } from './api/auth.js';
import { createKafka, createPublisher } from './events/kafka.js';
import { relayOutbox } from './events/relay.js';
import { startConsumer } from './events/consumer.js';
import { every } from './jobs/scheduler.js';

const env = process.env;
const required = (name) => {
  if (!env[name]) throw new Error(`${name} is required`);
  return env[name];
};
const relayMs = Number(env.OUTBOX_RELAY_INTERVAL_SECONDS || 2) * 1000;
if (!(relayMs >= 1000)) throw new Error('OUTBOX_RELAY_INTERVAL_SECONDS must be a number >= 1');

const db = createPool();
const app = buildApp({
  db,
  verifyToken: createVerifier({
    jwksUrl: required('TENANT_CONTEXT_JWKS_URL'),
    issuer: required('TENANT_CONTEXT_ISSUER'),
    audience: required('TENANT_CONTEXT_AUDIENCE'),
  }),
  logger: { level: env.LOG_LEVEL ?? 'info' },
});

const kafka = createKafka({
  brokers: required('KAFKA_BROKERS').split(','),
  clientId: env.KAFKA_CLIENT_ID || 'service-inventory',
  saslMechanism: env.KAFKA_SASL_MECHANISM || undefined,
  username: env.KAFKA_USERNAME,
  password: env.KAFKA_PASSWORD,
});
const publisher = createPublisher(kafka);

await migrate(app.log);
await app.listen({ port: Number(env.PORT ?? 3000), host: '0.0.0.0' });

const relay = every('outbox-relay', relayMs, () => relayOutbox({ db, publisher }), app.log);
relay.runNow();
const consumer = await startConsumer({
  kafka,
  groupId: required('KAFKA_GROUP_ID'),
  topics: required('KAFKA_CONSUME_TOPICS').split(','),
  dltTopic: required('KAFKA_DLT_TOPIC'),
  db,
  handlers: {},
  publisher,
  logger: app.log,
});

const shutdown = async () => {
  relay.stop();
  await consumer.disconnect();
  await app.close();
  await publisher.close();
  await db.end();
  process.exit(0);
};
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
