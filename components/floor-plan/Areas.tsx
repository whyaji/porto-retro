"use client";

import { useState } from "react";
import { TbAlertTriangle, TbCircleCheck, TbMapPlus, TbPencil } from "react-icons/tb";
import { roomCategory } from "@/lib/floor-plan/catalog/materials";
import { blockColor, roomTitle, zoneColor, zoneTitle } from "@/lib/floor-plan/drawing/plan";
import { labelPoint } from "@/lib/floor-plan/geometry/vec";
import { floorStats, itemsOf, landOn, openingsOf, roomFaces, shownFloor, siteStats, type SiteStats } from "@/lib/floor-plan/model/derive";
import type { Project } from "@/lib/floor-plan/model/schema";
import { formatArea, formatLength } from "@/lib/floor-plan/model/units";
import { useShownFloor, useStudio } from "@/lib/floor-plan/store";
import { toggleLayout } from "./editing";
import { useTr } from "./i18n";
import { lookAt } from "./runtime";
import { openLibrary } from "./session";
import { Stat, Toggle } from "./ui";

export const percent = (v: number) => `${v.toFixed(1)}%`;

interface Share {
  id: string;
  name: string;
  /** Null leaves the segment empty, for what is not assigned. */
  color: string | null;
  area: number;
  detail?: string;
  on?: boolean;
  open?(): void;
}

