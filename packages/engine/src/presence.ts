import type { Peer } from './renderer.js';
import type { Point } from './types.js';

/**
 * The subset of the y-protocols `Awareness` API the engine uses. Declared structurally so the
 * engine doesn't depend on a particular provider.
 */
export interface AwarenessLike {
  clientID: number;
  getStates(): Map<number, Record<string, unknown>>;
  setLocalStateField(field: string, value: unknown): void;
  on(event: 'change', listener: () => void): void;
  off(event: 'change', listener: () => void): void;
}

export interface PresenceUser {
  name: string;
  color: string;
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const FALLBACK_COLOR = '#64748b';
const MAX_NAME_LENGTH = 32;

const isPoint = (v: unknown): v is Point =>
  typeof v === 'object' &&
  v !== null &&
  Number.isFinite((v as Point).x) &&
  Number.isFinite((v as Point).y);

/** Reads one peer's awareness state. Like documents, presence comes from other clients and is untrusted. */
export function parsePeer(clientId: number, state: Record<string, unknown>): Peer | null {
  const user = state.user as Partial<PresenceUser> | undefined;
  if (!user || typeof user.name !== 'string') return null;

  const selection = Array.isArray(state.selection)
    ? state.selection.filter((id): id is string => typeof id === 'string').slice(0, 1000)
    : [];

  return {
    clientId,
    name: user.name.trim().slice(0, MAX_NAME_LENGTH) || 'Anonymous',
    color:
      typeof user.color === 'string' && HEX_COLOR.test(user.color) ? user.color : FALLBACK_COLOR,
    cursor: isPoint(state.cursor) ? { x: state.cursor.x, y: state.cursor.y } : null,
    selection,
  };
}

export function readPeers(awareness: AwarenessLike): Peer[] {
  const peers: Peer[] = [];
  awareness.getStates().forEach((state, clientId) => {
    if (clientId === awareness.clientID) return;
    const peer = parsePeer(clientId, state);
    if (peer) peers.push(peer);
  });
  return peers;
}
