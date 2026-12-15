import type { Point } from '../types.js';
import type { Tool, ToolContext, ToolPointerEvent } from './tool.js';

type DrawableType = 'rect' | 'ellipse' | 'arrow';

/** Shapes smaller than this on screen are treated as accidental clicks and discarded. */
const MIN_SIZE_PX = 3;

export class ShapeTool implements Tool {
  readonly cursor = 'crosshair';
  private drawing: { id: string; origin: Point } | null = null;

  constructor(
    private readonly ctx: ToolContext,
    private readonly type: DrawableType,
  ) {}

  onPointerDown(e: ToolPointerEvent) {
    const { ctx } = this;
    ctx.setSelection([]);
    ctx.store.beginAction();
    const common = { x: e.world.x, y: e.world.y, color: ctx.color, strokeWidth: ctx.strokeWidth };
    const id =
      this.type === 'arrow'
        ? ctx.store.create({ ...common, type: 'arrow', dx: 0, dy: 0 })
        : ctx.store.create({ ...common, type: this.type, w: 0, h: 0 });
    this.drawing = { id, origin: e.world };
  }

  onPointerMove(e: ToolPointerEvent) {
    if (!this.drawing) return;
    const { id, origin } = this.drawing;
    let dx = e.world.x - origin.x;
    let dy = e.world.y - origin.y;

    if (this.type === 'arrow') {
      if (e.shiftKey) [dx, dy] = snapAngle(dx, dy);
      this.ctx.store.update(id, { dx, dy });
      return;
    }

    if (e.shiftKey) {
      // Square / circle.
      const size = Math.max(Math.abs(dx), Math.abs(dy));
      dx = Math.sign(dx || 1) * size;
      dy = Math.sign(dy || 1) * size;
    }
    // Store normalized geometry (positive width/height) so every client hit-tests the same way.
    this.ctx.store.update(id, {
      x: Math.min(origin.x, origin.x + dx),
      y: Math.min(origin.y, origin.y + dy),
      w: Math.abs(dx),
      h: Math.abs(dy),
    });
  }

  onPointerUp() {
    if (!this.drawing) return;
    const { ctx } = this;
    const { id } = this.drawing;
    this.drawing = null;

    const shape = ctx.store.getShape(id);
    const size =
      shape?.type === 'arrow'
        ? Math.hypot(shape.dx, shape.dy)
        : shape && 'w' in shape
          ? Math.max(shape.w, shape.h)
          : 0;

    if (size * ctx.camera.zoom < MIN_SIZE_PX) {
      ctx.store.discardAction();
      return;
    }
    ctx.setTool('select');
    ctx.setSelection([id]);
  }

  cancel() {
    if (this.drawing) {
      this.ctx.store.discardAction();
      this.drawing = null;
    }
  }
}

/** Snaps a vector to the nearest 45° angle, preserving its length. */
function snapAngle(dx: number, dy: number): [number, number] {
  const length = Math.hypot(dx, dy);
  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  return [Math.cos(angle) * length, Math.sin(angle) * length];
}