/** One bar split by area, with a table that names every part. */
function Shares({ parts, units, first }: { parts: Share[]; units: Project["settings"]["units"]; first: string }) {
  const tr = useTr();
  const [over, setOver] = useState<string | null>(null);
  const total = parts.reduce((s, p) => s + p.area, 0);
  if (total <= 0) return null;
  const part = (p: Share) => (p.area / total) * 100;
  return (
    <>
      <div className="fp-bar" aria-hidden>
        {parts.filter((p) => part(p) > 0.05).map((p) => (
          <i
            key={p.id} className={p.color ? undefined : "is-free"} style={{ flexGrow: part(p), background: p.color ?? undefined }}
            data-tip={`${p.name}: ${formatArea(p.area, units)}, ${percent(part(p))}`} data-over={over === p.id || undefined}
            onPointerEnter={() => setOver(p.id)} onPointerLeave={() => setOver(null)} onClick={p.open}
          />
        ))}
      </div>
      <table className="fp-table is-shares">
        <thead><tr><th scope="col">{first}</th><th scope="col">{tr("Area")}</th><th scope="col">{tr("Share")}</th></tr></thead>
        <tbody>
          {parts.map((p) => (
            <tr key={p.id} className={`${p.on ? "is-on" : ""}${over === p.id ? " is-over" : ""}`} onPointerEnter={() => setOver(p.id)} onPointerLeave={() => setOver(null)}>
              <td>
                <span className="fp-swatch">
                  <i className={p.color ? undefined : "is-free"} style={{ background: p.color ?? undefined }} aria-hidden />
                  <span>{p.open ? <button type="button" onClick={p.open}>{p.name}</button> : p.name}{p.detail && <small>{p.detail}</small>}</span>
                </span>
              </td>
              <td>{formatArea(p.area, units)}</td>
              <td>{percent(part(p))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

const WALLS = "#7d8884";
const BUILDING = "#5f7480";

export function Areas() {
  const tr = useTr();
  const project = useStudio((s) => s.project);
  const { units, canvas } = project.settings;
  const roomId = useStudio((s) => s.roomId);
  const floor = useShownFloor();
  const shown = project.floors.map((f) => shownFloor(project, f));
  const stats = floorStats(floor);
  const all = shown.map((f) => floorStats(f));
  const openings = openingsOf(floor);
  const rooms = roomFaces(floor);
  const sum = (key: "gross" | "net") => all.reduce((s, x) => s + x[key], 0);

  const walls = stats.gross - stats.net;
  const parts: Share[] = rooms.map((r) => ({
    id: r.room.id, name: roomTitle(r, tr), color: blockColor(r.room), area: r.face.area, on: r.room.id === roomId,
    detail: `${formatLength(r.face.width, units, false)} × ${formatLength(r.face.length, units, false)}`,
    open: () => { useStudio.getState().select([], r.room.id); lookAt(r.face.label); },
  }));
  if (!canvas.layout && walls > 10_000) parts.push({ id: "walls", name: tr("Walls"), color: WALLS, area: walls });

  const groups = new Map<string, Share>();
  for (const r of shown.flatMap(roomFaces)) {
    const id = r.room.category;
    const { name, block } = roomCategory(id);
    const old = groups.get(id) ?? { id, name: tr(name), color: block, area: 0 };
    groups.set(id, { ...old, area: old.area + r.face.area });
  }
  const types = [...groups.values()].sort((a, b) => b.area - a.area);

  return (
    <>
      <section className="fp-block">
        <Toggle label={tr("Layout mode")} value={canvas.layout} onChange={toggleLayout} />
        <p className="fp-note">{canvas.layout ? tr("Walls are lines, and areas are measured to those lines.") : tr("Rooms are measured between the wall faces.")}</p>
      </section>
      <LandBlock project={project} />
      <section className="fp-block">
        <h3>{floor.name}</h3>
        {rooms.length ? <Shares parts={parts} units={units} first={tr("Room")} /> : <p className="fp-note">{tr("Close a loop of walls and the room appears here.")}</p>}
        <dl>
          <Stat strong label={tr("Gross floor area")} value={formatArea(stats.gross, units)} />
          <Stat label={tr("Net floor area")} value={formatArea(stats.net, units)} />
          <Stat label={tr("Outer perimeter")} value={formatLength(stats.perimeter, units)} />
          <Stat label={tr("Overall width")} value={formatLength(stats.width, units)} />
          <Stat label={tr("Overall depth")} value={formatLength(stats.depth, units)} />
          <Stat label={tr("Doors")} value={String(openings.filter((o) => o.kind === "door").length)} />
          <Stat label={tr("Windows")} value={String(openings.filter((o) => o.kind === "window").length)} />
          <Stat label={tr("Objects")} value={String(itemsOf(floor).length)} />
        </dl>
      </section>
      {(project.floors.length > 1 || types.length > 1) && (
        <section className="fp-block">
          <h3>{tr("Whole building")}</h3>
          {types.length > 1 && <Shares parts={types} units={units} first={tr("Room type")} />}
          <dl>
            <Stat strong label={tr("Gross floor area")} value={formatArea(sum("gross"), units)} />
            <Stat label={tr("Net floor area")} value={formatArea(sum("net"), units)} />
            {project.floors.length > 1 && project.floors.map((f, i) => <Stat key={f.id} label={f.name} value={formatArea(all[i].gross, units)} />)}
          </dl>
        </section>
      )}
    </>
  );
}

function LandBlock({ project }: { project: Project }) {
  const tr = useTr();
  const selection = useStudio((s) => s.selection);
  const { units } = project.settings;
  const site = siteStats(project);
  if (!site) {
    return (
      <section className="fp-block">
        <h3>{tr("Land")}</h3>
        <p className="fp-note">{tr("Add your land to see how the building, garden, and open space share it.")}</p>
        <button type="button" className="fp-btn is-wide" onClick={() => openLibrary("land")}><TbMapPlus aria-hidden /><span>{tr("Add your land")}</span></button>
      </section>
    );
  }
  const home = project.floors.find((f) => landOn(f))!;
  const go = (id: string, at?: { x: number; y: number }) => () => {
    const s = useStudio.getState();
    if (s.floorId !== home.id) s.openFloor(home.id);
    s.select([id]);
    if (at) lookAt(at);
  };
  const parts: Share[] = site.shares.map((s) => s.zone
    ? { id: s.zone.id, name: zoneTitle(s.zone, tr), color: zoneColor(s.zone), area: s.area, on: selection.includes(s.zone.id), detail: s.zone.roofed ? tr("Roofed") : undefined, open: go(s.zone.id, labelPoint(s.zone.pts)) }
    : s.kind === "building" ? { id: "building", name: tr("Building"), color: BUILDING, area: s.area }
    : { id: "free", name: tr("Not assigned"), color: null, area: s.area });
  return (
    <section className="fp-block">
      <h3 className="fp-title-row">
        {tr("Land")}
        <button type="button" className="fp-btn is-small" onClick={go(site.land.id)} aria-label={tr("Edit the land")} data-tip={tr("Edit the land")}><TbPencil aria-hidden /></button>
      </h3>
      <Shares parts={parts} units={units} first={tr("Use")} />
      <dl>
        <Stat strong label={tr("Land area")} value={formatArea(site.area, units)} />
        <Stat label={tr("Built area")} value={formatArea(site.built, units)} />
        <Stat label={tr("Open space")} value={formatArea(site.open, units)} />
        {site.buildable < site.area - 1 && <Stat label={tr("Inside the setbacks")} value={formatArea(site.buildable, units)} />}
      </dl>
      <Rules site={site} />
    </section>
  );
}

/** Measured values next to the limits that were entered for the land. */
function Rules({ site }: { site: SiteStats }) {
  const tr = useTr();
  const { limits } = site.land;
  const rows = [
    { name: tr("Building coverage"), value: percent(site.coverage), limit: limits.coverage === null ? null : tr("at most {n}", { n: `${limits.coverage}%` }), ok: site.coverage <= (limits.coverage ?? 100) + 0.05 },
    { name: tr("Floor area ratio"), value: site.ratio.toFixed(2), limit: limits.ratio === null ? null : tr("at most {n}", { n: limits.ratio }), ok: site.ratio <= (limits.ratio ?? Infinity) + 0.005 },
    { name: tr("Green area"), value: percent(site.greenShare), limit: limits.green === null ? null : tr("at least {n}", { n: `${limits.green}%` }), ok: site.greenShare >= (limits.green ?? 0) - 0.05 },
  ];
  return (
    <ul className="fp-rules">
      {rows.map((r) => (
        <li key={r.name} className={r.limit && !r.ok ? "is-bad" : r.limit ? "is-good" : ""}>
          <span>{r.name}{r.limit && <small>{r.limit}</small>}</span>
          <b>{r.value}</b>
          {r.limit && (r.ok ? <TbCircleCheck role="img" aria-label={tr("Within the limit")} /> : <TbAlertTriangle role="img" aria-label={tr("Outside the limit")} />)}
        </li>
      ))}
    </ul>
  );
}
