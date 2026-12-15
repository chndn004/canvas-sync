import * as Y from 'yjs';
import { COLOR_NAMES, type ColorName, type Shape } from './types.js';

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type NewShape = DistributiveOmit<Shape, 'id' | 'z'> & { id?: string };
export type ShapePatch = Partial<Record<'x' | 'y' | 'w' | 'h' | 'dx' | 'dy', number>>;

type ShapeMap = Y.Map<unknown>;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Converts a Yjs shape map into a plain shape. Documents arrive from other clients, so they're
 * treated as untrusted input: anything malformed is skipped instead of crashing the renderer.
 */
function readShape(id: string, m: ShapeMap): Shape | null {
  const type = m.get('type');
  const x = m.get('x');
  const y = m.get('y');
  const z = m.get('z');
  const strokeWidth = m.get('strokeWidth');
  const rawColor = m.get('color');
  if (!isNum(x) || !isNum(y) || !isNum(z) || !isNum(strokeWidth)) return null;
  const color: ColorName = COLOR_NAMES.includes(rawColor as ColorName)
    ? (rawColor as ColorName)
    : 'ink';
  const base = { id, x, y, z, color, strokeWidth: Math.min(Math.max(strokeWidth, 1), 32) };

  switch (type) {
    case 'rect':
    case 'ellipse': {
      const w = m.get('w');
      const h = m.get('h');
      return isNum(w) && isNum(h) ? { ...base, type, w, h } : null;
    }
    case 'arrow': {
      const dx = m.get('dx');
      const dy = m.get('dy');
      return isNum(dx) && isNum(dy) ? { ...base, type, dx, dy } : null;
    }
    case 'freehand': {
      const arr = m.get('points');
      if (!(arr instanceof Y.Array)) return null;
      const points = (arr.toArray() as unknown[]).filter(isNum);
      if (points.length < 2 || points.length % 2 !== 0) return null;
      return { ...base, type, points };
    }
    default:
      return null;
  }
}

function byPaintOrder(a: Shape, b: Shape): number {
  return a.z - b.z || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function createId(): string {
  return crypto.randomUUID();
}

/**
 * The whiteboard's data model on top of a Yjs document.
 *
 * Every shape is its own `Y.Map`, so concurrent edits to different properties of the same shape
 * (one user moves it while another recolors it) merge instead of overwriting each other.
 */
export class BoardStore {
  readonly doc: Y.Doc;
  readonly shapes: Y.Map<ShapeMap>;
  readonly undoManager: Y.UndoManager;

  private readonly cache = new Map<string, Shape>();
  private sorted: Shape[] | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(doc: Y.Doc) {
    this.doc = doc;
    this.shapes = doc.getMap('shapes');

    // Only changes made through this store (origin === this) are undoable, so undo never
    // reverts a collaborator's work. Grouping is explicit: each user action calls
    // `beginAction()`, and everything until the next call is one undo step.
    this.undoManager = new Y.UndoManager(this.shapes, {
      trackedOrigins: new Set([this]),
      captureTimeout: Number.POSITIVE_INFINITY,
    });

    this.shapes.forEach((_m, id) => this.refresh(id));
    this.shapes.observeDeep(this.onChange);
    this.undoManager.on('stack-item-added', this.notify);
    this.undoManager.on('stack-item-popped', this.notify);
  }

  destroy() {
    this.shapes.unobserveDeep(this.onChange);
    this.undoManager.destroy();
    this.listeners.clear();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Shapes in paint order (bottom first). The array is cached until the next change. */
  getShapes(): readonly Shape[] {
    this.sorted ??= [...this.cache.values()].sort(byPaintOrder);
    return this.sorted;
  }

  getShape(id: string): Shape | undefined {
    return this.cache.get(id);
  }

  /** Starts a new undo step. Call at the start of every user action. */
  beginAction() {
    this.undoManager.stopCapturing();
  }

  create(input: NewShape): string {
    const id = input.id ?? createId();
    const shapes = this.getShapes();
    const z = shapes.length ? shapes[shapes.length - 1]!.z + 1 : 0;

    this.transact(() => {
      const m: ShapeMap = new Y.Map();
      for (const [key, value] of Object.entries(input)) {
        if (key === 'id') continue;
        if (key === 'points') {
          const arr = new Y.Array<number>();
          arr.push(value as number[]);
          m.set('points', arr);
        } else {
          m.set(key, value);
        }
      }
      m.set('z', z);
      this.shapes.set(id, m);
    });
    return id;
  }

  update(id: string, patch: ShapePatch) {
    const m = this.shapes.get(id);
    if (!m) return;
    this.transact(() => {
      for (const [key, value] of Object.entries(patch)) {
        if (value !== undefined && m.get(key) !== value) m.set(key, value);
      }
    });
  }

  /** Appends points to a freehand stroke. Only the new points are synced, not the whole stroke. */
  appendPoints(id: string, points: number[]) {
    const arr = this.shapes.get(id)?.get('points');
    if (arr instanceof Y.Array) this.transact(() => arr.push(points));
  }

  move(ids: Iterable<string>, dx: number, dy: number) {
    if (dx === 0 && dy === 0) return;
    this.transact(() => {
      for (const id of ids) {
        const m = this.shapes.get(id);
        const shape = this.cache.get(id);
        if (!m || !shape) continue;
        m.set('x', shape.x + dx);
        m.set('y', shape.y + dy);
      }
    });
  }

  setColor(ids: Iterable<string>, color: ColorName) {
    this.beginAction();
    this.transact(() => {
      for (const id of ids) this.shapes.get(id)?.set('color', color);
    });
  }

  delete(ids: Iterable<string>) {
    this.beginAction();
    this.transact(() => {
      for (const id of ids) this.shapes.delete(id);
    });
  }

  /** Reverts the current action without leaving it on the redo stack (e.g. an accidental click). */
  discardAction() {
    this.undoManager.undo();
    this.undoManager.clear(false, true);
  }

  undo() {
    this.undoManager.undo();
  }

  redo() {
    this.undoManager.redo();
  }

  canUndo() {
    return this.undoManager.canUndo();
  }

  canRedo() {
    return this.undoManager.canRedo();
  }

  private transact(fn: () => void) {
    this.doc.transact(fn, this);
  }

  private refresh(id: string) {
    const m = this.shapes.get(id);
    const shape = m instanceof Y.Map ? readShape(id, m) : null;
    if (shape) this.cache.set(id, shape);
    else this.cache.delete(id);
  }

  // Incremental: only shapes touched by a transaction are re-read.
  private onChange = (events: Array<Y.YEvent<Y.AbstractType<unknown>>>) => {
    const touched = new Set<string>();
    for (const event of events) {
      if (event.target === this.shapes) {
        for (const key of event.changes.keys.keys()) touched.add(key);
      } else if (typeof event.path[0] === 'string') {
        touched.add(event.path[0]);
      }
    }
    for (const id of touched) this.refresh(id);
    this.sorted = null;
    this.notify();
  };

  private notify = () => {
    for (const listener of this.listeners) listener();
  };
}
