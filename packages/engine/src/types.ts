export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Colors are stored by name, not value. Each client resolves names against its own theme,
 * so a stroke drawn in light mode stays readable for a collaborator in dark mode.
 */
export const COLOR_NAMES = ['ink', 'red', 'orange', 'green', 'blue', 'violet'] as const;
export type ColorName = (typeof COLOR_NAMES)[number];

export type Theme = 'light' | 'dark';

interface BaseShape {
  id: string;
  /** Position of the shape's origin in world coordinates. Moving a shape only changes x/y. */
  x: number;
  y: number;
  color: ColorName;
  strokeWidth: number;
  /** Stacking order. Ties are broken by id so every client sorts identically. */
  z: number;
}

export interface RectShape extends BaseShape {
  type: 'rect';
  w: number;
  h: number;
}

export interface EllipseShape extends BaseShape {
  type: 'ellipse';
  w: number;
  h: number;
}

export interface ArrowShape extends BaseShape {
  type: 'arrow';
  /** End point relative to the origin. */
  dx: number;
  dy: number;
}

export interface FreehandShape extends BaseShape {
  type: 'freehand';
  /** Flat [x0, y0, x1, y1, ...] list relative to the origin. */
  points: number[];
}

export type Shape = RectShape | EllipseShape | ArrowShape | FreehandShape;
export type ShapeType = Shape['type'];

export type ToolId = 'select' | 'hand' | 'rect' | 'ellipse' | 'arrow' | 'freehand';
