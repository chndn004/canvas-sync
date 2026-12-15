# 2. One Durable Object per board

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Real-time sync needs a place where all clients of a board meet: something that relays updates,
holds the live document and persists it. A traditional WebSocket server needs sticky sessions or a
pub/sub layer (Redis) as soon as it runs on more than one machine.

## Decision

Each board is a [Cloudflare Durable Object](https://developers.cloudflare.com/durable-objects/):
a single-threaded instance addressed by the board id, with its own SQLite storage. It's built on
[`y-partyserver`](https://github.com/cloudflare/partykit/tree/main/packages/y-partyserver).

- **Routing:** `/parties/board/:roomId` reaches the Durable Object named `roomId`, wherever in the
  world it runs. Every client of a board talks to the same instance, so no pub/sub layer is needed.
- **Validation at the edge:** room ids must match the client's format (random, 16 characters) or
  the Worker returns `400` before a Durable Object is created. Plain HTTP requests to rooms return
  `404`.
- **Persistence:** snapshots are saved to the object's SQLite storage, debounced (1 s, at most 5 s).
  SQLite rows are limited to 2 MB, so the snapshot is split into 1 MB chunks and written in one
  transaction, which means a crash never leaves a half-written board.
- **Hibernation:** idle boards hibernate, so compute isn't billed while nobody is sending messages.
- **One deployable:** the same Worker serves the React app as static assets.

## Consequences

- No servers to run or scale; each board scales independently.
- A single board is limited by one Durable Object's throughput (a soft limit of about 1,000
  requests per second), which is far beyond what one whiteboard needs.
- Anyone with a board link can edit it. Authentication and read-only links are future work.
- Local development runs the real Durable Object runtime (workerd) inside the Vite dev server.

## Note on the PartyServer adapter

Cloudflare's v2 tooling exposes a Worker's own Durable Objects through `ctx.exports`. Those
namespaces are callable, and PartyServer only recognizes plain-object namespaces, so the Worker
wraps the namespace in a small adapter (`asPlainNamespace`).
