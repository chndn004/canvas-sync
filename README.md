<h1 align="center">canvas-sync</h1>

<p align="center">
  A real-time collaborative whiteboard that keeps working offline.<br/>
  CRDTs (Yjs) · a custom Canvas 2D engine · one Cloudflare Durable Object per board.
</p>

<p align="center">
  <a href="https://github.com/chndn004/canvas-sync/actions/workflows/ci.yml"><img src="https://github.com/chndn004/canvas-sync/actions/workflows/ci.yml/badge.svg" alt="CI"/></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"/></a>
  <a href="https://github.com/chndn004/ui"><img src="https://img.shields.io/badge/UI-%40chndn004%2Fui-4f46e5" alt="Built with @chandan-labs/ui"/></a>
</p>

---

## Features

- **Live collaboration**: shapes, cursors and selections sync between everyone on the board.
- **Offline first**: the board is stored in IndexedDB. Keep drawing without a connection; edits
  merge automatically when you reconnect.
- **Conflict-free merging**: one person can move a shape while another recolors it, and both edits
  are kept. ([ADR 0001](./docs/adr/0001-crdt-data-model.md))
- **Undo that respects others**: undo only reverts your own changes, never a collaborator's.
- **Custom rendering engine**: pan, zoom, marquee selection, viewport culling and sharp lines on
  high-DPI screens, with no drawing library. ([ADR 0003](./docs/adr/0003-custom-canvas-engine.md))
- **Serverless backend**: each board is a Durable Object that relays updates, persists to SQLite and
  hibernates when idle. ([ADR 0002](./docs/adr/0002-durable-object-per-board.md))
- **Keyboard accessible**: every action has a shortcut, selections can be nudged with arrow keys,
  and joins and leaves are announced to screen readers.
- **Theme aware**: light and dark mode. Colors are stored by name, so a drawing stays readable for
  collaborators using the other theme.

Tools: select, pan, rectangle, ellipse, arrow and freehand pen, in six colors.

## Architecture

```mermaid
flowchart LR
  subgraph browser["Browser (each user)"]
    UI["React UI<br/>@chandan-labs/ui"] --> ED["Editor<br/>tools · camera · input"]
    ED --> R["Canvas 2D renderer"]
    ED <--> S["BoardStore<br/>Yjs document"]
    S <--> IDB[("IndexedDB<br/>offline copy")]
  end
  S <-->|"WebSocket<br/>Yjs updates + presence"| W["Worker<br/>/parties/board/:id"]
  W --> DO["Durable Object<br/>one per board"]
  DO --> SQL[("SQLite<br/>chunked snapshots")]
```

| Path              | What it is                                                               |
| ----------------- | ------------------------------------------------------------------------ |
| `packages/engine` | Framework-agnostic engine: data model, geometry, camera, tools, renderer |
| `apps/web/src`    | React app: toolbar, presence, share and shortcut dialogs                 |
| `apps/web/worker` | Cloudflare Worker and the `Board` Durable Object                         |
| `docs/adr`        | Architecture decision records                                            |

## How sync works

1. Opening `/b/<id>` loads the board from IndexedDB first, so it appears immediately, even offline.
2. The client connects to the board's Durable Object and exchanges only the changes the other side
   is missing.
3. Every edit is a small Yjs update, sent to everyone else on the board. Freehand strokes send only
   their new points.
4. The Durable Object saves a snapshot to its SQLite storage at most a few seconds after changes,
   and hibernates when nobody is connected.

## Getting started

Requires Node 24 (see `.nvmrc`) and pnpm.

```bash
pnpm install
pnpm dev          # app + Worker + Durable Objects at http://localhost:5173
```

Open the URL in two windows to collaborate with yourself. The local Durable Object runtime is the
same one used in production (workerd).

```bash
pnpm test         # engine tests: geometry, camera, CRDT convergence, undo isolation
pnpm typecheck    # app, Worker and Cloudflare config
pnpm lint
pnpm build
```

## Deploying

The app and sync server deploy together as one Worker:

```bash
pnpm deploy       # runs `cf deploy`
```

The GitHub Actions deploy workflow builds once and validates the build with a dry run on every
pull request (no credentials needed). On pushes to `main` it deploys that same build, once the
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets are set.

## Testing approach

The engine's tests run in Node with no browser. Collaboration is tested with two independent Yjs
documents that are synced manually, so tests control exactly when updates arrive:

- offline edits on both clients converge to the same board,
- concurrent edits to different properties of a shape are both kept,
- concurrent edits to the same property resolve identically on every client,
- undo never reverts a collaborator's change,
- malformed shapes and presence data from other clients are rejected.

## Roadmap

- Resize and rotate handles
- Text and sticky notes
- Spatial index (R-tree) for hit-testing on very large boards
- Smooth interpolation of remote cursors
- Read-only share links and authentication
- Playwright tests with two browser contexts

## License

[MIT](./LICENSE) © Chandan Chatterjee
