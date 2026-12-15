import { KafkaJS } from '@confluentinc/kafka-javascript';

export const createKafka = ({ brokers, clientId, saslMechanism, username, password }) => new KafkaJS.Kafka({
  kafkaJS: {
    clientId,
    brokers,
    logLevel: KafkaJS.logLevel.ERROR,
    ...(saslMechanism && { sasl: { mechanism: saslMechanism, username, password } }),
  },
});

// Idempotent producer, acks from all replicas; connects on first send
export const createPublisher = (kafka) => {
  const producer = kafka.producer({ kafkaJS: { idempotent: true, acks: -1 } });
  let connected = null;
  return {
    async send(topic, messages) {
      connected ??= producer.connect().catch((err) => { connected = null; throw err; });
      await connected;
      await producer.send({ topic, messages });
    },
    async close() {
      if (connected) await producer.disconnect().catch(() => {});
    },
  };
};
