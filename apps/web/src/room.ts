const ROOM_PATH = /^\/b\/([a-z0-9]{10,32})\/?$/;
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** 16 random base-36 characters (~82 bits), so board URLs can't be guessed. */
function createRoomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

/** Reads the board id from `/b/:id`, or starts a new board and updates the URL. */
export function getOrCreateRoomId(): string {
  const match = ROOM_PATH.exec(window.location.pathname);
  if (match) return match[1]!;
  const id = createRoomId();
  window.history.replaceState(null, '', `/b/${id}`);
  return id;
}
