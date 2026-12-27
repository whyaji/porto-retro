"use client";

import { useMemo } from "react";
import { TbBookmarkPlus, TbLock, TbLockOpen, TbPointer } from "react-icons/tb";
import { CATALOG, catalogItem, STYLES, styledLook, type CatalogItem } from "@/lib/floor-plan/catalog/furniture";
import { CONSTRUCTIONS, finish, MATERIALS, ROOM_CATEGORIES, roomCategory, WALL_PRESETS } from "@/lib/floor-plan/catalog/materials";
import { GLASS_TYPES, OPENING_TYPES, openingFields, openingType } from "@/lib/floor-plan/catalog/openings";
import { defaultParams, shapeOf } from "@/lib/floor-plan/catalog/shapes";
import { zoneType } from "@/lib/floor-plan/catalog/zones";
import { roomTitle } from "@/lib/floor-plan/drawing/plan";
import { axisOf } from "@/lib/floor-plan/geometry/walls";
import { dist } from "@/lib/floor-plan/geometry/vec";
import { writeCustomItems } from "@/lib/floor-plan/io/storage";
import { dimGeometry, floorStats, itemSize, selectionBox } from "@/lib/floor-plan/model/derive";
import { makeOpening, uid } from "@/lib/floor-plan/model/factory";
import { editableIds, moveWallEnd, setWallLength } from "@/lib/floor-plan/model/ops";
import type { Dim, El, Finish, Floor, Item, Land, Line, Note, Opening, Room, Wall, Zone } from "@/lib/floor-plan/model/schema";
import { formatArea, formatLength } from "@/lib/floor-plan/model/units";
import { selectedRoom, useFloor, useShownFloor, useStudio } from "@/lib/floor-plan/store";
import { toggleLock } from "./commands";
import { common, done, editor, live, store } from "./editing";
import { FinishFields } from "./FinishFields";
import { percent } from "./Areas";
import { useTr, type Tr } from "./i18n";
import { gapBetween } from "./runtime";
import { LandFields, ZoneFields } from "./SiteFields";
import { ColorField, LengthField, NumberField, Section, SelectField, SliderField, Stat, TextField, Toggle } from "./ui";

const joinery = MATERIALS.filter((m) => m.use.includes("joinery"));

const KIND: Record<El["type"], string> = { wall: "Wall", opening: "Opening", item: "Object", dim: "Dimension", note: "Text", line: "Line", zone: "Outdoor area", land: "Land" };

export function Inspector() {
  const tr = useTr();
  const project = useStudio((s) => s.project);
  const selection = useStudio((s) => s.selection);
  const roomId = useStudio((s) => s.roomId);
  const floor = useFloor();
  const measured = useShownFloor();
  const els = useMemo(() => {
    const chosen = new Set(selection);
    return floor.elements.filter((e) => chosen.has(e.id));
  }, [floor, selection]);

  if (!els.length) {
    const room = selectedRoom(measured, roomId);
    return room ? <RoomFields key={room.room.id} data={room} floor={measured} /> : <FloorFields floor={floor} />;
  }

  const type = common(els, (e) => e.type);
  const editable = editableIds(project, floor, selection).length;
  const locked = els.every((e) => e.locked);
  const key = els.map((e) => e.id).join();
  return (
    <div key={key}>
      <header className="fp-head">
        <div>
          <h2>{els.length > 1 ? tr("{n} selected", { n: els.length }) : titleOf(els[0], tr)}</h2>
          <p>{els.length > 1 ? summary(els, tr) : tr(els[0].type === "opening" ? (els[0].kind === "door" ? "Door" : "Window") : KIND[els[0].type])}</p>
        </div>
        <button type="button" className={`fp-btn${locked ? " is-on" : ""}`} onClick={toggleLock} aria-pressed={locked} aria-label={locked ? tr("Unlock") : tr("Lock")} data-tip={locked ? tr("Unlock") : tr("Lock")}>
          {locked ? <TbLock aria-hidden /> : <TbLockOpen aria-hidden />}
        </button>
      </header>
      {!editable && <p className="fp-help">{locked ? tr("Locked. Unlock it to make changes.") : tr("Its layer is locked. Unlock the layer to make changes.")}</p>}
      <fieldset disabled={!editable} className="fp-fieldset">
        {type === "wall" && <WallFields els={els as Wall[]} floor={floor} />}
        {type === "opening" && <OpeningFields els={els as Opening[]} floor={floor} />}
        {type === "item" && <ItemFields els={els as Item[]} />}
        {type === "dim" && <DimFields els={els as Dim[]} />}
        {type === "note" && <NoteFields els={els as Note[]} />}
        {type === "line" && <LineFields els={els as Line[]} />}
        {type === "zone" && <ZoneFields els={els as Zone[]} />}
        {type === "land" && <LandFields el={els[0] as Land} />}
        <CommonFields els={els} floor={floor} />
      </fieldset>
    </div>
  );
}

