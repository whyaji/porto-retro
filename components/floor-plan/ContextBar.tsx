"use client";

import { Fragment, useEffect, useMemo, useRef } from "react";
import { TbRotateClockwise, TbX } from "react-icons/tb";
import { ROOM_CATEGORIES } from "@/lib/floor-plan/catalog/materials";
import { ZONE_TYPES } from "@/lib/floor-plan/catalog/zones";
import { openingType } from "@/lib/floor-plan/catalog/openings";
import type { Unit } from "@/lib/floor-plan/model/schema";
import { editLength } from "@/lib/floor-plan/model/units";
import { useFloor, useStudio, type ToolId } from "@/lib/floor-plan/store";
import { commandsFor, type Command } from "./commands";
import { useTr } from "./i18n";
import { useUi } from "./runtime";
import { IconButton, Segmented, SelectField } from "./ui";

const HINTS: Partial<Record<ToolId, string>> = {
  pan: "Drag to move the view",
  wall: "Click to place corners. Type a length such as {length} and press Enter. Double-click or Esc to stop.",
  arc: "Click the start, the end, then a point on the curve",
  room: "Click two opposite corners, or type a size such as {size}",
  split: "Click a wall where it should be cut",
  dimension: "Click two points, then click where the line should go",
  measure: "Click two points to measure between them",
  note: "Click where the text should go",
  land: "Drag a rectangle, click its corners, or type a size such as {size}",
  zone: "Drag a rectangle, or type a size such as {size}",
  line: "Click to add points. Enter to finish, click the first point to close.",
};

/** A typical size, written the way it is typed in the project's unit. */
const exampleSize = (tool: ToolId, units: Unit) =>
  (tool === "land" ? [10_000, 15_000] : [3000, 5000]).map((mm) => editLength(mm, units)).join("x");

/** Actions for the selection, or guidance for the active tool. */
export function ContextBar() {
  const tr = useTr();
  const tool = useStudio((s) => s.tool);
  const selection = useStudio((s) => s.selection);
  const placing = useStudio((s) => s.placing);
  const placingRot = useStudio((s) => s.placingRot);
  const style = useStudio((s) => s.openingStyle);
  const dimMode = useStudio((s) => s.dimMode);
  const units = useStudio((s) => s.project.settings.units);
  const shape = useStudio((s) => s.areaShape);
  const zoneCategory = useStudio((s) => s.zoneCategory);
  const roomType = useStudio((s) => s.roomCategory);
  const { set, setTool } = useStudio.getState();
  const floor = useFloor();
  const commands = useMemo(() => {
    const chosen = new Set(selection);
    return commandsFor(floor.elements.filter((e) => chosen.has(e.id))).filter((c) => c.pinned);
  }, [floor, selection]);

  if (tool === "select") {
    if (!commands.length) return null;
    return (
      <div className="fp-float is-top" role="toolbar" aria-label={tr("Selection actions")}>
        <Groups list={commands} render={(c) => <IconButton key={c.id} icon={c.icon} label={tr(c.label)} keys={c.keys} onClick={c.run} className={c.danger ? "is-danger" : undefined} />} />
      </div>
    );
  }
  const stop = () => setTool("select", { placing: null, placingRot: 0 });
  return (
    <div className="fp-float is-top" role="status">
      {tool === "dimension" && (
        <Segmented label={tr("Direction")} value={dimMode} onChange={(v) => set({ dimMode: v })} options={[["aligned", tr("Aligned")], ["horizontal", tr("Horizontal")], ["vertical", tr("Vertical")]]} />
      )}
      {tool === "zone" && (
        <SelectField bare label={tr("Type")} value={zoneCategory} onChange={(v) => set({ zoneCategory: v })} options={ZONE_TYPES.map((z) => [z.id, tr(z.name)])} />
      )}
      {tool === "room" && (
        <SelectField bare label={tr("Room type")} value={roomType} onChange={(v) => set({ roomCategory: v })} options={ROOM_CATEGORIES.map((c) => [c.id, c.id === "custom" ? tr("Any room") : tr(c.name)])} />
      )}
      {(tool === "zone" || tool === "land") && (
        <Segmented label={tr("Shape")} value={shape} onChange={(v) => set({ areaShape: v })} options={[["rect", tr("Rectangle")], ["free", tr("Free shape")]]} />
      )}
      <span className="fp-hint">
        {(tool === "zone" || tool === "land") && shape === "free" ? tr("Click each corner. Click the first one again or press Enter to close.")
          : tool === "item" && placing ? tr("{name}: click to place, Shift to place several", { name: placing.saved ? placing.name : tr(placing.name) })
          : tool === "opening" ? tr("{name}: click a wall. F swaps the hinge side, Shift places several.", { name: tr(openingType(style).name) })
          : tr(HINTS[tool] ?? "", { length: editLength(3500, units), size: exampleSize(tool, units) })}
      </span>
      {tool === "item" && <IconButton icon={TbRotateClockwise} label={tr("Rotate 90°")} keys="R" onClick={() => set({ placingRot: (placingRot + 90) % 360 })} />}
      <IconButton icon={TbX} label={tr("Stop this tool")} keys="Esc" onClick={stop} />
    </div>
  );
}

