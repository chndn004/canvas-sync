import type { Camera } from '../camera.js';
import type { BoardStore } from '../store.js';
import type { Bounds, ColorName, Point, Shape, ToolId } from '../types.js';

export interface ToolPointerEvent {
  world: Point;
  screen: Point;
  shiftKey: boolean;
}

/** What tools are allowed to do. Implemented by the Editor. */
export interface ToolContext {
  readonly store: BoardStore;
  readonly camera: Camera;
  readonly color: ColorName;
  readonly strokeWidth: number;
  readonly selection: ReadonlySet<string>;
  setSelection(ids: Iterable<string>): void;
  setHover(id: string | null): void;
  setMarquee(bounds: Bounds | null): void;
  setTool(id: ToolId): void;
  panBy(dxScreen: number, dyScreen: number): void;
  hitTest(world: Point): Shape | undefined;
  shapesIn(bounds: Bounds): Shape[];
}

export interface Tool {
  readonly cursor: string;
  onPointerDown?(e: ToolPointerEvent): void;
  onPointerMove?(e: ToolPointerEvent): void;
  onPointerUp?(e: ToolPointerEvent): void;
  /** Called when a gesture is interrupted (pointer cancel, tool switch, Escape). */
  cancel?(): void;
}