function titleOf(e: El, tr: Tr): string {
  if (e.name) return e.name;
  if (e.type === "item") return tr(catalogItem(e.catalogId)?.name ?? "Custom object");
  if (e.type === "opening") return tr(openingType(e.style).name);
  if (e.type === "wall") return tr(e.kind === "exterior" ? "Exterior wall" : "Interior wall");
  if (e.type === "zone") return tr(zoneType(e.category).name);
  return tr(KIND[e.type]);
}

function summary(els: El[], tr: Tr) {
  const count = new Map<string, number>();
  for (const e of els) count.set(KIND[e.type], (count.get(KIND[e.type]) ?? 0) + 1);
  return [...count].map(([k, n]) => `${tr(k)}: ${n}`).join(", ");
}

function CommonFields({ els, floor }: { els: El[]; floor: Floor }) {
  const tr = useTr();
  const layers = useStudio((s) => s.project.layers);
  const units = useStudio((s) => s.project.settings.units);
  const edit = editor(els);
  const box = selectionBox(floor, els.map((e) => e.id));
  const gap = els.length === 2 && els[0].type === "item" && els[1].type === "item" ? gapBetween(els[0], els[1]) : null;
  return (
    <Section title={els.length > 1 ? tr("Selection") : tr("Name and layer")}>
      {els.length === 1 && <TextField label={tr("Name")} value={els[0].name} placeholder={titleOf({ ...els[0], name: "" }, tr)} onCommit={(name) => edit.set({ name: name.trim() })} />}
      <SelectField label={tr("Layer")} value={common(els, (e) => e.layerId)} onChange={(layerId) => edit.set({ layerId })} options={layers.map((l) => [l.id, l.custom ? l.name : tr(l.name)])} />
      {els.length > 1 && (
        <dl>
          <Stat label={tr("Overall size")} value={`${formatLength(box.x1 - box.x0, units, false)} × ${formatLength(box.y1 - box.y0, units)}`} />
          {gap && <Stat label={tr("Gap across")} value={formatLength(gap.x, units)} />}
          {gap && <Stat label={tr("Gap down")} value={formatLength(gap.y, units)} />}
        </dl>
      )}
    </Section>
  );
}

/* ---------- Walls ---------- */

