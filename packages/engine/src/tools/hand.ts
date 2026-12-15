import type { Point } from '../types.js';
import type { Tool, ToolContext, ToolPointerEvent } from './tool.js';

export class HandTool implements Tool {
  private last: Point | null = null;

  constructor(private readonly ctx: ToolContext) {}

  get cursor() {
    return this.last ? 'grabbing' : 'grab';
  }

  onPointerDown(e: ToolPointerEvent) {
    this.last = e.screen;
  }

  onPointerMove(e: ToolPointerEvent) {
    if (!this.last) return;
    this.ctx.panBy(e.screen.x - this.last.x, e.screen.y - this.last.y);
    this.last = e.screen;
  }

  onPointerUp() {
    this.last = null;
  }

  cancel() {
    this.last = null;
  }
}
