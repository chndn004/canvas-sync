import { viewportBounds, worldToScreen, type Camera } from './camera.js';
import { boundsIntersect, shapeBounds, unionBounds } from './geometry.js';
import type { Bounds, ColorName, Point, Shape, Theme } from './types.js';

export const PALETTE: Record<Theme, Record<ColorName, string>> = {
  light: {
    ink: '#1e293b',
    red: '#dc2626',
    orange: '#ea580c',
    green: '#16a34a',
    blue: '#2563eb',
    violet: '#7c3aed',
  },
  dark: {
    ink: '#e2e8f0',
    red: '#f87171',
    orange: '#fb923c',
    green: '#4ade80',
    blue: '#60a5fa',
    violet: '#a78bfa',
  },
};

const CHROME: Record<Theme, { grid: string; selection: string; marqueeFill: string }> = {
  light: {
    grid: 'rgb(15 23 42 / 0.14)',
    selection: '#4f46e5',
    marqueeFill: 'rgb(79 70 229 / 0.08)',
  },
  dark: {
    grid: 'rgb(226 232 240 / 0.14)',
    selection: '#818cf8',
    marqueeFill: 'rgb(129 140 248 / 0.12)',
  },
};

export interface Peer {
  clientId: number;
  name: string;
  color: string;
  cursor: Point | null;
  selection: string[];
}

export interface RenderState {
  /** Size in CSS pixels. */
  width: number;
  height: number;
  dpr: number;
  camera: Camera;
  theme: Theme;
  shapes: readonly Shape[];
  selection: ReadonlySet<string>;
  hoverId: string | null;
  marquee: Bounds | null;
  peers: readonly Peer[];
}

const GRID_SPACING = 24;

/** Draws one frame and returns how many shapes were drawn (after culling). */
export function render(ctx: CanvasRenderingContext2D, state: RenderState): number {
  const { width, height, dpr, camera, theme } = state;
  const chrome = CHROME[theme];

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  drawGrid(ctx, camera, width, height, chrome.grid);

  // World space.
  const view = viewportBounds(camera, width, height);
  ctx.setTransform(
    dpr * camera.zoom,
    0,
    0,
    dpr * camera.zoom,
    -camera.x * camera.zoom * dpr,
    -camera.y * camera.zoom * dpr,
  );
  let drawn = 0;
  for (const shape of state.shapes) {
    if (!boundsIntersect(shapeBounds(shape), view)) continue;
    drawShape(ctx, shape, PALETTE[theme][shape.color]);
    drawn++;
  }

  // Screen space: overlays keep a constant 1px look at any zoom level.
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const byId = new Map(state.shapes.map((s) => [s.id, s]));
  const boundsOf = (ids: Iterable<string>) =>
    [...ids].flatMap((id) => {
      const s = byId.get(id);
      return s ? [shapeBounds(s)] : [];
    });

  for (const peer of state.peers) {
    for (const b of boundsOf(peer.selection)) {
      drawBox(ctx, camera, b, peer.color, [4, 3]);
    }
  }

  if (state.hoverId && !state.selection.has(state.hoverId)) {
    const hovered = boundsOf([state.hoverId])[0];
    if (hovered) drawBox(ctx, camera, hovered, chrome.selection, [], 0.5);
  }

  const selected = boundsOf(state.selection);
  for (const b of selected) drawBox(ctx, camera, b, chrome.selection);
  if (selected.length > 1) {
    drawBox(ctx, camera, unionBounds(selected)!, chrome.selection, [6, 4]);
  }

  if (state.marquee) {
    const a = worldToScreen(camera, { x: state.marquee.minX, y: state.marquee.minY });
    const b = worldToScreen(camera, { x: state.marquee.maxX, y: state.marquee.maxY });
    ctx.fillStyle = chrome.marqueeFill;
    ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.strokeStyle = chrome.selection;
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    ctx.strokeRect(a.x + 0.5, a.y + 0.5, b.x - a.x, b.y - a.y);
  }

  for (const peer of state.peers) {
    if (peer.cursor) drawCursor(ctx, worldToScreen(camera, peer.cursor), peer);
  }

  return drawn;
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  width: number,
  height: number,
  color: string,
) {
  // Thin out the grid when zoomed out so dots never get denser than 12px apart on screen.
  let spacing = GRID_SPACING;
  while (spacing * camera.zoom < 12) spacing *= 4;
  const step = spacing * camera.zoom;
  const offsetX = -((camera.x * camera.zoom) % step);
  const offsetY = -((camera.y * camera.zoom) % step);
  const size = 1.5;

  ctx.fillStyle = color;
  for (let x = offsetX; x < width; x += step) {
    for (let y = offsetY; y < height; y += step) {
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
    }
  }
}