function WallFields({ els, floor }: { els: Wall[]; floor: Floor }) {
  const tr = useTr();
  const units = useStudio((s) => s.project.settings.units);
  const edit = editor(els);
  const wall = els.length === 1 ? els[0] : null;
  const length = els.reduce((s, w) => s + axisOf(w).length, 0);
  const preset = common(els, (w) => WALL_PRESETS.find((p) => p.thickness === w.thickness && p.construction === w.construction && p.material === w.finish.material && p.kind === w.kind)?.id ?? "custom");
  const end = (which: "a" | "b", axis: "x" | "y") => (v: number) =>
    wall && store().edit((f) => moveWallEnd(f, wall.id, which, { ...wall[which], [axis]: v }));
  return (
    <>
      <Section title={tr("Wall")}>
        <SelectField
          label={tr("Preset")} value={preset}
          options={[...WALL_PRESETS.map((p): [string, string] => [p.id, `${tr(p.name)}, ${formatLength(p.thickness, units)}`]), ["custom", tr("Custom")]]}
          onChange={(id) => {
            const p = WALL_PRESETS.find((x) => x.id === id);
            if (p) edit.set({ thickness: p.thickness, kind: p.kind, construction: p.construction, finish: finish(p.material), layerId: `${p.kind}-walls` });
          }}
        />
        {wall
          ? <LengthField label={tr("Length")} value={axisOf(wall).length} min={10} onCommit={(mm) => store().edit((f) => setWallLength(f, wall, mm))} />
          : <Stat label={tr("Total length")} value={formatLength(length, units)} />}
        <LengthField label={tr("Thickness")} value={common(els, (w) => w.thickness)} min={10} max={3000} onCommit={(thickness) => edit.set({ thickness })} />
        <LengthField label={tr("Height")} value={common(els, (w) => w.height)} min={50} max={30000} step={50} onCommit={(height) => edit.set({ height })} />
        <LengthField label={tr("Raised by")} value={common(els, (w) => w.base)} max={20000} step={50} onCommit={(base) => edit.set({ base })} />
        <SelectField
          label={tr("Class")} value={common(els, (w) => w.kind)} options={[["exterior", tr("Exterior")], ["interior", tr("Interior")]]}
          onChange={(v) => edit.each((w) => ({ kind: v as Wall["kind"], layerId: w.layerId.endsWith("-walls") ? `${v}-walls` : w.layerId }))}
        />
        <SelectField label={tr("Construction")} value={common(els, (w) => w.construction)} onChange={(construction) => edit.set({ construction })} options={CONSTRUCTIONS.map(([id, name]) => [id, tr(name)])} />
        <SelectField
          label={tr("Drawn along")} value={common(els, (w) => w.align)} onChange={(align) => edit.set({ align: align as Wall["align"] })}
          options={[["center", tr("Centre line")], ["left", tr("Left face")], ["right", tr("Right face")]]}
        />
      </Section>
      {wall && (
        <Section title={tr("Position")}>
          <Pair label={tr("Start")} x={wall.a.x} y={wall.a.y} onX={end("a", "x")} onY={end("a", "y")} />
          <Pair label={tr("End")} x={wall.b.x} y={wall.b.y} onX={end("b", "x")} onY={end("b", "y")} />
          <LengthField label={tr("Curve depth")} value={wall.bulge} min={-dist(wall.a, wall.b) / 2} max={dist(wall.a, wall.b) / 2} step={50} onCommit={(bulge) => edit.set({ bulge: Math.abs(bulge) < 1 ? 0 : bulge })} />
          <p className="fp-help">{floor.elements.some((e) => e.type === "opening" && e.wallId === wall.id) ? tr("Doors and windows move with the wall.") : tr("Connected walls follow when you move an end.")}</p>
        </Section>
      )}
      <Section title={tr("Finish")}>
        <FinishFields value={els[0].finish} use="wall" onLive={(f) => edit.live({ finish: f })} onDone={done} />
      </Section>
    </>
  );
}

function Pair({ label, x, y, onX, onY }: { label: string; x: number | null; y: number | null; onX(v: number): void; onY(v: number): void }) {
  return (
    <div className="fp-row">
      <span className="fp-label">{label}</span>
      <div className="fp-control is-pair">
        <span data-axis="X"><LengthField bare label={`${label} X`} value={x} min={-1e6} onCommit={onX} /></span>
        <span data-axis="Y"><LengthField bare label={`${label} Y`} value={y} min={-1e6} onCommit={onY} /></span>
      </div>
    </div>
  );
}

/* ---------- Doors and windows ---------- */

