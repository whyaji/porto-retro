"use client";

import { useState } from "react";
import { TbMapPlus, TbPencil, TbPlant2 } from "react-icons/tb";
import { ZONE_TYPES } from "@/lib/floor-plan/catalog/zones";
import { isEmptyBox } from "@/lib/floor-plan/geometry/vec";
import { buildingBox, landOf, landOn, siteStats } from "@/lib/floor-plan/model/derive";
import { makeZone } from "@/lib/floor-plan/model/factory";
import { putLand } from "@/lib/floor-plan/model/ops";
import { formatArea } from "@/lib/floor-plan/model/units";
import { useStudio } from "@/lib/floor-plan/store";
import { toggleLayout } from "./editing";
import { useTr } from "./i18n";
import { fitPlan } from "./runtime";
import { tool } from "./session";
import { LengthField, Segmented, Toggle } from "./ui";

/** Creates the land, draws outdoor areas on it, and switches layout mode. */
export function LandTab({ onPick }: { onPick(): void }) {
  const tr = useTr();
  const project = useStudio((s) => s.project);
  const active = useStudio((s) => (s.tool === "zone" ? s.zoneCategory : null));
  const shape = useStudio((s) => s.areaShape);
  const [size, setSize] = useState({ w: 10_000, d: 15_000 });
  const land = landOf(project);
  const site = siteStats(project);
  const { units, canvas } = project.settings;
  const free = site?.shares.find((s) => s.kind === "free")?.area ?? 0;

  const openHome = () => {
    const s = useStudio.getState();
    const home = s.project.floors.find((f) => landOn(f));
    if (home && home.id !== s.floorId) s.openFloor(home.id);
    return home;
  };
  const place = () => {
    const s = useStudio.getState();
    s.commit((p) => {
      // Around the building when there is one
      const b = buildingBox(p.floors[0]);
      const [cx, cy] = isEmptyBox(b) ? [size.w / 2, size.d / 2] : [Math.round((b.x0 + b.x1) / 2), Math.round((b.y0 + b.y1) / 2)];
      const [x0, y0] = [cx - size.w / 2, cy - size.d / 2];
      return putLand(p, [{ x: x0, y: y0 }, { x: x0 + size.w, y: y0 }, { x: x0 + size.w, y: y0 + size.d }, { x: x0, y: y0 + size.d }]);
    });
    openHome();
    useStudio.getState().setTool("select");
    useStudio.getState().select([landOf(useStudio.getState().project)!.id]);
    requestAnimationFrame(fitPlan);
    onPick();
  };
  const edit = () => {
    openHome();
    useStudio.getState().setTool("select");
    if (land) useStudio.getState().select([land.id]);
    onPick();
  };
  const fill = () => {
    if (!land) return;
    openHome();
    const zone = makeZone(land.pts, "garden");
    // Lies under the other areas, so only the free part shows and counts
    useStudio.getState().edit((f) => ({ ...f, elements: [zone, ...f.elements] }));
  };

  return (
    <>
      <div className="fp-form">
        <h3>{tr("Land")}</h3>
        {land && site ? (
          <>
            <p className="fp-help">{tr("Your land is {area}.", { area: formatArea(site.area, units) })}</p>
            <div className="fp-actions is-pair">
              <button type="button" className="fp-btn is-wide" onClick={edit}><TbPencil aria-hidden /><span>{tr("Edit")}</span></button>
              <button type="button" className="fp-btn is-wide" onClick={() => { tool("land"); onPick(); }}><TbMapPlus aria-hidden /><span>{tr("Redraw")}</span></button>
            </div>
          </>
        ) : (
          <>
            <LengthField label={tr("Width")} value={size.w} min={1000} max={1e6} step={500} onCommit={(w) => setSize({ ...size, w })} />
            <LengthField label={tr("Depth")} value={size.d} min={1000} max={1e6} step={500} onCommit={(d) => setSize({ ...size, d })} />
            <button type="button" className="fp-btn is-primary is-wide" onClick={place}><TbMapPlus aria-hidden /><span>{tr("Place the land")}</span></button>
            <button type="button" className="fp-btn is-wide" onClick={() => { tool("land"); onPick(); }}><TbPencil aria-hidden /><span>{tr("Draw it instead")}</span></button>
          </>
        )}
        <h3>{tr("Outdoor areas")}</h3>
        <Segmented label={tr("Shape")} value={shape} onChange={(areaShape) => useStudio.getState().set({ areaShape })} options={[["rect", tr("Rectangle")], ["free", tr("Free shape")]]} />
      </div>
      <ul className="fp-list is-zones">
        {ZONE_TYPES.map((z) => (
          <li key={z.id}>
            <button type="button" aria-pressed={active === z.id} onClick={() => { useStudio.getState().set({ zoneCategory: z.id }); tool("zone"); onPick(); }}>
              <i style={{ background: z.color }} aria-hidden />
              <span>{tr(z.name)}</span>
              {(z.green || z.roofed) && <small>{z.green ? tr("Green") : tr("Roofed")}</small>}
            </button>
          </li>
        ))}
      </ul>
      {free > 1e6 && (
        <div className="fp-pad-box">
          <button type="button" className="fp-btn is-wide" onClick={fill}><TbPlant2 aria-hidden /><span>{tr("Fill the free {area} with garden", { area: formatArea(free, units) })}</span></button>
        </div>
      )}
      <div className="fp-form">
        <h3>{tr("Layout")}</h3>
        <Toggle label={tr("Layout mode")} value={canvas.layout} onChange={toggleLayout} />
        <p className="fp-help">{tr("Hides wall thickness and shows rooms as color blocks, so you can focus on dividing the space. Your walls keep their real thickness for the detailed plan and 3D.")}</p>
      </div>
    </>
  );
}
