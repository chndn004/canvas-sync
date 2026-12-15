import {
  MAX_ZOOM,
  MIN_ZOOM,
  panBy,
  screenToWorld,
  viewportBounds,
  worldToScreen,
  zoomAt,
} from './camera.js';

describe('camera', () => {
  const camera = { x: 100, y: 50, zoom: 2 };

  it('round-trips between screen and world coordinates', () => {
    const screen = { x: 40, y: 80 };
    const world = screenToWorld(camera, screen);
    expect(world).toEqual({ x: 120, y: 90 });
    expect(worldToScreen(camera, world)).toEqual(screen);
  });

  it('pans in screen pixels regardless of zoom', () => {
    expect(panBy(camera, 20, -10)).toEqual({ x: 90, y: 55, zoom: 2 });
  });

  it('keeps the point under the cursor fixed while zooming', () => {
    const cursor = { x: 300, y: 200 };
    const before = screenToWorld(camera, cursor);
    const zoomed = zoomAt(camera, cursor, 1.5);
    expect(zoomed.zoom).toBe(3);
    const after = screenToWorld(zoomed, cursor);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('clamps zoom', () => {
    expect(zoomAt(camera, { x: 0, y: 0 }, 1000).zoom).toBe(MAX_ZOOM);
    expect(zoomAt(camera, { x: 0, y: 0 }, 0.0001).zoom).toBe(MIN_ZOOM);
  });

  it('computes the visible world area', () => {
    expect(viewportBounds(camera, 800, 600)).toEqual({ minX: 100, minY: 50, maxX: 500, maxY: 350 });
  });
});