function Groups({ list, render }: { list: Command[]; render(c: Command): React.ReactNode }) {
  const names = [...new Set(list.map((c) => c.group))];
  return names.map((g, i) => (
    <Fragment key={g}>
      {i > 0 && <hr />}
      {list.filter((c) => c.group === g).map(render)}
    </Fragment>
  ));
}

/** Right-click menu with every command that fits the selection. */
export function ContextMenu() {
  const tr = useTr();
  const menu = useUi((s) => s.menu);
  const set = useUi((s) => s.set);
  const floor = useFloor();
  const selection = useStudio((s) => s.selection);
  const box = useRef<HTMLDivElement>(null);
  const commands = useMemo(() => {
    const chosen = new Set(selection);
    return menu ? commandsFor(floor.elements.filter((e) => chosen.has(e.id))) : [];
  }, [floor, menu, selection]);

  useEffect(() => {
    if (!menu) return;
    box.current?.querySelector("button")?.focus();
    const away = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) set({ menu: null });
    };
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("blur", away);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      window.removeEventListener("blur", away);
    };
  }, [menu, set]);

  if (!menu) return null;
  const height = Math.min(window.innerHeight - 16, commands.length * 32 + 90);
  const step = (dir: number) => {
    const all = [...(box.current?.querySelectorAll("button") ?? [])];
    all[(all.indexOf(document.activeElement as HTMLButtonElement) + dir + all.length) % all.length]?.focus();
  };
  return (
    <div
      ref={box} className="fp-pop is-menu" role="menu" aria-label={tr("Selection actions")}
      style={{ left: Math.min(menu.x, window.innerWidth - 268), top: Math.max(8, Math.min(menu.y, window.innerHeight - height)), width: 260, maxHeight: height }}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          step(e.key === "ArrowDown" ? 1 : -1);
        }
        if (e.key === "Escape") set({ menu: null });
        e.stopPropagation();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {commands.length > 0 && (
        <Groups list={commands} render={(c) => (
          <button key={c.id} type="button" role="menuitem" className={`fp-item${c.danger ? " is-danger" : ""}`} onClick={() => { set({ menu: null }); c.run(); }}>
            <c.icon aria-hidden />{tr(c.label)}{c.keys && <kbd>{c.keys}</kbd>}
          </button>
        )} />
      )}
      {commands.length > 0 && <hr />}
      <button type="button" role="menuitem" className="fp-item" onClick={() => { set({ menu: null }); useStudio.getState().selectAll(); }}>{tr("Select all")}<kbd>Ctrl+A</kbd></button>
    </div>
  );
}
