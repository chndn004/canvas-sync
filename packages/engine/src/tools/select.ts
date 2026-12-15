import { boundsFromPoints } from '../geometry.js';
import type { Point } from '../types.js';
import type { Tool, ToolContext, ToolPointerEvent } from './tool.js';

type State =
  | { kind: 'idle' }
  | { kind: 'translating'; last: Point }
  | { kind: 'marquee'; origin: Point; base: ReadonlySet<string> };

export class SelectTool implements Tool {
  readonly cursor = 'default';
  private state: State = { kind: 'idle' };

  constructor(private readonly ctx: ToolContext) {}

  onPointerDown(e: ToolPointerEvent) {
    const { ctx } = this;
    const hit = ctx.hitTest(e.world);

    if (!hit) {
      // Shift-drag on empty canvas adds to the existing selection.
      const base = e.shiftKey ? new Set(ctx.selection) : new Set<string>();
      ctx.setSelection(base);
      this.state = { kind: 'marquee', origin: e.world, base };
      return;
    }

    if (e.shiftKey) {
      const next = new Set(ctx.selection);
      if (next.has(hit.id)) next.delete(hit.id);
      else next.add(hit.id);
      ctx.setSelection(next);
      if (!next.has(hit.id)) return;
    } else if (!ctx.selection.has(hit.id)) {
      ctx.setSelection([hit.id]);
    }

    ctx.store.beginAction();
    this.state = { kind: 'translating', last: e.world };
  }

  onPointerMove(e: ToolPointerEvent) {
    const { ctx, state } = this;
    switch (state.kind) {
      case 'idle':
        ctx.setHover(ctx.hitTest(e.world)?.id ?? null);
        break;
      case 'translating':
        // Apply each frame's delta to the current position, so a collaborator's move that arrives
        // mid-drag isn't overwritten with a position computed when the drag started.
        ctx.store.move(ctx.selection, e.world.x - state.last.x, e.world.y - state.last.y);
        this.state = { kind: 'translating', last: e.world };
        break;
      case 'marquee': {
        const bounds = boundsFromPoints(state.origin, e.world);
        ctx.setMarquee(bounds);
        ctx.setSelection([...state.base, ...ctx.shapesIn(bounds).map((s) => s.id)]);
        break;
      }
    }
  }

  onPointerUp() {
    this.cancel();
  }

  cancel() {
    if (this.state.kind === 'marquee') this.ctx.setMarquee(null);
    this.state = { kind: 'idle' };
  }
}
