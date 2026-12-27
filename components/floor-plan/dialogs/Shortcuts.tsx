"use client";

import { useTr } from "../i18n";
import { Modal } from "../ui";

const GROUPS: [string, [string, string][]][] = [
  ["Tools", [
    ["V", "Select"], ["H", "Pan"], ["W", "Draw walls"], ["C", "Curved wall"], ["B", "Rectangular room"], ["K", "Split a wall"], ["D", "Doors"], ["N", "Windows"], ["O", "Furniture and objects"], ["P", "Draw the land"], ["A", "Draw an outdoor area"],
    ["M", "Add a dimension"], ["J", "Measure a distance"], ["T", "Text"], ["L", "Draw lines"],
  ]],
  ["Edit", [
    ["Ctrl+Z", "Undo"], ["Ctrl+Shift+Z", "Redo"], ["Ctrl+C", "Copy"], ["Ctrl+X", "Cut"], ["Ctrl+V", "Paste"], ["Ctrl+D", "Duplicate"], ["Ctrl+A", "Select all"], ["Del", "Delete"],
    ["Ctrl+G", "Group"], ["Ctrl+Shift+G", "Ungroup"], ["Ctrl+L", "Lock"], ["Ctrl+H", "Hide"], ["Ctrl+S", "Save now"],
  ]],
  ["Selection", [
    ["R", "Rotate 90°"], ["Shift+R", "Rotate 15°"], ["X", "Flip horizontally"], ["Y", "Flip vertically"], ["F", "Swap hinge side"], ["Shift+F", "Open to the other side"], ["[  ]", "Send to back, bring to front"],
    ["← ↑ → ↓", "Move by one grid step"], ["Shift+←", "Move by ten grid steps"], ["Alt+←", "Move by 1 mm"], ["Shift+click", "Add to the selection"], ["Alt+drag", "Drag a copy"],
  ]],
  ["Drawing", [
    ["3500 Enter", "Exact length"], ["3500@45 Enter", "Length and angle"], ["3500x2400 Enter", "Offset or room size"], ["Shift", "Lock to 45° steps"], ["Backspace", "Remove the last point"], ["Esc", "Stop"], ["G", "Turn snapping on or off"],
  ]],
  ["View", [
    ["1 2 3", "Plan, split, 3D"], ["Q", "Layout mode"], ["0", "Fit the plan"], ["9", "Fit the selection"], ["+  -", "Zoom"], ["Ctrl+scroll", "Zoom"], ["Scroll", "Pan"], ["Space+drag", "Pan"], ["PgUp PgDn", "Floor up or down"], ["?", "This list"],
  ]],
];

export function ShortcutsDialog({ onClose }: { onClose(): void }) {
  const tr = useTr();
  return (
    <Modal title={tr("Keyboard shortcuts")} onClose={onClose} wide>
      <div className="fp-keys">
        {GROUPS.map(([title, list]) => (
          <section key={title}>
            <h3>{tr(title)}</h3>
            <dl>{list.map(([keys, name]) => <div key={keys}><dt>{tr(name)}</dt><dd><kbd>{keys}</kbd></dd></div>)}</dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
