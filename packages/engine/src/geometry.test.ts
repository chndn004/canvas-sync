import {
  boundsIntersect,
  distanceToSegment,
  hitTest,
  hitTestShapes,
  shapeBounds,
} from './geometry.js';
import type { Shape } from './types.js';

const base = { color: 'ink', strokeWidth: 2, z: 0 } as const;
const rect: Shape = { ...base, id: 'r', type: 'rect', x: 0, y: 0, w: 100, h: 50 };
const ellipse: Shape = { ...base, id: 'e', type: 'ellipse', x: 0, y: 0, w: 100, h: 50 };
const arrow: Shape = { ...base, id: 'a', type: 'arrow', x: 0, y: 0, dx: 100, dy: 0 };
const stroke: Shape = {
  ...base,
  id: 'f',
  type: 'freehand',
  x: 10,
  y: 10,
  points: [0, 0, 10, 0, 10, 10],
};

describe('distanceToSegment', () => {
  it('measures to the nearest point on the segment', () => {
    expect(distanceToSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(3);
  });

  it('measures to an endpoint when the projection falls outside', () => {
    expect(distanceToSegment({ x: 13, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
  });

  it('handles zero-length segments', () => {
    expect(distanceToSegment({ x: 3, y: 4 }, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(5);
  });
});

describe('shapeBounds', () => {
  it('pads by half the stroke width', () => {
    expect(shapeBounds(rect)).toEqual({ minX: -1, minY: -1, maxX: 101, maxY: 51 });
  });

  it('handles arrows pointing in any direction', () => {
    const back: Shape = { ...arrow, x: 100, dx: -100, dy: -20 };
    expect(shapeBounds(back)).toEqual({ minX: -1, minY: -21, maxX: 101, maxY: 1 });
  });

  it('offsets freehand points by the origin', () => {
    expect(shapeBounds(stroke)).toEqual({ minX: 9, minY: 9, maxX: 21, maxY: 21 });
  });
});

describe('hitTest', () => {
  it('distinguishes rectangle strokes from interiors', () => {
    expect(hitTest(rect, { x: 50, y: 1 }, 2)).toBe('stroke');
    expect(hitTest(rect, { x: 50, y: 25 }, 2)).toBe('interior');
    expect(hitTest(rect, { x: 150, y: 25 }, 2)).toBeNull();
  });

  it('detects ellipse outlines and interiors', () => {
    expect(hitTest(ellipse, { x: 100, y: 25 }, 2)).toBe('stroke');
    expect(hitTest(ellipse, { x: 50, y: 25 }, 2)).toBe('interior');
    // Inside the bounding box but outside the ellipse.
    expect(hitTest(ellipse, { x: 3, y: 3 }, 2)).toBeNull();
  });

  it('only hits arrows and freehand strokes near the line', () => {
    expect(hitTest(arrow, { x: 50, y: 2 }, 2)).toBe('stroke');
    expect(hitTest(arrow, { x: 50, y: 10 }, 2)).toBeNull();
    expect(hitTest(stroke, { x: 20, y: 15 }, 2)).toBe('stroke');
    expect(hitTest(stroke, { x: 12, y: 18 }, 2)).toBeNull();
  });
});

describe('hitTestShapes', () => {
  it('returns the topmost shape', () => {
    const top: Shape = { ...rect, id: 'top', z: 1 };
    expect(hitTestShapes([rect, top], { x: 50, y: 1 }, 2)?.id).toBe('top');
  });

  it('prefers a stroke hit below over an interior hit above', () => {
    const small: Shape = { ...rect, id: 'small', x: 40, y: 20, w: 20, h: 10 };
    const bigHollow: Shape = { ...rect, id: 'big', x: 0, y: 0, w: 200, h: 200, z: 1 };
    expect(hitTestShapes([small, bigHollow], { x: 40, y: 25 }, 2)?.id).toBe('small');
  });
});

describe('boundsIntersect', () => {
  it('detects overlap and separation', () => {
    const a = { minX: 0, minY: 0, maxX: 10, maxY: 10 };
    expect(boundsIntersect(a, { minX: 5, minY: 5, maxX: 15, maxY: 15 })).toBe(true);
    expect(boundsIntersect(a, { minX: 11, minY: 0, maxX: 20, maxY: 10 })).toBe(false);
  });
});
