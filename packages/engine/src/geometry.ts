import type { Bounds, Point, Shape } from './types.js';

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function shapeBounds(shape: Shape): Bounds {
  const pad = shape.strokeWidth / 2;
  let minX: number;
  let minY: number;
  let maxX: number;
  let maxY: number;

  switch (shape.type) {
    case 'rect':
    case 'ellipse':
      minX = shape.x;
      minY = shape.y;
      maxX = shape.x + shape.w;
      maxY = shape.y + shape.h;
      break;
    case 'arrow':
      minX = Math.min(shape.x, shape.x + shape.dx);
      minY = Math.min(shape.y, shape.y + shape.dy);
      maxX = Math.max(shape.x, shape.x + shape.dx);
      maxY = Math.max(shape.y, shape.y + shape.dy);
      break;
    case 'freehand': {
      minX = minY = Infinity;
      maxX = maxY = -Infinity;
      for (let i = 0; i < shape.points.length; i += 2) {
        const x = shape.x + shape.points[i]!;
        const y = shape.y + shape.points[i + 1]!;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
      if (minX === Infinity) minX = maxX = shape.x;
      if (minY === Infinity) minY = maxY = shape.y;
      break;
    }
  }

  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function boundsFromPoints(a: Point, b: Point): Bounds {
  return {
    minX: Math.min(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxX: Math.max(a.x, b.x),
    maxY: Math.max(a.y, b.y),
  };
}

export function unionBounds(list: Bounds[]): Bounds | null {
  if (list.length === 0) return null;
  return list.reduce((acc, b) => ({
    minX: Math.min(acc.minX, b.minX),
    minY: Math.min(acc.minY, b.minY),
    maxX: Math.max(acc.maxX, b.maxX),
    maxY: Math.max(acc.maxY, b.maxY),
  }));
}

export type HitKind = 'stroke' | 'interior';

/**
 * Returns how a point hits a shape, if at all. Strokes win over interiors so a small shape drawn
 * inside a larger hollow one stays selectable.
 */
export function hitTest(shape: Shape, p: Point, tolerance: number): HitKind | null {
  const tol = tolerance + shape.strokeWidth / 2;

  switch (shape.type) {
    case 'rect': {
      const { x, y, w, h } = shape;
      const inside = p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
      const edge = Math.min(
        distanceToSegment(p, { x, y }, { x: x + w, y }),
        distanceToSegment(p, { x: x + w, y }, { x: x + w, y: y + h }),
        distanceToSegment(p, { x: x + w, y: y + h }, { x, y: y + h }),
        distanceToSegment(p, { x, y: y + h }, { x, y }),
      );
      if (edge <= tol) return 'stroke';
      return inside ? 'interior' : null;
    }
    case 'ellipse': {
      const rx = shape.w / 2;
      const ry = shape.h / 2;
      if (rx === 0 || ry === 0) {
        return distanceToSegment(
          p,
          { x: shape.x, y: shape.y },
          { x: shape.x + shape.w, y: shape.y + shape.h },
        ) <= tol
          ? 'stroke'
          : null;
      }
      const nx = (p.x - (shape.x + rx)) / rx;
      const ny = (p.y - (shape.y + ry)) / ry;
      const d = Math.sqrt(nx * nx + ny * ny);
      // Approximate distance to the outline by scaling the normalized error by the smaller radius.
      if (Math.abs(d - 1) * Math.min(rx, ry) <= tol) return 'stroke';
      return d <= 1 ? 'interior' : null;
    }
    case 'arrow':
      return distanceToSegment(
        p,
        { x: shape.x, y: shape.y },
        { x: shape.x + shape.dx, y: shape.y + shape.dy },
      ) <= tol
        ? 'stroke'
        : null;
    case 'freehand': {
      const pts = shape.points;
      if (pts.length === 2) {
        return Math.hypot(p.x - (shape.x + pts[0]!), p.y - (shape.y + pts[1]!)) <= tol
          ? 'stroke'
          : null;
      }
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const a = { x: shape.x + pts[i]!, y: shape.y + pts[i + 1]! };
        const b = { x: shape.x + pts[i + 2]!, y: shape.y + pts[i + 3]! };
        if (distanceToSegment(p, a, b) <= tol) return 'stroke';
      }
      return null;
    }
  }
}

/** Finds the topmost shape under a point. `shapes` must be in paint order (bottom first). */
export function hitTestShapes(
  shapes: readonly Shape[],
  p: Point,
  tolerance: number,
): Shape | undefined {
  let interiorHit: Shape | undefined;
  for (let i = shapes.length - 1; i >= 0; i--) {
    const shape = shapes[i]!;
    const hit = hitTest(shape, p, tolerance);
    if (hit === 'stroke') return shape;
    if (hit === 'interior' && !interiorHit) interiorHit = shape;
  }
  return interiorHit;
}
