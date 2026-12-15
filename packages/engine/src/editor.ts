import { panBy, screenToWorld, zoomAt, type Camera } from './camera.js';
import { boundsIntersect, hitTestShapes, shapeBounds } from './geometry.js';
import { readPeers, type AwarenessLike } from './presence.js';
import { render, type Peer } from './renderer.js';
import type { BoardStore } from './store.js';
import { FreehandTool } from './tools/freehand.js';
import { HandTool } from './tools/hand.js';
import { SelectTool } from './tools/select.js';
import { ShapeTool } from './tools/shape.js';
import type { Tool, ToolContext, ToolPointerEvent } from './tools/tool.js';
import type { Bounds, ColorName, Point, Shape, Theme, ToolId } from './types.js';

export interface EditorState {
  tool: ToolId;
  color: ColorName;
  selectionCount: number;
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
}

export interface EditorOptions {
  canvas: HTMLCanvasElement;
  store: BoardStore;
  awareness?: AwarenessLike;
  theme?: Theme;
}

const TOOL_SHORTCUTS: Record<string, ToolId> = {
  v: 'select',
  h: 'hand',
  r: 'rect',
  o: 'ellipse',
  a: 'arrow',
  p: 'freehand',
};

/** Hit tolerance in screen pixels, so shapes are equally easy to click at any zoom. */
const HIT_TOLERANCE_PX = 6;
/** Presence updates are throttled; every update is a network message to every peer. */
const PRESENCE_INTERVAL_MS = 40;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable || target.closest('input, textarea, select, [role="dialog"]') !== null
  );
}

/**
 * Wires a canvas to a board: input handling, tools, camera, presence and the render loop.
 * Framework-agnostic; the React app only calls its public methods and subscribes to state.
 */
export class Editor implements ToolContext {
  readonly store: BoardStore;
  camera: Camera = { x: 0, y: 0, zoom: 1 };
  color: ColorName = 'ink';
  strokeWidth = 2;
  selection: ReadonlySet<string> = new Set();

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx2d: CanvasRenderingContext2D;
  private readonly awareness?: AwarenessLike;
  private theme: Theme;
  private size = { width: 0, height: 0, dpr: 1 };

  private readonly tools: Record<ToolId, Tool>;
  private toolId: ToolId = 'select';
  private readonly handTool: HandTool;
  /** Set while panning with space or the middle mouse button, overriding the active tool. */
  private panOverride: 'space' | 'pointer' | null = null;
  private activePointer: number | null = null;

  private hoverId: string | null = null;
  private marquee: Bounds | null = null;
  private peers: Peer[] = [];

  private frame = 0;
  private presenceTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingCursor: Point | null | undefined;

  private state: EditorState;
  private readonly listeners = new Set<() => void>();
  private readonly cleanup: Array<() => void> = [];

  constructor({ canvas, store, awareness, theme = 'light' }: EditorOptions) {
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) throw new Error('Canvas 2D is not supported');
    this.canvas = canvas;
    this.ctx2d = ctx2d;
    this.store = store;
    this.awareness = awareness;
    this.theme = theme;

    this.handTool = new HandTool(this);
    this.tools = {
      select: new SelectTool(this),
      hand: this.handTool,
      rect: new ShapeTool(this, 'rect'),
      ellipse: new ShapeTool(this, 'ellipse'),
      arrow: new ShapeTool(this, 'arrow'),
      freehand: new FreehandTool(this),
    };
    this.state = this.computeState();

    this.listen(canvas, 'pointerdown', this.onPointerDown);
    this.listen(canvas, 'pointermove', this.onPointerMove);
    this.listen(canvas, 'pointerup', this.onPointerUp);
    this.listen(canvas, 'pointercancel', this.onPointerCancel);
    this.listen(canvas, 'pointerleave', this.onPointerLeave);
    this.listen(canvas, 'wheel', this.onWheel, { passive: false });
    this.listen(window, 'keydown', this.onKeyDown);
    this.listen(window, 'keyup', this.onKeyUp);
    this.listen(window, 'blur', this.onBlur);

    const resizeObserver = new ResizeObserver(() => this.resize());
    resizeObserver.observe(canvas);
    this.cleanup.push(() => resizeObserver.disconnect());

    this.cleanup.push(store.subscribe(this.onStoreChange));

    if (awareness) {
      const onAwareness = () => {
        this.peers = readPeers(awareness);
        this.requestRender();
      };
      awareness.on('change', onAwareness);
      this.cleanup.push(() => awareness.off('change', onAwareness));
      onAwareness();
    }

