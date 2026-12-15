# Changelog

All notable changes to this service are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Initial repository scaffold.
- Runnable service: health, metrics, `/api-docs`, tenant-context verification, JSON logs.
- Initial migration: RLS helper functions, `outbox` and `inbox` tables.
- Outbox relay to `inventory.events`; idempotent consumer with dead-letter topic (no handlers yet).
- Dockerfile and image publishing to GHCR.
