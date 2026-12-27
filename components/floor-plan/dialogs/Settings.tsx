"use client";

import { useState } from "react";
import { addFloor } from "@/lib/floor-plan/model/ops";
import type { Project, Settings } from "@/lib/floor-plan/model/schema";
import { UNITS } from "@/lib/floor-plan/model/units";
import { useStudio } from "@/lib/floor-plan/store";
import { CompassFields } from "../Compass";
import { useTr } from "../i18n";
import { setTheme, useUi } from "../runtime";
import { ColorField, LengthField, Modal, NumberField, Segmented, SelectField, SliderField, TextField, Toggle } from "../ui";

const TYPES: [string, string][] = [
  ["house", "House"], ["apartment", "Apartment"], ["boarding", "Boarding house"], ["office", "Office building"], ["shop", "Shop"], ["cafe", "Cafe or restaurant"],
  ["school", "School"], ["clinic", "Clinic"], ["warehouse", "Warehouse"], ["other", "Other"],
];
type Tab = "building" | "canvas" | "display";

export function SettingsDialog({ onClose }: { onClose(): void }) {
  const tr = useTr();
  const [tab, setTab] = useState<Tab>("building");
  return (
    <Modal title={tr("Settings")} onClose={onClose}>
      <Segmented label={tr("Settings")} value={tab} onChange={setTab} options={[["building", tr("Building")], ["canvas", tr("Drawing area")], ["display", tr("Display")]]} />
      <div className="fp-form">
        {tab === "building" && <Building />}
        {tab === "canvas" && <Canvas />}
        {tab === "display" && <Display />}
      </div>
    </Modal>
  );
}

function Building() {
  const tr = useTr();
  const project = useStudio((s) => s.project);
  const { commit, toast } = useStudio.getState();
  const { settings } = project;
  const { defaults } = settings;
  const put = (p: Partial<Settings>) => commit((x) => ({ ...x, settings: { ...x.settings, ...p } }));
  const size = (key: keyof Settings["defaults"]) => (v: number) => put({ defaults: { ...defaults, [key]: v } });

  const setFloors = (n: number) => {
    if (n === project.floors.length) return;
    if (n < project.floors.length && project.floors.slice(n).some((f) => f.elements.length)) toast("Upper floors removed. Undo brings them back.");
    commit((p) => {
      let next: Project = { ...p, floors: p.floors.slice(0, n) };
      while (next.floors.length < n) next = addFloor(next, tr("Floor {n}", { n: next.floors.length + 1 })).project;
      return next;
    });
  };
  /** Existing floors, and the walls that reach their ceilings, take the new heights. */
  const applyHeights = () => {
    commit((p) => ({
      ...p,
      floors: p.floors.map((f) => ({
        ...f, height: p.settings.floorHeight, ceilingHeight: p.settings.ceilingHeight,
        elements: f.elements.map((e) => (e.type === "wall" && Math.abs(e.height - f.ceilingHeight) < 1 ? { ...e, height: p.settings.ceilingHeight } : e)),
      })),
    }));
    toast("Applied to every floor", "success");
  };
  const differs = project.floors.some((f) => f.height !== settings.floorHeight || f.ceilingHeight !== settings.ceilingHeight);

  return (
    <>
      <TextField label={tr("Building name")} value={project.name} onCommit={(name) => name.trim() && commit((p) => ({ ...p, name: name.trim() }))} />
      <SelectField label={tr("Building type")} value={settings.buildingType} onChange={(buildingType) => put({ buildingType })} options={TYPES.map(([id, name]) => [id, tr(name)])} />
      <SelectField label={tr("Units")} value={settings.units} onChange={(v) => put({ units: v as Settings["units"] })} options={UNITS.map((u) => [u.id, tr(u.name)])} />
      <h3>{tr("Floors")}</h3>
      <NumberField label={tr("Number of floors")} value={project.floors.length} min={1} max={30} digits={0} onCommit={setFloors} />
      <LengthField label={tr("Floor to floor")} value={settings.floorHeight} min={1000} max={30000} step={50} onCommit={(v) => put({ floorHeight: Math.max(v, settings.ceilingHeight) })} />
      <LengthField label={tr("Ceiling height")} value={settings.ceilingHeight} min={1000} max={30000} step={50} onCommit={(v) => put({ ceilingHeight: v, floorHeight: Math.max(settings.floorHeight, v) })} />
      {differs && <button type="button" className="fp-btn is-wide" onClick={applyHeights}><span>{tr("Apply these heights to every floor")}</span></button>}
      <h3>{tr("Sizes for new walls")}</h3>
      <LengthField label={tr("Exterior thickness")} value={defaults.exteriorThickness} min={20} max={2000} onCommit={size("exteriorThickness")} />
      <LengthField label={tr("Interior thickness")} value={defaults.interiorThickness} min={20} max={2000} onCommit={size("interiorThickness")} />
      <h3>{tr("Sizes for new doors and windows")}</h3>
      <LengthField label={tr("Door width")} value={defaults.doorWidth} min={300} max={5000} step={50} onCommit={size("doorWidth")} />
      <LengthField label={tr("Door height")} value={defaults.doorHeight} min={500} max={6000} step={50} onCommit={size("doorHeight")} />
      <LengthField label={tr("Window width")} value={defaults.windowWidth} min={200} max={10000} step={50} onCommit={size("windowWidth")} />
      <LengthField label={tr("Window height")} value={defaults.windowHeight} min={200} max={6000} step={50} onCommit={size("windowHeight")} />
      <LengthField label={tr("Sill height")} value={defaults.windowSill} max={5000} step={50} onCommit={size("windowSill")} />
      <h3>{tr("Title block")}</h3>
      <InfoFields />
    </>
  );
}