function OpeningFields({ els, floor }: { els: Opening[]; floor: Floor }) {
  const tr = useTr();
  const settings = useStudio((s) => s.project.settings);
  const edit = editor(els);
  const o = els[0];
  const one = els.length === 1 ? o : null;
  const wall = floor.elements.find((e): e is Wall => e.id === o.wallId && e.type === "wall");
  const length = wall ? axisOf(wall).length : 0;
  const sets = els.map((e) => openingFields(e.style));
  const has = (f: Parameters<(typeof sets)[number]["has"]>[0]) => sets.every((s) => s.has(f));
  const doors = els.every((e) => e.kind === "door");
  const names = (kind: "door" | "window") => OPENING_TYPES.filter((t) => t.kind === kind).map((t): [string, string] => [t.id, tr(t.name)]);

  /** A new type brings its own size and parts but stays in place. */
  const retype = (style: string) => edit.each((e) => {
    const next = makeOpening(style, e.wallId, e.t, settings, { side: e.side, hinge: e.hinge });
    return { ...next, id: e.id, name: e.name, groupId: e.groupId, locked: e.locked, hidden: e.hidden };
  });

  return (
    <>
      <Section title={doors ? tr("Door") : tr("Opening")}>
        <SelectField label={tr("Type")} value={common(els, (e) => e.style)} onChange={retype} options={[{ group: tr("Doors"), options: names("door") }, { group: tr("Windows"), options: names("window") }]} />
        <LengthField label={tr("Width")} value={common(els, (e) => e.width)} min={200} max={20000} step={50} onCommit={(width) => edit.set({ width })} />
        <LengthField label={tr("Height")} value={common(els, (e) => e.height)} min={200} max={12000} step={50} onCommit={(height) => edit.set({ height })} />
        <LengthField label={doors ? tr("Raised by") : tr("Sill height")} value={common(els, (e) => e.sill)} max={10000} step={50} onCommit={(sill) => edit.set({ sill })} />
        {one && wall && (
          <>
            <LengthField label={tr("From wall start")} value={one.t - one.width / 2} max={length} step={50} onCommit={(v) => edit.set({ t: v + one.width / 2 })} />
            <LengthField label={tr("From wall end")} value={length - one.t - one.width / 2} max={length} step={50} onCommit={(v) => edit.set({ t: length - v - one.width / 2 })} />
          </>
        )}
      </Section>
      {(has("hinge") || has("side") || has("open") || has("operable")) && (
        <Section title={tr("Opening")}>
          {has("hinge") && <SelectField label={o.style === "sliding" || o.style === "pocket" ? tr("Slides from") : tr("Hinge side")} value={common(els, (e) => e.hinge)} onChange={(v) => edit.set({ hinge: v as Opening["hinge"] })} options={[["left", tr("Left")], ["right", tr("Right")]]} />}
          {has("side") && <SelectField label={o.style === "bay" ? tr("Projects towards") : tr("Opens towards")} value={String(common(els, (e) => e.side) ?? "") || null} onChange={(v) => edit.set({ side: v === "1" ? 1 : -1 })} options={[["1", tr("Side A")], ["-1", tr("Side B")]]} />}
          {has("swing") && <NumberField label={tr("Swing angle")} value={common(els, (e) => e.swing)} min={0} max={180} step={5} digits={0} suffix="°" onCommit={(swing) => edit.set({ swing })} />}
          {has("operable") && (
            <SelectField
              label={tr("Panels that open")} value={common(els, (e) => e.operable)} onChange={(v) => edit.set({ operable: v as Opening["operable"] })}
              options={[["all", tr("All")], ["alternate", tr("Every other")], ["left", tr("Left only")], ["right", tr("Right only")], ["none", tr("None")]]}
            />
          )}
          {has("open") && <SliderField label={tr("Open in 3D")} value={o.open} min={0} max={1} step={0.05} show={(v) => `${Math.round(v * 100)}%`} onLive={(open) => edit.live({ open })} onDone={done} />}
        </Section>
      )}
      <Section title={tr("Frame and panels")}>
        {has("panels") && <NumberField label={tr("Panels")} value={common(els, (e) => e.panels)} min={1} max={24} digits={0} onCommit={(panels) => edit.set({ panels })} />}
        {has("depth") && <LengthField label={tr("Projection")} value={common(els, (e) => e.depth)} min={150} max={3000} step={50} onCommit={(depth) => edit.set({ depth })} />}
        {has("leaf") && <LengthField label={tr("Leaf thickness")} value={common(els, (e) => e.leaf)} min={4} max={200} step={5} onCommit={(leaf) => edit.set({ leaf })} />}
        <LengthField label={tr("Frame width")} value={common(els, (e) => e.frame)} max={400} step={5} onCommit={(frame) => edit.set({ frame })} />
        {has("frameDepth") && <LengthField label={tr("Frame depth")} value={common(els, (e) => e.frameDepth || (wall?.thickness ?? 0))} max={1000} onCommit={(frameDepth) => edit.set({ frameDepth })} />}
        <SelectField label={tr("Frame material")} value={common(els, (e) => e.frameMaterial)} onChange={(id) => edit.set({ frameMaterial: id, frameColor: MATERIALS.find((m) => m.id === id)!.color })} options={joinery.map((m) => [m.id, tr(m.name)])} />
        <ColorField label={tr("Frame color")} value={o.frameColor} fallback={o.frameColor} onLive={(frameColor) => edit.live({ frameColor })} onDone={done} />
      </Section>
      {has("glass") && (
        <Section title={tr("Glass")}>
          <SelectField label={tr("Glass type")} value={common(els, (e) => e.glass)} onChange={(v) => edit.set({ glass: v as Opening["glass"] })} options={GLASS_TYPES.map(([id, name]) => [id, tr(name)])} />
          <SliderField label={tr("Transparency")} value={1 - o.glassOpacity} min={0} max={0.95} step={0.05} show={(v) => `${Math.round(v * 100)}%`} onLive={(v) => edit.live({ glassOpacity: 1 - v })} onDone={done} />
        </Section>
      )}
      {has("hardware") && (
        <Section title={tr("Handle")}>
          <SelectField label={tr("Handle type")} value={common(els, (e) => e.hardware)} onChange={(v) => edit.set({ hardware: v as Opening["hardware"] })} options={[["lever", tr("Lever")], ["knob", tr("Knob")], ["bar", tr("Long bar")], ["pull", tr("Recessed pull")], ["none", tr("None")]]} />
          <ColorField label={tr("Handle color")} value={o.hardwareColor} fallback={o.hardwareColor} onLive={(hardwareColor) => edit.live({ hardwareColor })} onDone={done} />
        </Section>
      )}
      {has("finish") && (
        <Section title={tr("Leaf finish")}>
          <FinishFields value={o.finish} use="joinery" opacity={false} onLive={(f) => edit.live({ finish: f })} onDone={done} />
        </Section>
      )}
    </>
  );
}