    this.resize();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    if (this.presenceTimer) clearTimeout(this.presenceTimer);
    this.awareness?.setLocalStateField('cursor', null);
    this.awareness?.setLocalStateField('selection', []);
    for (const fn of this.cleanup) fn();
    this.listeners.clear();
  }

  // ---------------------------------------------------------------------------
  // Public API (used by the UI)

  getState = (): EditorState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  setTool(id: ToolId) {
    if (id === this.toolId) return;
    this.tools[this.toolId].cancel?.();
    this.toolId = id;
    this.hoverId = null;
    this.updateCursor();
    this.emit();
    this.requestRender();
  }

  setColor(color: ColorName) {
    this.color = color;
    if (this.selection.size) this.store.setColor(this.selection, color);
    this.emit();
  }

  setTheme(theme: Theme) {
    this.theme = theme;
    this.requestRender();
  }

  deleteSelection() {
    if (!this.selection.size) return;
    this.store.delete(this.selection);
    this.setSelection([]);
  }

  selectAll() {
    this.setTool('select');
    this.setSelection(this.store.getShapes().map((s) => s.id));
  }

  undo() {
    this.tools[this.toolId].cancel?.();
    this.store.undo();
  }

  redo() {
    this.tools[this.toolId].cancel?.();
    this.store.redo();
  }

  zoomBy(factor: number) {
    this.setCamera(
      zoomAt(this.camera, { x: this.size.width / 2, y: this.size.height / 2 }, factor),
    );
  }

  resetZoom() {
    this.zoomBy(1 / this.camera.zoom);
  }

  // ---------------------------------------------------------------------------
  // ToolContext

  setSelection(ids: Iterable<string>) {
    const next = new Set(ids);
    if (next.size === this.selection.size && [...next].every((id) => this.selection.has(id))) {
      return;
    }
    this.selection = next;
    this.schedulePresence();
    this.emit();
    this.requestRender();
  }

  setHover(id: string | null) {
    if (id === this.hoverId) return;
    this.hoverId = id;
    this.requestRender();
  }

  setMarquee(bounds: Bounds | null) {
    this.marquee = bounds;
    this.requestRender();
  }

  panBy(dxScreen: number, dyScreen: number) {
    this.setCamera(panBy(this.camera, dxScreen, dyScreen));
  }

  hitTest(world: Point): Shape | undefined {
    return hitTestShapes(this.store.getShapes(), world, HIT_TOLERANCE_PX / this.camera.zoom);
  }

  shapesIn(bounds: Bounds): Shape[] {
    return this.store.getShapes().filter((s) => boundsIntersect(shapeBounds(s), bounds));
  }

  // ---------------------------------------------------------------------------
  // Input

  private get activeTool(): Tool {
    return this.panOverride ? this.handTool : this.tools[this.toolId];
  }

  private toToolEvent(e: PointerEvent | WheelEvent): ToolPointerEvent {
    const rect = this.canvas.getBoundingClientRect();
    const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    return { screen, world: screenToWorld(this.camera, screen), shiftKey: e.shiftKey };
  }

  private onPointerDown = (e: PointerEvent) => {
    if (this.activePointer !== null) return; // Ignore extra fingers for now.
    if (e.button === 1) this.panOverride = 'pointer';
    else if (e.button !== 0) return;

    e.preventDefault();
    this.canvas.focus({ preventScroll: true });
    this.canvas.setPointerCapture(e.pointerId);
    this.activePointer = e.pointerId;
    this.activeTool.onPointerDown?.(this.toToolEvent(e));
    this.updateCursor();
  };

  private onPointerMove = (e: PointerEvent) => {
    const event = this.toToolEvent(e);
    this.pendingCursor = event.world;
    this.schedulePresence();
    if (this.activePointer !== null && e.pointerId !== this.activePointer) return;
    this.activeTool.onPointerMove?.(event);
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerId !== this.activePointer) return;
    this.activeTool.onPointerUp?.(this.toToolEvent(e));
    this.endPointer(e.pointerId);
  };

  private onPointerCancel = (e: PointerEvent) => {
    if (e.pointerId !== this.activePointer) return;
    this.activeTool.cancel?.();
    this.endPointer(e.pointerId);
  };

  private onPointerLeave = () => {
    this.pendingCursor = null;
    this.schedulePresence();
    this.setHover(null);
  };

  private endPointer(pointerId: number) {
    if (this.canvas.hasPointerCapture(pointerId)) this.canvas.releasePointerCapture(pointerId);
    this.activePointer = null;
    if (this.panOverride === 'pointer') this.panOverride = null;
    this.updateCursor();
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      // Pinch-to-zoom on trackpads arrives as ctrl+wheel.
      const factor = Math.exp(-e.deltaY * 0.01);
      this.setCamera(zoomAt(this.camera, this.toToolEvent(e).screen, factor));
    } else {
      this.panBy(-e.deltaX, -e.deltaY);
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (isEditableTarget(e.target)) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();

    if (mod) {
      let handled = true;
      if (key === 'z' && e.shiftKey) this.redo();
      else if (key === 'z') this.undo();
      else if (key === 'y') this.redo();
      else if (key === 'a') this.selectAll();
      else if (key === '=' || key === '+') this.zoomBy(1.25);
      else if (key === '-') this.zoomBy(0.8);
      else if (key === '0') this.resetZoom();
      else handled = false;
      if (handled) e.preventDefault();
      return;
    }

    if (e.key === ' ') {
      e.preventDefault();
      if (!this.panOverride && this.activePointer === null) {
        this.panOverride = 'space';
        this.updateCursor();
      }
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      this.deleteSelection();
      return;
    }
    if (e.key === 'Escape') {
      this.activeTool.cancel?.();
      this.setSelection([]);
      this.setTool('select');
      return;
    }
    if (e.key.startsWith('Arrow') && this.selection.size) {
      // Keyboard nudging, so shapes can be positioned without a pointer.
      e.preventDefault();
      const step = (e.shiftKey ? 10 : 1) / this.camera.zoom;
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      if (!e.repeat) this.store.beginAction();
      this.store.move(this.selection, dx, dy);
      return;
    }
    const tool = TOOL_SHORTCUTS[key];
    if (tool && !e.repeat) this.setTool(tool);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    if (e.key === ' ' && this.panOverride === 'space') {
      if (this.activePointer === null) this.panOverride = null;
      this.updateCursor();
    }
  };

  private onBlur = () => {
    if (this.panOverride === 'space') this.panOverride = null;
    this.updateCursor();
  };

  // ---------------------------------------------------------------------------
  // Internals

  private listen<K extends keyof HTMLElementEventMap>(
    target: HTMLElement | Window,
    type: K,
    handler: (e: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ) {
    target.addEventListener(type, handler as EventListener, options);
    this.cleanup.push(() => target.removeEventListener(type, handler as EventListener, options));
  }

  private onStoreChange = () => {
    // Drop ids that were deleted (possibly by someone else).
    const existing = [...this.selection].filter((id) => this.store.getShape(id));
    if (existing.length !== this.selection.size) this.setSelection(existing);
    this.emit();
    this.requestRender();
  };

  private setCamera(camera: Camera) {
    this.camera = camera;
    this.emit();
    this.requestRender();
  }

  private updateCursor() {
    this.canvas.style.cursor = this.activeTool.cursor;
  }

  private resize() {
    const dpr = window.devicePixelRatio || 1;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    this.size = { width, height, dpr };
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.draw();
  }

  private requestRender() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  private draw() {
    render(this.ctx2d, {
      ...this.size,
      camera: this.camera,
      theme: this.theme,
      shapes: this.store.getShapes(),
      selection: this.selection,
      hoverId: this.hoverId,
      marquee: this.marquee,
      peers: this.peers,
    });
  }

  private schedulePresence() {
    if (!this.awareness || this.presenceTimer) return;
    this.presenceTimer = setTimeout(() => {
      this.presenceTimer = null;
      if (this.pendingCursor !== undefined) {
        this.awareness?.setLocalStateField('cursor', this.pendingCursor);
        this.pendingCursor = undefined;
      }
      this.awareness?.setLocalStateField('selection', [...this.selection]);
    }, PRESENCE_INTERVAL_MS);
  }

  private computeState(): EditorState {
    return {
      tool: this.toolId,
      color: this.color,
      selectionCount: this.selection.size,
      zoom: this.camera.zoom,
      canUndo: this.store.canUndo(),
      canRedo: this.store.canRedo(),
    };
  }

  /** Publishes a new state object only when something the UI shows actually changed. */
  private emit() {
    const next = this.computeState();
    const prev = this.state;
    if (
      next.tool === prev.tool &&
      next.color === prev.color &&
      next.selectionCount === prev.selectionCount &&
      next.zoom === prev.zoom &&
      next.canUndo === prev.canUndo &&
      next.canRedo === prev.canRedo
    ) {
      return;
    }
    this.state = next;
    for (const listener of this.listeners) listener();
  }
}