export function InfoFields() {
  const tr = useTr();
  const info = useStudio((s) => s.project.info);
  const put = (key: keyof Project["info"]) => (v: string) => useStudio.getState().commit((p) => ({ ...p, info: { ...p.info, [key]: v } }));
  return (
    <>
      <TextField label={tr("Client")} value={info.client} onCommit={put("client")} />
      <TextField label={tr("Address")} value={info.address} onCommit={put("address")} />
      <TextField label={tr("Drawn by")} value={info.author} onCommit={put("author")} />
      <TextField label={tr("Sheet")} value={info.sheet} onCommit={put("sheet")} />
      <TextField label={tr("Revision")} value={info.revision} onCommit={put("revision")} />
    </>
  );
}

function Canvas() {
  const tr = useTr();
  const { canvas, gridSize, snap } = useStudio((s) => s.project.settings);
  const setView = useStudio((s) => s.setView);
  const theme = useUi((s) => s.theme);
  const put = (p: Partial<Settings["canvas"]>) => setView((s) => ({ ...s, canvas: { ...s.canvas, ...p } }));
  const toggles: [keyof Settings["canvas"], string][] = [
    ["grid", "Grid"], ["rulers", "Rulers"], ["guides", "Guides"], ["dimensions", "Dimensions"], ["roomLabels", "Room names and areas"], ["objectLabels", "Object names"], ["wallLabels", "Wall lengths"],
  ];
  return (
    <>
      <Segmented label={tr("Theme")} value={theme} onChange={setTheme} options={[["light", tr("Light theme")], ["dark", tr("Dark theme")]]} />
      <ColorField label={tr("Background")} value={canvas.background} fallback={theme === "dark" ? "#18211e" : "#fbfcfb"} resetLabel={tr("Follow the theme")} onLive={(background) => put({ background })} onDone={() => undefined} onReset={() => put({ background: null })} />
      <LengthField label={tr("Grid spacing")} value={gridSize} min={10} max={10000} onCommit={(v) => setView((s) => ({ ...s, gridSize: v }))} />
      <Toggle label={tr("Snapping")} value={snap.enabled} onChange={(enabled) => setView((s) => ({ ...s, snap: { ...s.snap, enabled } }))} />
      <h3>{tr("Show on the plan")}</h3>
      <Toggle label={tr("Layout mode")} value={canvas.layout} onChange={(layout) => put({ layout })} />
      {toggles.map(([key, name]) => <Toggle key={key} label={tr(name)} value={Boolean(canvas[key])} onChange={(v) => put({ [key]: v })} />)}
      <p className="fp-help">{tr("Drag from a ruler to add a guide. Drag it back to remove it.")}</p>
      <h3>{tr("Compass")}</h3>
      <CompassFields />
    </>
  );
}

function Display() {
  const tr = useTr();
  const { display } = useStudio((s) => s.project.settings);
  const setView = useStudio((s) => s.setView);
  const put = (p: Partial<Settings["display"]>) => setView((s) => ({ ...s, display: { ...s.display, ...p } }));
  return (
    <>
      <SelectField label={tr("2D quality")} value={display.quality2d} onChange={(v) => put({ quality2d: v as typeof display.quality2d })} options={[["draft", tr("Draft, no floor patterns")], ["standard", tr("Standard")], ["high", tr("High")]]} />
      <SelectField label={tr("3D quality")} value={display.quality3d} onChange={(v) => put({ quality3d: v as typeof display.quality3d })} options={[["low", tr("Low")], ["medium", tr("Medium")], ["high", tr("High")]]} />
      <SelectField label={tr("Texture quality")} value={display.textures} onChange={(v) => put({ textures: v as typeof display.textures })} options={[["off", tr("Off, colors only")], ["low", tr("Standard")], ["high", tr("High")]]} />
      <Toggle label={tr("Shadows")} value={display.shadows} onChange={(shadows) => put({ shadows })} />
      <Toggle label={tr("Lamps on")} value={display.lights} onChange={(lights) => put({ lights })} />
      <SliderField label={tr("Sun strength")} value={display.sunPower} min={0} max={2} step={0.1} show={(v) => `${Math.round(v * 100)}%`} onLive={(sunPower) => put({ sunPower })} />
      <h3>{tr("Visibility")}</h3>
      <Toggle label={tr("Furniture")} value={display.furniture} onChange={(furniture) => put({ furniture })} />
      <Toggle label={tr("Notes and dimensions")} value={display.annotations} onChange={(annotations) => put({ annotations })} />
      <Toggle label={tr("Roof slab")} value={display.ceilings} onChange={(ceilings) => put({ ceilings })} />
    </>
  );
}