/* ---------- Objects ---------- */

function ItemFields({ els }: { els: Item[] }) {
  const tr = useTr();
  const edit = editor(els);
  const floorHeight = useFloor().height;
  const item = els[0];
  const one = els.length === 1 ? item : null;
  const size = itemSize(item);
  const shape = common(els, (e) => e.shape);
  const defs = shape ? shapeOf(shape).params ?? [] : [];
  const defaults = useMemo(() => defaultParams(item.shape, item.w, item.d, item.h, item.style), [item.shape, item.w, item.d, item.h, item.style]);
  const source = catalogItem(item.catalogId);
  const resize = (key: "w" | "d" | "h") => (v: number) => edit.each((e) => ({ [key]: Math.max(1, v / e.scale) }));
  const read = (e: Item, key: string) => e.params[key] ?? defaults[key];

  const restyle = (style: string) => edit.each((e) => {
    const base = catalogItem(e.catalogId);
    return base?.styled ? { style, ...styledLook(base, style) } : { style };
  });
  const save = () => {
    if (!one) return;
    const s = store();
    const own: CatalogItem = {
      id: `my-${uid()}`, name: one.name || tr(source?.name ?? "Custom object"), category: source?.category ?? "living", shape: one.shape,
      w: one.w, d: one.d, h: one.h, z: source?.z === "ceiling" ? "ceiling" : one.z, wall: source?.wall, accent: one.accent, params: one.params,
      saved: { style: one.style, finish: one.finish, scale: one.scale },
    };
    const list = [own, ...s.customItems];
    s.set({ customItems: list });
    writeCustomItems(list);
    s.toast("Saved to My objects", "success");
  };

  return (
    <>
      <Section title={tr("Size")}>
        <LengthField label={tr("Width")} value={common(els, (e) => itemSize(e).w)} min={5} max={50000} step={50} onCommit={resize("w")} />
        <LengthField label={tr("Depth")} value={common(els, (e) => itemSize(e).d)} min={5} max={50000} step={50} onCommit={resize("d")} />
        <LengthField label={tr("Height")} value={common(els, (e) => itemSize(e).h)} min={1} max={30000} step={50} onCommit={resize("h")} />
        <NumberField label={tr("Scale")} value={(common(els, (e) => e.scale) ?? NaN) * 100 || null} min={5} max={2000} step={5} digits={0} suffix="%" onCommit={(v) => edit.set({ scale: v / 100 })} />
        <div className="fp-actions">
          {source && (Math.abs(size.w - source.w) > 1 || Math.abs(size.d - source.d) > 1 || Math.abs(size.h - source.h) > 1) && (
            <button type="button" className="fp-btn is-wide" onClick={() => edit.each((e) => {
              const c = CATALOG.find((x) => x.id === e.catalogId);
              return c ? { w: c.w, d: c.d, h: c.h, scale: 1 } : {};
            })}><span>{tr("Standard size")}</span></button>
          )}
          {shape === "stair" && Math.abs(size.h - floorHeight) > 1 && (
            <button type="button" className="fp-btn is-wide" onClick={() => edit.each((e) => ({ h: floorHeight / e.scale }))}><span>{tr("Match the floor height")}</span></button>
          )}
        </div>
      </Section>
      <Section title={tr("Position")}>
        <Pair label={tr("Centre")} x={common(els, (e) => e.x)} y={common(els, (e) => e.y)} onX={(x) => edit.set({ x })} onY={(y) => edit.set({ y })} />
        <LengthField label={tr("Above floor (Z)")} value={common(els, (e) => e.z)} min={-5000} max={30000} step={50} onCommit={(z) => edit.set({ z })} />
        <NumberField label={tr("Rotation")} value={common(els, (e) => Math.round(e.rot * 100) / 100)} step={5} suffix="°" onCommit={(v) => edit.set({ rot: ((v % 360) + 360) % 360 })} />
        <Toggle label={tr("Mirrored")} value={common(els, (e) => e.mirror)} onChange={(mirror) => edit.set({ mirror })} />
      </Section>
      {defs.length > 0 && (
        <Section title={tr("Options")}>
          {defs.map((d) => {
            const put = (v: number | string | boolean) => edit.each((e) => ({ params: { ...e.params, [d.key]: v } }));
            const value = common(els, (e) => read(e, d.key));
            if (d.type === "flag") return <Toggle key={d.key} label={tr(d.label)} value={value as boolean | null} onChange={put} />;
            if (d.type === "select") return <SelectField key={d.key} label={tr(d.label)} value={value as string | null} onChange={put} options={d.options.map(([id, name]) => [id, tr(name)])} />;
            return d.max >= 100
              ? <LengthField key={d.key} label={tr(d.label)} value={value as number | null} min={d.min} max={d.max} step={d.step} onCommit={put} />
              : <NumberField key={d.key} label={tr(d.label)} value={value as number | null} min={d.min} max={d.max} step={d.step ?? 1} digits={0} onCommit={put} />;
          })}
        </Section>
      )}
      <Section title={tr("Look")}>
        <SelectField label={tr("Style")} value={common(els, (e) => e.style)} onChange={restyle} options={STYLES.map(([id, name]) => [id, tr(name)])} />
        <FinishFields value={item.finish} use="object" onLive={(f) => edit.live({ finish: f })} onDone={done} />
        <ColorField label={tr("Second color")} value={item.accent} fallback={item.accent} onLive={(accent) => edit.live({ accent })} onDone={done} />
      </Section>
      {one && (
        <div className="fp-pad-box">
          <button type="button" className="fp-btn is-wide" onClick={save}><TbBookmarkPlus aria-hidden /><span>{tr("Save to My objects")}</span></button>
        </div>
      )}
    </>
  );
}

