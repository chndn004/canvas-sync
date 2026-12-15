import type { AwarenessLike, PresenceUser } from '@canvas-sync/engine';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
  TextField,
} from '@chandan-labs/ui';
import { Check, Copy, Keyboard, Share2 } from 'lucide-react';
import { useState } from 'react';
import type { ConnectionStatus } from './hooks.js';
import { usePeers } from './hooks.js';

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  connected: 'Live',
  connecting: 'Connecting…',
  offline: 'Offline: changes are saved on this device',
};

const MAX_AVATARS = 4;

interface PresenceBarProps {
  awareness: AwarenessLike;
  status: ConnectionStatus;
  user: PresenceUser;
  onRename(name: string): void;
}

export function PresenceBar({ awareness, status, user, onRename }: PresenceBarProps) {
  const peers = usePeers(awareness);
  const people = [{ clientId: -1, name: `${user.name} (you)`, color: user.color }, ...peers];
  const overflow = people.length - MAX_AVATARS;

  return (
    <div className="panel presence">
      <span className={`status status-${status}`} title={STATUS_LABEL[status]}>
        <span className="status-dot" aria-hidden />
        <span className="status-label">
          {status === 'offline' ? 'Offline' : STATUS_LABEL[status]}
        </span>
      </span>

      <ul className="avatars" aria-label={`${people.length} people on this board`}>
        {people.slice(0, MAX_AVATARS).map((p) => (
          <li
            key={p.clientId}
            className="avatar"
            style={{ backgroundColor: p.color }}
            title={p.name}
          >
            <span aria-hidden>{p.name.slice(0, 1).toUpperCase()}</span>
            <span className="visually-hidden">{p.name}</span>
          </li>
        ))}
        {overflow > 0 && (
          <li className="avatar avatar-overflow" title={`${overflow} more`}>
            +{overflow}
          </li>
        )}
      </ul>
      {/* Announces joins and leaves to screen reader users. */}
      <p className="visually-hidden" aria-live="polite">
        {peers.length === 0
          ? 'You are the only one here.'
          : `${peers.map((p) => p.name).join(', ')} ${peers.length === 1 ? 'is' : 'are'} here.`}
      </p>

      <ShortcutsDialog />
      <ShareDialog user={user} onRename={onRename} />
    </div>
  );
}

function ShareDialog({ user, onRename }: Pick<PresenceBarProps, 'user' | 'onRename'>) {
  const [copied, setCopied] = useState(false);
  const url = window.location.href;

  const copy = async () => {
    await navigator.clipboard.writeText(url);
    setCopied(true);
  };

  return (
    <Dialog onOpenChange={() => setCopied(false)}>
      <DialogTrigger asChild>
        <Button size="sm" startIcon={<Share2 size={16} aria-hidden />}>
          Share
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Share this board</DialogTitle>
        <DialogDescription>
          Anyone with the link can view and edit. Boards keep working offline and sync when you
          reconnect.
        </DialogDescription>
        <form
          className="share-form"
          onSubmit={(e) => {
            e.preventDefault();
            const name = new FormData(e.currentTarget).get('name');
            if (typeof name === 'string') onRename(name);
          }}
        >
          <div className="copy-row">
            <TextField label="Board link" value={url} readOnly onFocus={(e) => e.target.select()} />
            <Button
              variant="outline"
              onClick={copy}
              startIcon={copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
            >
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <TextField
            name="name"
            label="Your name"
            description="Shown next to your cursor."
            defaultValue={user.name}
            maxLength={32}
            autoComplete="nickname"
          />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost">Close</Button>
            </DialogClose>
            <Button type="submit">Save name</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const SHORTCUTS: Array<[string, string]> = [
  ['V / H', 'Select / pan'],
  ['R / O / A / P', 'Rectangle / ellipse / arrow / pen'],
  ['Space + drag', 'Pan'],
  ['Scroll', 'Pan'],
  ['Ctrl + scroll, pinch', 'Zoom'],
  ['Shift while drawing', 'Square, circle or 45° arrow'],
  ['Shift + click', 'Add to selection'],
  ['Arrow keys', 'Nudge selection (Shift: 10px)'],
  ['Delete', 'Delete selection'],
  ['Ctrl/⌘ + Z', 'Undo (only your own changes)'],
  ['Ctrl/⌘ + Shift + Z', 'Redo'],
  ['Ctrl/⌘ + A', 'Select all'],
  ['Escape', 'Cancel / deselect'],
];

function ShortcutsDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts"
        >
          <Keyboard size={16} aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <DialogDescription>
          Everything on the board can be done from the keyboard.
        </DialogDescription>
        <dl className="shortcuts">
          {SHORTCUTS.map(([keys, action]) => (
            <div key={keys}>
              <dt>
                <kbd>{keys}</kbd>
              </dt>
              <dd>{action}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
