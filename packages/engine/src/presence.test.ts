import { parsePeer, readPeers, type AwarenessLike } from './presence.js';

describe('parsePeer', () => {
  it('reads a well-formed state', () => {
    expect(
      parsePeer(7, {
        user: { name: 'Ada', color: '#4f46e5' },
        cursor: { x: 10, y: 20 },
        selection: ['a', 'b'],
      }),
    ).toEqual({
      clientId: 7,
      name: 'Ada',
      color: '#4f46e5',
      cursor: { x: 10, y: 20 },
      selection: ['a', 'b'],
    });
  });

  it('ignores peers that have not announced a user yet', () => {
    expect(parsePeer(1, {})).toBeNull();
  });

  it('sanitizes untrusted values', () => {
    const peer = parsePeer(1, {
      user: { name: `  ${'x'.repeat(100)}  `, color: 'red; background: url(evil)' },
      cursor: { x: Number.NaN, y: 3 },
      selection: ['ok', 42, null],
    });
    expect(peer?.name).toHaveLength(32);
    expect(peer?.color).toBe('#64748b');
    expect(peer?.cursor).toBeNull();
    expect(peer?.selection).toEqual(['ok']);
  });
});

describe('readPeers', () => {
  it('excludes the local client', () => {
    const awareness: AwarenessLike = {
      clientID: 1,
      getStates: () =>
        new Map([
          [1, { user: { name: 'Me', color: '#000000' } }],
          [2, { user: { name: 'You', color: '#ffffff' } }],
        ]),
      setLocalStateField: () => {},
      on: () => {},
      off: () => {},
    };
    expect(readPeers(awareness).map((p) => p.name)).toEqual(['You']);
  });
});