/* ---------- Annotations ---------- */

function DimFields({ els }: { els: Dim[] }) {
  const tr = useTr();
  const units = useStudio((s) => s.project.settings.units);
  const edit = editor(els);
  const one = els.length === 1 ? els[0] : null;
  const g = one && dimGeometry(one);
  return (
    <Section title={tr("Dimension")}>
      {g && <dl><Stat strong label={tr("Distance")} value={formatLength(g.length, units)} /></dl>}
      <SelectField label={tr("Direction")} value={common(els, (e) => e.mode)} onChange={(v) => edit.set({ mode: v as Dim["mode"] })} options={[["aligned", tr("Along the points")], ["horizontal", tr("Horizontal")], ["vertical", tr("Vertical")]]} />
      <LengthField label={tr("Line offset")} value={common(els, (e) => e.offset)} min={-1e5} step={50} onCommit={(offset) => edit.set({ offset })} />
      {one && <p className="fp-help">{one.a.ref || one.b.ref ? tr("Attached: it updates when the objects move.") : tr("Free: its ends stay where you placed them.")}</p>}
    </Section>
  );
}

function NoteFields({ els }: { els: Note[] }) {
  const tr = useTr();
  const edit = editor(els);
  const one = els.length === 1 ? els[0] : null;
  return (
    <Section title={tr("Text")}>
      {one && <TextField area id="fp-note-text" label={tr("Content")} value={one.text} onCommit={(text) => (text.trim() ? edit.set({ text }) : store().remove())} />}
      <LengthField label={tr("Text height")} value={common(els, (e) => e.size)} min={20} max={5000} onCommit={(size) => edit.set({ size })} />
      <NumberField label={tr("Rotation")} value={common(els, (e) => e.rot)} step={5} suffix="°" onCommit={(rot) => edit.set({ rot })} />
      <ColorField label={tr("Color")} value={els[0].color} fallback="#15211d" resetLabel={tr("Use the drawing's ink")} onLive={(color) => edit.live({ color })} onDone={done} onReset={() => edit.set({ color: null })} />
    </Section>
  );
}

