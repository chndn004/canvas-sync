import { useState } from 'react';
import { Board } from './Board.js';
import { useSession } from './hooks.js';
import { getOrCreateRoomId } from './room.js';

export function App() {
  const [roomId] = useState(getOrCreateRoomId);
  const { session, status } = useSession(roomId);

  if (!session) {
    return (
      <div className="loading" role="status">
        Opening board…
      </div>
    );
  }
  return <Board session={session} status={status} />;
}
