import { Editor } from '@canvas-sync/engine';
import { useCallback, useEffect, useState } from 'react';
import { type ConnectionStatus, type Session, useEditorState, useTheme } from './hooks.js';
import { PresenceBar } from './PresenceBar.js';
import { Toolbar, ViewControls } from './Toolbar.js';
import { loadUser, saveUser } from './user.js';

interface BoardProps {
  session: Session;
  status: ConnectionStatus;
}

export function Board({ session, status }: BoardProps) {
  const { store, awareness } = session;
  const theme = useTheme();
  const [user, setUser] = useState(loadUser);
  const [editor, setEditor] = useState<Editor | null>(null);
  const state = useEditorState(editor);

  // React 19 ref callbacks can return a cleanup function, which ties the Editor's lifetime
  // to the canvas element without an extra effect.
  const canvasRef = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      if (!canvas) return;
      const instance = new Editor({ canvas, store, awareness });
      setEditor(instance);
      return () => {
        instance.destroy();
        setEditor(null);
      };
    },
    [store, awareness],
  );

  useEffect(() => {
    editor?.setTheme(theme);
  }, [editor, theme]);

  useEffect(() => {
    awareness.setLocalStateField('user', user);
  }, [awareness, user]);

  const rename = (name: string) => {
    const next = { ...user, name: name.trim() || user.name };
    saveUser(next);
    setUser(next);
  };

  return (
    <main className="board">
      <canvas
        ref={canvasRef}
        tabIndex={0}
        // `application` tells screen readers the canvas handles its own keyboard input. The rule
        // assumes focusable elements shouldn't take this role, which doesn't fit a drawing surface.
        // eslint-disable-next-line jsx-a11y/no-interactive-element-to-noninteractive-role
        role="application"
        aria-roledescription="whiteboard"
        aria-label="Whiteboard canvas"
        aria-describedby="canvas-help"
      />
      <p id="canvas-help" className="visually-hidden">
        Use the toolbar or keyboard shortcuts to draw. Press V to select, arrow keys to move the
        selection, and Delete to remove it. The Keyboard shortcuts button in the top bar lists every
        shortcut.
      </p>

      {editor && state && (
        <>
          <ViewControls editor={editor} state={state} />
          <Toolbar editor={editor} state={state} theme={theme} />
        </>
      )}
      <PresenceBar awareness={awareness} status={status} user={user} onRename={rename} />
    </main>
  );
}