function drawShape(ctx: CanvasRenderingContext2D, shape: Shape, color: string) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = shape.strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);

  switch (shape.type) {
    case 'rect':
      ctx.strokeRect(shape.x, shape.y, shape.w, shape.h);
      break;
    case 'ellipse':
      ctx.beginPath();
      ctx.ellipse(
        shape.x + shape.w / 2,
        shape.y + shape.h / 2,
        Math.abs(shape.w / 2),
        Math.abs(shape.h / 2),
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      break;
    case 'arrow':
      drawArrow(ctx, shape.x, shape.y, shape.x + shape.dx, shape.y + shape.dy, shape.strokeWidth);
      break;
    case 'freehand':
      drawStroke(ctx, shape);
      break;
  }
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  strokeWidth: number,
) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  const length = Math.hypot(x2 - x1, y2 - y1);
  if (length > 0) {
    const head = Math.min(length / 2, 10 + strokeWidth * 2);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    for (const side of [-1, 1]) {
      const a = angle + Math.PI - side * (Math.PI / 7);
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 + Math.cos(a) * head, y2 + Math.sin(a) * head);
    }
  }
  ctx.stroke();
}

/** Smooths the stroke with quadratic curves through the midpoints of each segment. */
function drawStroke(ctx: CanvasRenderingContext2D, shape: Extract<Shape, { type: 'freehand' }>) {
  const { x, y, points } = shape;
  if (points.length === 2) {
    ctx.beginPath();
    ctx.arc(x + points[0]!, y + points[1]!, shape.strokeWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(x + points[0]!, y + points[1]!);
  for (let i = 2; i + 2 < points.length; i += 2) {
    const cx = x + points[i]!;
    const cy = y + points[i + 1]!;
    const mx = (cx + x + points[i + 2]!) / 2;
    const my = (cy + y + points[i + 3]!) / 2;
    ctx.quadraticCurveTo(cx, cy, mx, my);
  }
  ctx.lineTo(x + points[points.length - 2]!, y + points[points.length - 1]!);
  ctx.stroke();
}

function drawBox(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  b: Bounds,
  color: string,
  dash: number[] = [],
  alpha = 1,
) {
  const pad = 4;
  const a = worldToScreen(camera, { x: b.minX, y: b.minY });
  const c = worldToScreen(camera, { x: b.maxX, y: b.maxY });
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash(dash);
  ctx.strokeRect(
    Math.round(a.x - pad) + 0.5,
    Math.round(a.y - pad) + 0.5,
    Math.round(c.x - a.x + pad * 2),
    Math.round(c.y - a.y + pad * 2),
  );
  ctx.restore();
}

function drawCursor(ctx: CanvasRenderingContext2D, p: Point, peer: Peer) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 16);
  ctx.lineTo(4.5, 12);
  ctx.lineTo(8, 19);
  ctx.lineTo(10.5, 18);
  ctx.lineTo(7, 11);
  ctx.lineTo(12, 11);
  ctx.closePath();
  ctx.fillStyle = peer.color;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.font = '500 12px Inter, ui-sans-serif, system-ui, sans-serif';
  const label = peer.name;
  const textWidth = ctx.measureText(label).width;
  const lx = 12;
  const ly = 20;
  ctx.beginPath();
  ctx.roundRect(lx, ly, textWidth + 12, 20, 6);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, lx + 6, ly + 10.5);
  ctx.restore();
}
