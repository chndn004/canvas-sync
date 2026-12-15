import {
  COLOR_NAMES,
  PALETTE,
  type Editor,
  type EditorState,
  type Theme,
  type ToolId,
} from '@canvas-sync/engine';
import { Button } from '@chandan-labs/ui';
import {
  ArrowUpRight,
  Circle,
  Hand,
  Minus,
  MousePointer2,
  Pencil,
  Plus,
  Redo2,
  Square,
  Trash2,
  Undo2,
  type LucideIcon,
} from 'lucide-react';

const TOOLS: Array<{ id: ToolId; label: string; shortcut: string; icon: LucideIcon }> = [
  { id: 'select', label: 'Select', shortcut: 'V', icon: MousePointer2 },
  { id: 'hand', label: 'Pan', shortcut: 'H', icon: Hand },
  { id: 'rect', label: 'Rectangle', shortcut: 'R', icon: Square },
  { id: 'ellipse', label: 'Ellipse', shortcut: 'O', icon: Circle },
  { id: 'arrow', label: 'Arrow', shortcut: 'A', icon: ArrowUpRight },
  { id: 'freehand', label: 'Pen', shortcut: 'P', icon: Pencil },
];

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl+';

interface ToolbarProps {
  editor: Editor;
  state: EditorState;
  theme: Theme;
}

export function Toolbar({ editor, state, theme }: ToolbarProps) {
  return (
    <div className="panel toolbar" role="toolbar" aria-label="Drawing tools">
      {TOOLS.map(({ id, label, shortcut, icon: Icon }) => (
        <Button
          key={id}
          size="sm"
          variant={state.tool === id ? 'solid' : 'ghost'}
          aria-pressed={state.tool === id}
          aria-label={label}
          aria-keyshortcuts={shortcut}
          title={`${label} (${shortcut})`}
          onClick={() => editor.setTool(id)}
        >
          <Icon size={16} aria-hidden />
        </Button>
      ))}

      <span className="divider" aria-hidden />

      <div className="swatches" role="group" aria-label="Color">
        {COLOR_NAMES.map((name) => (
          <button
            key={name}
            type="button"
            className="swatch"
            style={{ backgroundColor: PALETTE[theme][name] }}
            aria-pressed={state.color === name}
            aria-label={name === 'ink' ? 'Ink' : name[0]!.toUpperCase() + name.slice(1)}
            title={state.selectionCount ? `Recolor selection` : `Draw in ${name}`}
            onClick={() => editor.setColor(name)}
          />
        ))}
      </div>

      {state.selectionCount > 0 && (
        <>
          <span className="divider" aria-hidden />
          <Button
            size="sm"
            variant="ghost"
            tone="danger"
            aria-label={`Delete ${state.selectionCount} selected`}
            aria-keyshortcuts="Delete"
            title="Delete (Del)"
            onClick={() => editor.deleteSelection()}
          >
            <Trash2 size={16} aria-hidden />
          </Button>
        </>
      )}
    </div>
  );
}

export function ViewControls({ editor, state }: { editor: Editor; state: EditorState }) {
  return (
    <div className="panel view-controls" role="toolbar" aria-label="History and zoom">
      <Button
        size="sm"
        variant="ghost"
        aria-label="Undo"
        title={`Undo (${MOD}Z)`}
        disabled={!state.canUndo}
        onClick={() => editor.undo()}
      >
        <Undo2 size={16} aria-hidden />
      </Button>
      <Button
        size="sm"
        variant="ghost"
        aria-label="Redo"
        title={`Redo (${MOD}Shift+Z)`}
        disabled={!state.canRedo}
        onClick={() => editor.redo()}
      >
        <Redo2 size={16} aria-hidden />
      </Button>

      <span className="divider" aria-hidden />

      <Button size="sm" variant="ghost" aria-label="Zoom out" onClick={() => editor.zoomBy(0.8)}>
        <Minus size={16} aria-hidden />
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="zoom-level"
        aria-label={`Zoom ${Math.round(state.zoom * 100)}%. Reset to 100%`}
        title={`Reset zoom (${MOD}0)`}
        onClick={() => editor.resetZoom()}
      >
        {Math.round(state.zoom * 100)}%
      </Button>
      <Button size="sm" variant="ghost" aria-label="Zoom in" onClick={() => editor.zoomBy(1.25)}>
        <Plus size={16} aria-hidden />
      </Button>
    </div>
  );
}
