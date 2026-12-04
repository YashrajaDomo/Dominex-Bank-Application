# Shared runtime helpers (template)

`common.js` (logging with correlation ids, error envelope, service-to-service HTTP with timeouts, Postgres helper)
and `events.js` (RabbitMQ helper) are **copied** into each service's `src/` folder so that every microservice
remains an independent codebase that builds on its own. Edit here, then run `node scripts/sync-common.js`.
