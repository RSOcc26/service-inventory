-- Up Migration

-- Request context for RLS policies, set per transaction
CREATE FUNCTION app_tenant_id() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid $$;
CREATE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;

-- Transactional outbox, published by src/events/relay.js
CREATE TABLE outbox (
  id           uuid PRIMARY KEY DEFAULT uuidv7(),
  topic        text NOT NULL,
  key          text NOT NULL,
  payload      jsonb NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);
CREATE INDEX outbox_pending_idx ON outbox (created_at) WHERE published_at IS NULL;

-- IDs of consumed events, so duplicates are skipped
CREATE TABLE inbox (
  event_id     uuid PRIMARY KEY,
  processed_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON outbox TO inventory_app;
GRANT SELECT, INSERT ON inbox TO inventory_app;

-- Down Migration

DROP TABLE inbox, outbox;
DROP FUNCTION app_tenant_id(), app_user_id();
