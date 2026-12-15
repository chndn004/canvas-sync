# 3. A custom Canvas 2D engine, independent of React

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

| Option                    | Many shapes         | Control            | What it shows                  |
| ------------------------- | ------------------- | ------------------ | ------------------------------ |
| tldraw / Excalidraw SDK   | Good                | Limited to the SDK | Integration skills             |
| SVG / DOM per shape       | Slows down past ~1k | Full               | Easy hit-testing and a11y      |
| **Canvas 2D, own engine** | **Good**            | **Full**           | **Rendering, input, geometry** |

## Decision

`packages/engine` is a framework-agnostic engine. React only renders the UI around the canvas and
subscribes to a small `EditorState`.

- **Rendering:** one `requestAnimationFrame` per change, never a continuous loop. Shapes outside
  the viewport are culled. Drawing is scaled by `devicePixelRatio` so it stays sharp on high-DPI
  screens. Freehand strokes are smoothed with quadratic curves through segment midpoints.
- **Overlays in screen space:** selection boxes, the marquee and remote cursors are drawn after
  resetting the transform, so they look the same at every zoom level. Remote cursors are drawn on
  the canvas, not as DOM nodes, so 20 collaborators don't mean 20 React re-renders per frame.
- **Tools are small state machines** (`select`, `hand`, `shape`, `freehand`) behind one `Tool`
  interface. Space or middle-drag temporarily switches to panning without changing the active tool.
- **Hit-testing** is done in world space with a tolerance in screen pixels, so shapes are equally
  easy to click at any zoom. Strokes win over interiors, so small shapes inside large hollow ones
  stay selectable.
- **Presence is throttled** to one update every 40 ms, because every update is sent to every peer.

## Consequences

- The engine can be tested without a browser (geometry, camera, store), and reused outside React.
- Canvas content is invisible to screen readers. The canvas is a labelled `application` region with
  keyboard shortcuts for every action (including nudging selections with arrow keys), a shortcuts
  dialog, and a live region that announces who joins and leaves.
- Hit-testing is a linear scan. A spatial index (R-tree) is the next step for very large boards.
