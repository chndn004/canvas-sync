# 1. CRDT data model with Yjs

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

Several people edit the same board at once, sometimes offline. Edits must never be lost, every
client must end up with the same board, and the app should work with no server at all.

| Approach                   | Offline edits | Server role                 | Conflict handling        |
| -------------------------- | ------------- | --------------------------- | ------------------------ |
| Server-authoritative state | No            | Validates and orders writes | Server decides           |
| Operational transform (OT) | Hard          | Must transform every op     | Central transform logic  |
| **CRDT (Yjs)**             | **Yes**       | **Relay + persistence**     | **Merges are automatic** |

## Decision

Store the board in a Yjs document. The shape of the data is chosen so that concurrent edits merge
in the way users expect:

- **One `Y.Map` per shape** (in a root `shapes` map keyed by id). Concurrent edits to different
  properties of the same shape both survive: one user moves a shape while another recolors it.
  Edits to the same property resolve deterministically, so every client agrees on the winner.
- **Moves apply each frame's delta to the shape's current position**, so a collaborator's move that
  arrives mid-drag isn't overwritten with a position computed when the drag started. (Two people
  dragging the same shape at the same moment still resolve last-writer-wins.)
- **Freehand points are an append-only `Y.Array`.** A live stroke syncs only its new points, so the
  cost of each update is constant instead of growing with the stroke's length.
- **Colors are stored by name** (`blue`), not value. Each client maps names to its own theme, so a
  stroke drawn in light mode stays readable for someone in dark mode.
- **Paint order is `(z, id)`.** Two shapes created at the same moment on different clients get the
  same `z`; the id breaks the tie identically everywhere.
- **Undo is scoped to the local client.** `Y.UndoManager` only tracks transactions whose origin is
  this client's store, so undo never reverts a collaborator's work. Each user action starts a new
  undo step explicitly instead of relying on a time window.

## Consequences

- Offline support is close to free: the same document is persisted in IndexedDB and merges when
  the connection returns.
- The server doesn't need to understand shapes. It relays and stores opaque updates.
- Documents arrive from other clients and are treated as untrusted input. The store validates every
  shape and skips malformed ones; presence data is sanitized the same way.
- Yjs keeps metadata for deleted content (garbage-collected, but not zero). Long-lived boards grow
  slowly over time; snapshot compaction is future work.
