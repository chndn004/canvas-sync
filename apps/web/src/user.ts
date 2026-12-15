import type { PresenceUser } from '@canvas-sync/engine';

const STORAGE_KEY = 'canvas-sync:user';

export const USER_COLORS = [
  '#e11d48',
  '#ea580c',
  '#ca8a04',
  '#16a34a',
  '#0891b2',
  '#2563eb',
  '#7c3aed',
  '#c026d3',
];

const ADJECTIVES = ['Swift', 'Calm', 'Bright', 'Bold', 'Clever', 'Gentle', 'Lucky', 'Quiet'];
const ANIMALS = ['Otter', 'Falcon', 'Panda', 'Fox', 'Heron', 'Lynx', 'Koala', 'Orca'];

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

function randomUser(): PresenceUser {
  return { name: `${pick(ADJECTIVES)} ${pick(ANIMALS)}`, color: pick(USER_COLORS) };
}

export function loadUser(): PresenceUser {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as unknown;
    if (
      stored &&
      typeof (stored as PresenceUser).name === 'string' &&
      USER_COLORS.includes((stored as PresenceUser).color)
    ) {
      return stored as PresenceUser;
    }
  } catch {
    // Corrupt or unavailable storage: fall through to a fresh identity.
  }
  const user = randomUser();
  saveUser(user);
  return user;
}

export function saveUser(user: PresenceUser) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(user));
  } catch {
    // Storage can be unavailable (e.g. blocked cookies); the name just won't persist.
  }
}
