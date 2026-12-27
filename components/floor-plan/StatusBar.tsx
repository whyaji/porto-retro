"use client";

import { TbChevronDown, TbChevronUp, TbCopy, TbEye, TbEyeOff, TbGridDots, TbLayoutDashboard, TbMagnet, TbMaximize, TbPencil, TbPlus, TbStairs, TbTrash, TbZoomIn, TbZoomOut } from "react-icons/tb";
import { useState } from "react";
import { addFloor, moveInList, setFloors } from "@/lib/floor-plan/model/ops";
import type { Settings, Unit } from "@/lib/floor-plan/model/schema";
import { formatLength, UNITS } from "@/lib/floor-plan/model/units";
import { useFloor, useStudio, useViewport, zoomAt } from "@/lib/floor-plan/store";
import { toggleLayout } from "./editing";
import { useTr } from "./i18n";
import { fitPlan, fitSelection, FULL_ZOOM, zoomBy } from "./runtime";
import { IconButton, Popover, SelectField, Toggle } from "./ui";

const GRIDS = [10, 25, 50, 100, 200, 250, 500, 600, 1000];
const SNAPS: [keyof Settings["snap"], string][] = [["grid", "Grid"], ["walls", "Walls and corners"], ["objects", "Objects"], ["angle", "Angles"], ["guides", "Guides"]];

export function StatusBar() {
  const tr = useTr();
  const settings = useStudio((s) => s.project.settings);
  const setView = useStudio((s) => s.setView);
  const { units, gridSize, snap, canvas } = settings;
  const snapTo = (p: Partial<Settings["snap"]>) => setView((s) => ({ ...s, snap: { ...s.snap, ...p } }));
  return (
    <footer className="fp-status">
      <Floors />
      <hr />
      <SelectField
        bare label={tr("Units")} value={units} options={UNITS.map((u) => [u.id, u.id])}
        onChange={(v) => useStudio.getState().commit((p) => ({ ...p, settings: { ...p.settings, units: v as Unit } }))}
      />
      <Popover label={tr("Grid")} trigger={<><TbGridDots aria-hidden /><span>{formatLength(gridSize, units)}</span></>} width={230}>
        <Toggle label={tr("Show the grid")} value={canvas.grid} onChange={(grid) => setView((s) => ({ ...s, canvas: { ...s.canvas, grid } }))} />
        <SelectField
          label={tr("Spacing")} value={String(gridSize)} onChange={(v) => setView((s) => ({ ...s, gridSize: Number(v) }))}
          options={[...new Set([...GRIDS, gridSize])].sort((a, b) => a - b).map((g) => [String(g), formatLength(g, units)])}
        />
      </Popover>
      <Popover label={tr("Snapping")} triggerClass={`fp-btn${snap.enabled ? " is-on" : ""}`} trigger={<><TbMagnet aria-hidden /><span className="fp-wide-only">{snap.enabled ? tr("Snap on") : tr("Snap off")}</span></>} width={230}>
        <Toggle label={tr("Snapping")} value={snap.enabled} onChange={(enabled) => snapTo({ enabled })} />
        {SNAPS.map(([key, name]) => <Toggle key={key} label={tr(name)} value={snap[key]} disabled={!snap.enabled} onChange={(v) => snapTo({ [key]: v })} />)}
      </Popover>
      <button type="button" className={`fp-btn${canvas.layout ? " is-on" : ""}`} aria-pressed={canvas.layout} onClick={toggleLayout} aria-label={tr("Layout mode")} data-tip={tr("Layout mode: ignore wall thickness")} data-keys="Q">
        <TbLayoutDashboard aria-hidden /><span className="fp-wide-only">{canvas.layout ? tr("Layout on") : tr("Layout off")}</span>
      </button>
      <Coordinates />
      <Zoom />
    </footer>
  );
}

function Coordinates() {
  const cursor = useViewport((s) => s.cursor);
  const units = useStudio((s) => s.project.settings.units);
  const n = useStudio((s) => s.selection.length);
  const tr = useTr();
  return (
    <p className="fp-coords" aria-hidden>
      {cursor && <><span>X {formatLength(cursor.x, units, false)}</span><span>Y {formatLength(cursor.y, units, false)}</span></>}
      {n > 0 && <span>{tr("{n} selected", { n })}</span>}
    </p>
  );
}