function LineFields({ els }: { els: Line[] }) {
  const tr = useTr();
  const units = useStudio((s) => s.project.settings.units);
  const edit = editor(els);
  const one = els.length === 1 ? els[0] : null;
  const length = one ? one.pts.reduce((s, p, i) => s + (i ? dist(one.pts[i - 1], p) : one.closed ? dist(one.pts[one.pts.length - 1], p) : 0), 0) : 0;
  return (
    <Section title={tr("Line")}>
      {one && <dl><Stat strong label={tr("Length")} value={formatLength(length, units)} /></dl>}
      <Toggle label={tr("Closed shape")} value={common(els, (e) => e.closed)} onChange={(closed) => edit.set({ closed })} />
      <SelectField label={tr("Pattern")} value={common(els, (e) => e.dash)} onChange={(v) => edit.set({ dash: v as Line["dash"] })} options={[["solid", tr("Solid")], ["dashed", tr("Dashed")], ["dotted", tr("Dotted")], ["centre", tr("Centre line")]]} />
      <NumberField label={tr("Weight")} value={common(els, (e) => e.weight)} min={0.25} max={12} step={0.25} digits={2} onCommit={(weight) => edit.set({ weight })} />
      <ColorField label={tr("Color")} value={els[0].color} fallback="#15211d" resetLabel={tr("Use the drawing's ink")} onLive={(color) => edit.live({ color })} onDone={done} onReset={() => edit.set({ color: null })} />
    </Section>
  );
}

/* ---------- Rooms ---------- */

