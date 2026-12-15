import * as Y from 'yjs';
import { BoardStore } from './store.js';

/** Two clients with their own documents, like two browsers. Sync is manual so tests control when it happens. */
function createPeers() {
  const docA = new Y.Doc();
  const docB = new Y.Doc();
  const a = new BoardStore(docA);
  const b = new BoardStore(docB);
  const sync = () => {
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA, Y.encodeStateVector(docB)), 'remote');
    Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB, Y.encodeStateVector(docA)), 'remote');
  };
  return { a, b, sync };
}

const rect = { type: 'rect', x: 0, y: 0, w: 100, h: 50, color: 'ink', strokeWidth: 2 } as const;

describe('BoardStore', () => {
  it('creates shapes in paint order', () => {
    const store = new BoardStore(new Y.Doc());
    const first = store.create(rect);
    const second = store.create({ ...rect, x: 10 });
    expect(store.getShapes().map((s) => s.id)).toEqual([first, second]);
  });

  it('moves shapes by a delta', () => {
    const store = new BoardStore(new Y.Doc());
    const id = store.create(rect);
    store.move([id], 15, -5);
    expect(store.getShape(id)).toMatchObject({ x: 15, y: -5 });
  });

  it('appends freehand points incrementally', () => {
    const store = new BoardStore(new Y.Doc());
    const id = store.create({
      type: 'freehand',
      x: 0,
      y: 0,
      points: [0, 0],
      color: 'blue',
      strokeWidth: 2,
    });
    store.appendPoints(id, [5, 5, 10, 8]);
    expect(store.getShape(id)).toMatchObject({ points: [0, 0, 5, 5, 10, 8] });
  });

  describe('collaboration', () => {
    it('converges when two clients edit offline and then sync', () => {
      const { a, b, sync } = createPeers();
      a.create({ ...rect, id: 'from-a' });
      b.create({ ...rect, id: 'from-b', x: 200 });
      sync();

      expect(a.getShapes()).toEqual(b.getShapes());
      expect(
        a
          .getShapes()
          .map((s) => s.id)
          .sort(),
      ).toEqual(['from-a', 'from-b']);
    });

    it('merges concurrent edits to different properties of the same shape', () => {
      const { a, b, sync } = createPeers();
      a.create({ ...rect, id: 'shape' });
      sync();

      a.move(['shape'], 40, 40); // A moves it...
      b.setColor(['shape'], 'red'); // ...while B recolors it.
      sync();

      for (const store of [a, b]) {
        expect(store.getShape('shape')).toMatchObject({ x: 40, y: 40, color: 'red' });
      }
    });

    it('resolves concurrent edits to the same property identically on both clients', () => {
      const { a, b, sync } = createPeers();
      a.create({ ...rect, id: 'shape' });
      sync();

      a.update('shape', { w: 300 });
      b.update('shape', { w: 500 });
      sync();

      // Last-writer-wins is decided by Yjs deterministically, so both clients agree on the winner.
      const winner = a.getShape('shape');
      expect(winner).toEqual(b.getShape('shape'));
      expect(winner?.type === 'rect' && [300, 500].includes(winner.w)).toBe(true);
    });

    it('keeps a stable paint order when two clients add shapes at the same z', () => {
      const { a, b, sync } = createPeers();
      a.create({ ...rect, id: 'a' });
      b.create({ ...rect, id: 'b' });
      sync();
      expect(a.getShapes().map((s) => s.id)).toEqual(b.getShapes().map((s) => s.id));
    });

    it('notifies subscribers about remote changes', () => {
      const { a, b, sync } = createPeers();
      const listener = vi.fn();
      b.subscribe(listener);
      a.create(rect);
      sync();
      expect(listener).toHaveBeenCalled();
    });
  });

  describe('undo', () => {
    it('undoes and redoes a local action', () => {
      const store = new BoardStore(new Y.Doc());
      store.beginAction();
      const id = store.create(rect);
      store.undo();
      expect(store.getShape(id)).toBeUndefined();
      store.redo();
      expect(store.getShape(id)).toBeDefined();
    });

    it('groups a whole gesture into one undo step', () => {
      const store = new BoardStore(new Y.Doc());
      store.beginAction();
      const id = store.create(rect);
      for (let i = 0; i < 10; i++) store.update(id, { w: 100 + i * 10 });
      store.undo();
      expect(store.getShapes()).toHaveLength(0);
    });

    it('discards an action without making it redoable', () => {
      const store = new BoardStore(new Y.Doc());
      store.beginAction();
      store.create(rect);
      store.discardAction();
      expect(store.getShapes()).toHaveLength(0);
      expect(store.canRedo()).toBe(false);
    });

    it("never undoes a collaborator's changes", () => {
      const { a, b, sync } = createPeers();
      a.beginAction();
      a.create({ ...rect, id: 'mine' });
      b.beginAction();
      b.create({ ...rect, id: 'theirs' });
      sync();

      a.undo();
      sync();

      for (const store of [a, b]) {
        expect(store.getShape('mine')).toBeUndefined();
        expect(store.getShape('theirs')).toBeDefined();
      }
      expect(a.canUndo()).toBe(false);
    });
  });

  describe('untrusted input', () => {
    it('skips malformed shapes from other clients instead of crashing', () => {
      const doc = new Y.Doc();
      const store = new BoardStore(doc);
      const shapes = doc.getMap<Y.Map<unknown>>('shapes');
      doc.transact(() => {
        const bad = new Y.Map<unknown>();
        bad.set('type', 'rect');
        bad.set('x', 'not a number');
        shapes.set('bad', bad);
        const unknown = new Y.Map<unknown>();
        unknown.set('type', 'hexagon');
        shapes.set('unknown', unknown);
      }, 'remote');

      expect(store.getShapes()).toEqual([]);
    });

    it('falls back to a safe color and clamps stroke width', () => {
      const doc = new Y.Doc();
      const store = new BoardStore(doc);
      const id = store.create(rect);
      doc.transact(() => {
        const m = doc.getMap<Y.Map<unknown>>('shapes').get(id)!;
        m.set('color', 'javascript:alert(1)');
        m.set('strokeWidth', 10_000);
      }, 'remote');

      expect(store.getShape(id)).toMatchObject({ color: 'ink', strokeWidth: 32 });
    });
  });
});