function Zoom() {
  const tr = useTr();
  const zoom = useViewport((s) => s.zoom);
  const flat = useStudio((s) => s.view !== "3d");
  return (
    <div className="fp-zoom">
      <IconButton icon={TbZoomOut} label={tr("Zoom out")} keys="-" onClick={() => zoomBy(0.8)} />
      {flat && (
        <Popover label={tr("Zoom level")} trigger={<span className="fp-zoom-value">{Math.round((zoom / FULL_ZOOM) * 100)}%</span>} width={190}>
          {(close) => (
            <>
              {[25, 50, 100, 200, 400].map((p) => (
                <button key={p} type="button" className="fp-item" onClick={() => { zoomAt((p / 100) * FULL_ZOOM / useViewport.getState().zoom); close(); }}>{p}%</button>
              ))}
              <hr />
              <button type="button" className="fp-item" onClick={() => { fitPlan(); close(); }}>{tr("Fit the plan")}<kbd>0</kbd></button>
              <button type="button" className="fp-item" onClick={() => { fitSelection(); close(); }}>{tr("Fit the selection")}<kbd>9</kbd></button>
            </>
          )}
        </Popover>
      )}
      <IconButton icon={TbZoomIn} label={tr("Zoom in")} keys="+" onClick={() => zoomBy(1.25)} />
      <IconButton icon={TbMaximize} label={tr("Fit the plan")} keys="0" onClick={fitPlan} />
    </div>
  );
}

function Floors() {
  const tr = useTr();
  const project = useStudio((s) => s.project);
  const floor = useFloor();
  const { commit, openFloor, showFloor, toast } = useStudio.getState();
  const [renaming, setRenaming] = useState<string | null>(null);
  const { floors } = project;

  const add = (copy: boolean) => {
    let id = "";
    commit((p) => {
      const source = p.floors.find((f) => f.id === floor.id);
      const r = addFloor(p, copy && source ? tr("{name} copy", { name: source.name }) : tr("Floor {n}", { n: p.floors.length + 1 }), copy ? source : undefined);
      id = r.id;
      return r.project;
    });
    openFloor(id);
    requestAnimationFrame(fitPlan);
  };
  const remove = (id: string) => {
    if (floors.length === 1) return toast("A building needs at least one floor", "error");
    commit((p) => setFloors(p, p.floors.filter((f) => f.id !== id)));
    if (id === floor.id) requestAnimationFrame(fitPlan);
    toast("Floor deleted. Undo brings it back.");
  };
  const rename = (id: string, name: string) => {
    setRenaming(null);
    if (name.trim()) commit((p) => (p.floors.some((f) => f.id === id && f.name !== name.trim()) ? { ...p, floors: p.floors.map((f) => (f.id === id ? { ...f, name: name.trim() } : f)) } : p));
  };

  return (
    <Popover label={tr("Floors")} trigger={<><TbStairs aria-hidden /><span className="fp-floor-name">{floor.name}</span><TbChevronUp aria-hidden /></>} width={340} className="fp-floors">
      <ul>
        {floors.map((f, i) => ({ f, i })).reverse().map(({ f, i }) => (
          <li key={f.id} className={f.id === floor.id ? "is-on" : ""}>
            {renaming === f.id ? (
              <input
                className="fp-text" autoFocus defaultValue={f.name} aria-label={tr("Floor name")} onFocus={(e) => e.currentTarget.select()} onBlur={(e) => rename(f.id, e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
              />
            ) : <button type="button" className="fp-item" aria-current={f.id === floor.id || undefined} onClick={() => { if (f.id !== floor.id) { openFloor(f.id); requestAnimationFrame(fitPlan); } }}>{f.name}</button>}
            <button type="button" className="fp-btn is-small" aria-label={tr("Move {name} up", { name: f.name })} disabled={i === floors.length - 1} onClick={() => commit((p) => setFloors(p, moveInList(p.floors, i, i + 1)))}><TbChevronUp aria-hidden /></button>
            <button type="button" className="fp-btn is-small" aria-label={tr("Move {name} down", { name: f.name })} disabled={i === 0} onClick={() => commit((p) => setFloors(p, moveInList(p.floors, i, i - 1)))}><TbChevronDown aria-hidden /></button>
            <button type="button" className="fp-btn is-small" aria-label={tr("Rename {name}", { name: f.name })} data-tip={tr("Rename")} onClick={() => setRenaming(f.id)}><TbPencil aria-hidden /></button>
            <button type="button" className="fp-btn is-small" aria-pressed={!f.visible} aria-label={f.visible ? tr("Hide {name} in 3D", { name: f.name }) : tr("Show {name} in 3D", { name: f.name })} data-tip={f.visible ? tr("Hide in 3D") : tr("Show in 3D")} onClick={() => showFloor(f.id, !f.visible)}>{f.visible ? <TbEye aria-hidden /> : <TbEyeOff aria-hidden />}</button>
            <button type="button" className="fp-btn is-small" aria-label={tr("Delete {name}", { name: f.name })} data-tip={tr("Delete")} onClick={() => remove(f.id)}><TbTrash aria-hidden /></button>
          </li>
        ))}
      </ul>
      <div className="fp-actions is-pair">
        <button type="button" className="fp-btn is-wide" onClick={() => add(false)}><TbPlus aria-hidden /><span>{tr("Add a floor")}</span></button>
        <button type="button" className="fp-btn is-wide" onClick={() => add(true)}><TbCopy aria-hidden /><span>{tr("Duplicate this floor")}</span></button>
      </div>
    </Popover>
  );
}