function RoomFields({ data, floor }: { data: NonNullable<ReturnType<typeof selectedRoom>>; floor: Floor }) {
  const tr = useTr();
  const units = useStudio((s) => s.project.settings.units);
  const { room, face } = data;
  const set = (p: Partial<Room>) => store().editRoom(room.id, (r) => ({ ...r, ...p }));
  const preview = (p: Partial<Room>) => live((f) => ({ ...f, rooms: f.rooms.map((r) => (r.id === room.id ? { ...r, ...p } : r)) }));
  const recategorize = (category: string) => {
    // Keep a floor that was chosen by hand
    const own = room.floor.material !== roomCategory(room.category).floor || room.floor.color !== null;
    set({ category, ...(own ? {} : { floor: finish(roomCategory(category).floor) }) });
  };
  const surface = (key: "floor" | "ceiling" | "wall") => (f: Finish) => preview({ [key]: f });
  return (
    <>
      <header className="fp-head"><div><h2>{roomTitle(data, tr)}</h2><p>{tr("Room")}</p></div></header>
      <Section title={tr("Room")}>
        <TextField label={tr("Name")} value={room.name} placeholder={room.category === "custom" ? tr("Room") : tr(roomCategory(room.category).name)} onCommit={(name) => set({ name: name.trim() })} />
        <SelectField label={tr("Category")} value={room.category} onChange={recategorize} options={ROOM_CATEGORIES.map((c) => [c.id, tr(c.name)])} />
        <LengthField label={tr("Ceiling height")} value={room.ceilingHeight ?? floor.ceilingHeight} min={500} max={30000} step={50} onCommit={(v) => set({ ceilingHeight: Math.abs(v - floor.ceilingHeight) < 1 ? null : v })} />
        <ColorField label={tr("Plan color")} value={room.color} fallback={roomCategory(room.category).color} resetLabel={tr("Use the category's color")} onLive={(color) => preview({ color })} onDone={done} onReset={() => set({ color: null })} />
        <Toggle label={tr("Show the label")} value={room.showLabel} onChange={(showLabel) => set({ showLabel })} />
      </Section>
      <Section title={tr("Measurements")}>
        <dl>
          <Stat strong label={tr("Floor area")} value={formatArea(face.area, units)} />
          <Stat label={tr("Share of the floor")} value={percent((face.area / floorStats(floor).gross) * 100)} />
          <Stat label={tr("Perimeter")} value={formatLength(face.perimeter, units)} />
          <Stat label={tr("Width")} value={formatLength(face.width, units)} />
          <Stat label={tr("Length")} value={formatLength(face.length, units)} />
          <Stat label={tr("Volume")} value={volume(face.area * (room.ceilingHeight ?? floor.ceilingHeight), units)} />
        </dl>
      </Section>
      <Section title={tr("Floor finish")}><FinishFields value={room.floor} use="floor" opacity={false} onLive={surface("floor")} onDone={done} /></Section>
      <Section title={tr("Wall finish")} open={room.wall !== null}>
        <Toggle label={tr("Own finish in this room")} value={room.wall !== null} onChange={(on) => set({ wall: on ? finish("paint") : null })} />
        {room.wall && <FinishFields value={room.wall} use="wall" opacity={false} onLive={surface("wall")} onDone={done} />}
      </Section>
      <Section title={tr("Ceiling finish")} open={false}><FinishFields value={room.ceiling} use="ceiling" opacity={false} onLive={surface("ceiling")} onDone={done} /></Section>
    </>
  );
}

const volume = (mm3: number, unit: string) => (unit === "in" || unit === "ft" ? `${(mm3 / 28316846.6).toFixed(1)} ft³` : `${(mm3 / 1e9).toFixed(2)} m³`);

/* ---------- Nothing selected ---------- */

function FloorFields({ floor }: { floor: Floor }) {
  const tr = useTr();
  const defaults = useStudio((s) => s.project.settings.ceilingHeight);
  const set = (p: Partial<Floor>) => store().commit((x) => ({ ...x, floors: x.floors.map((f) => (f.id === floor.id ? { ...f, ...p } : f)) }));
  /** Walls that reached the old ceiling follow the new one. */
  const setCeiling = (ceilingHeight: number) => store().edit((f) => ({
    ...f, ceilingHeight, height: Math.max(f.height, ceilingHeight + 100),
    elements: f.elements.map((e) => (e.type === "wall" && Math.abs(e.height - f.ceilingHeight) < 1 ? { ...e, height: ceilingHeight } : e)),
  }));
  return (
    <>
      <header className="fp-head"><div><h2>{floor.name}</h2><p>{tr("Floor")}</p></div></header>
      <Section title={tr("Floor")}>
        <TextField label={tr("Name")} value={floor.name} onCommit={(name) => name.trim() && set({ name: name.trim() })} />
        <LengthField label={tr("Floor to floor")} value={floor.height} min={500} max={30000} step={50} onCommit={(height) => set({ height: Math.max(height, floor.ceilingHeight) })} />
        <LengthField label={tr("Ceiling height")} value={floor.ceilingHeight} min={500} max={30000} step={50} onCommit={setCeiling} />
        {Math.abs(defaults - floor.ceilingHeight) > 1 && <button type="button" className="fp-btn is-wide" onClick={() => setCeiling(defaults)}><span>{tr("Use the building's ceiling height")}</span></button>}
      </Section>
      <div className="fp-empty">
        <TbPointer aria-hidden />
        <p>{tr("Select a wall, opening, object, or room to edit its properties.")}</p>
      </div>
    </>
  );
}
