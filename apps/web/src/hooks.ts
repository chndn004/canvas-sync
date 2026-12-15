import {
  BoardStore,
  readPeers,
  type AwarenessLike,
  type Editor,
  type EditorState,
  type Peer,
  type Theme,
} from '@canvas-sync/engine';
import { useEffect, useState, useSyncExternalStore } from 'react';
import YProvider from 'y-partyserver/provider';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';

export type ConnectionStatus = 'connecting' | 'connected' | 'offline';

export interface Session {
  store: BoardStore;
  awareness: YProvider['awareness'];
}

/** How long to wait for the local copy before showing the board anyway. */
const LOCAL_LOAD_TIMEOUT_MS = 1500;

/**
 * Opens a board: local IndexedDB copy first (works offline), then the live connection.
 * The session is only exposed once the local copy has loaded, so a reload never flashes an
 * empty board and loading isn't recorded as an undoable change.
 */
export function useSession(roomId: string) {
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');

  useEffect(() => {
    let active = true;
    const doc = new Y.Doc();
    const local = new IndexeddbPersistence(`canvas-sync:${roomId}`, doc);
    const provider = new YProvider(window.location.host, roomId, doc, { party: 'board' });
    let store: BoardStore | null = null;

    const onStatus = ({ status }: { status: string }) => {
      if (status === 'connected') setStatus('connected');
      else setStatus(navigator.onLine ? 'connecting' : 'offline');
    };
    provider.on('status', onStatus);

    const timeout = new Promise((resolve) => setTimeout(resolve, LOCAL_LOAD_TIMEOUT_MS));
    void Promise.race([local.whenSynced, timeout]).then(() => {
      if (!active) return;
      store = new BoardStore(doc);
      setSession({ store, awareness: provider.awareness });
    });

    return () => {
      active = false;
      provider.off('status', onStatus);
      store?.destroy();
      provider.destroy();
      void local.destroy();
      doc.destroy();
      setSession(null);
    };
  }, [roomId]);

  return { session, status };
}

const noopSubscribe = () => () => {};

export function useEditorState(editor: Editor | null): EditorState | null {
  return useSyncExternalStore(
    editor ? editor.subscribe : noopSubscribe,
    editor ? editor.getState : () => null,
  );
}

const peerSnapshots = new WeakMap<AwarenessLike, { key: string; peers: Peer[] }>();

/** Returns the same array until someone joins, leaves or renames. */
function getPeersSnapshot(awareness: AwarenessLike): Peer[] {
  const peers = readPeers(awareness);
  const key = peers.map((p) => `${p.clientId}:${p.name}:${p.color}`).join('|');
  const cached = peerSnapshots.get(awareness);
  if (cached?.key === key) return cached.peers;
  peerSnapshots.set(awareness, { key, peers });
  return peers;
}

/**
 * Peers for the presence bar. Awareness changes on every cursor move, so the snapshot only
 * changes when the list of people does, keeping re-renders rare.
 */
export function usePeers(awareness: AwarenessLike): Peer[] {
  return useSyncExternalStore(
    (onChange) => {
      awareness.on('change', onChange);
      return () => awareness.off('change', onChange);
    },
    () => getPeersSnapshot(awareness),
  );
}

const darkQuery = '(prefers-color-scheme: dark)';

export function useTheme(): Theme {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(darkQuery);
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    },
    () => (window.matchMedia(darkQuery).matches ? 'dark' : 'light'),
  );
}
