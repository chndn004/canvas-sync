import type { Point } from '../types.js';
import type { Tool, ToolContext, ToolPointerEvent } from './tool.js';

/** Minimum distance between recorded points, in screen pixels. Keeps documents small. */
const MIN_POINT_DISTANCE_PX = 2;

export class FreehandTool implements Tool {
  readonly cursor = 'crosshair';
  private drawing: { id: string; origin: Point; last: Point } | null = null;

  constructor(private readonly ctx: ToolContext) {}

  onPointerDown(e: ToolPointerEvent) {
    const { ctx } = this;
    ctx.setSelection([]);
    ctx.store.beginAction();
    const id = ctx.store.create({
      type: 'freehand',
      x: e.world.x,
      y: e.world.y,
      points: [0, 0],
      color: ctx.color,
      strokeWidth: ctx.strokeWidth,
    });
    this.drawing = { id, origin: e.world, last: e.world };
  }

  onPointerMove(e: ToolPointerEvent) {
    if (!this.drawing) return;
    const { id, origin, last } = this.drawing;
    const minDistance = MIN_POINT_DISTANCE_PX / this.ctx.camera.zoom;
    if (Math.hypot(e.world.x - last.x, e.world.y - last.y) < minDistance) return;

    const round = (n: number) => Math.round(n * 100) / 100;
    this.ctx.store.appendPoints(id, [round(e.world.x - origin.x), round(e.world.y - origin.y)]);
    this.drawing.last = e.world;
  }

  onPointerUp() {
    this.drawing = null;
  }

  cancel() {
    this.drawing = null;
  }
}
