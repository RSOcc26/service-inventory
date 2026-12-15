# service-inventory

Inventory service: stock locations, stock levels, material reservations, material issuing and stock movements.

Part of **CompanyCentral**, a multi-tenant, cloud-native platform built for
the *Cloud Computing Services* course (RSO 2026/27, FRI UL).
See the [architecture](https://github.com/RSOcc26/.github/blob/main/docs/architecture.md) and the
[RSOcc26 organization](https://github.com/RSOcc26) for the other services.

> **Status:** runnable baseline (health, metrics, API docs, outbox, consumer).
> API resources and events below are planned, not implemented yet.

## Responsibilities

- Stock locations (warehouses, bins) and stock levels per article
- Reserving material for released work orders
- Issuing reserved material to production
- Recording every stock movement (receipt, issue, transfer, adjustment)

## Data ownership

This service owns its own PostgreSQL database; no other service reads or
writes it directly ([ADR-0001](https://github.com/RSOcc26/.github/blob/main/docs/adr/0001-multi-tenancy.md)).

Owns: stock locations, stock levels, reservations, stock movements.

Multi-tenancy: tenants share tables. Every tenant-owned row has a `tenant_id`,
and PostgreSQL row-level security restricts each transaction to the tenant
from the verified tenant context ([ADR-0001](https://github.com/RSOcc26/.github/blob/main/docs/adr/0001-multi-tenancy.md)). All data is tenant-scoped.

## API

The OpenAPI 3.1 contract is [`src/api/openapi.yaml`](src/api/openapi.yaml), served
at `/api-docs`. It currently defines only the operational
endpoints; resources are added contract-first, together with their
implementation.

| Interface | Description |
|---|---|
| Health | `/health/live` and `/health/ready` for Kubernetes probes |
| Metrics | `/metrics` in Prometheus format |
| API docs | `/api-docs`, the OpenAPI document |

Planned resources (through the gateway as `/api/inventory/v1/...`):

| Resource | Path | Purpose |
|---|---|---|
| Locations | `/v1/locations` | Stock locations |
| Stock | `/v1/stock` | Stock levels per article and location |
| Reservations | `/v1/reservations` | Material reserved for work orders |
| Issues | `/v1/issues` | Issue reserved material (called by Production) |
| Movements | `/v1/movements` | Stock movement history; manual receipts and adjustments |

## Events

Published through the transactional outbox to the `inventory.events` Kafka
topic, keyed by aggregate ID. It consumes `production.events`, `workflow.events` with consumer group `inventory`; failures go to `inventory.dlt`. Consumers are idempotent
([architecture](https://github.com/RSOcc26/.github/blob/main/docs/architecture.md#5-asynchronous-communication-events)). Planned:

| Direction | Event | Description |
|---|---|---|
| Publishes | `inventory.reservation.confirmed` | Material for a work order is reserved |
| Publishes | `inventory.reservation.failed` | Material could not be reserved (shortage) |
| Publishes | `inventory.material.issued` | Reserved material was issued to production |
| Consumes | `workflow.work-order.released` | Reserve the required material |
| Consumes | `workflow.work-order.cancelled` | Release the reservations |
| Consumes | `production.work-order.completed` | Release leftover reservations |

## Configuration

All configuration comes from environment variables; see
[`.env.example`](.env.example). Secrets are never committed; in Kubernetes
they come from Secrets, everything else from ConfigMaps.

| Variable | Required | Description |
|---|---|---|
| `PORT` | no | HTTP port (default `3000`) |
| `LOG_LEVEL` | no | `debug`, `info`, `warn` or `error` (default `info`) |
| `DATABASE_URL` | yes | PostgreSQL URL of this service's database, runtime role |
| `DATABASE_MIGRATION_URL` | yes | Same database, migration role (used only by migrations) |
| `KAFKA_BROKERS` | yes | Comma-separated Kafka bootstrap servers |
| `KAFKA_CLIENT_ID` | no | Kafka client ID (default `service-inventory`) |
| `KAFKA_TOPIC` | yes | Topic this service publishes to (`inventory.events`) |
| `KAFKA_GROUP_ID` | yes | Consumer group (`inventory`) |
| `KAFKA_CONSUME_TOPICS` | yes | Topics this service reads: `production.events`, `workflow.events` |
| `KAFKA_DLT_TOPIC` | yes | Dead-letter topic (`inventory.dlt`) |
| `KAFKA_SASL_MECHANISM`, `KAFKA_USERNAME`, `KAFKA_PASSWORD` | in Kubernetes | SCRAM credentials of this service's Kafka user; empty for the local broker |
| `TENANT_CONTEXT_JWKS_URL` | yes | Where to get the gateway's public keys for verifying the tenant context |
| `TENANT_CONTEXT_ISSUER` | yes | Expected issuer of the tenant context |
| `TENANT_CONTEXT_AUDIENCE` | yes | Expected audience (`service-inventory`) |
| `OUTBOX_RELAY_INTERVAL_SECONDS` | no | How often the outbox is published (default `2`) |

## Getting started

Prerequisites: Node.js 24 (see `.nvmrc`), Docker, and the local stack from the
[deploy](https://github.com/RSOcc26/deploy) repository (PostgreSQL, Kafka).

```sh
cp .env.example .env   # fill in passwords from deploy/compose/.env
npm install
npm start              # applies migrations, then listens on PORT
npm test               # unit tests
npm run migrate        # migrations only (used by the Helm migration job)
```

Consumed events are recorded in `inbox` and dispatched by `type` to the
handlers passed to `startConsumer` in `src/server.js`. A message that fails
three times goes to `inventory.dlt`.

## Project structure

```
src/
  api/          HTTP routes, request validation, OpenAPI document
  domain/       business rules, independent of HTTP and storage
  data/         database access (repositories, queries)
  events/       outbox publisher and event consumers
  config/       configuration loading and validation
migrations/     versioned database migrations
test/
  unit/         fast tests with no external dependencies
  integration/  tests against a real database
docs/
  adr/          architecture decision records
```

## Deployment

Built as a container image and published to GitHub Container Registry.
Kubernetes manifests and Helm charts live in the deployment repository.

## Contributing

- Branch from `main` (`feat/…`, `fix/…`, `chore/…`) and open a pull request.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/).
- Pull requests need a review from a code owner and passing checks; they are squash-merged.
- Record notable changes in `CHANGELOG.md`.

## License

[MIT](LICENSE)
