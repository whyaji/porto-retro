"use client";

import { useState } from "react";
import { finish } from "@/lib/floor-plan/catalog/materials";
import { ZONE_TYPES, zoneType } from "@/lib/floor-plan/catalog/zones";
import { areaOf, rectangleOf, resizeRectangle } from "@/lib/floor-plan/geometry/region";
import { dist, perimeterOf, signedArea } from "@/lib/floor-plan/geometry/vec";
import { buildableOf, siteStats, zoneParts } from "@/lib/floor-plan/model/derive";
import type { Land, Zone } from "@/lib/floor-plan/model/schema";
import { formatArea, formatLength } from "@/lib/floor-plan/model/units";
import { useShownFloor, useStudio } from "@/lib/floor-plan/store";
import { common, done, editor } from "./editing";
import { FinishFields } from "./FinishFields";
import { useTr } from "./i18n";
import { percent } from "./Areas";
import { ColorField, LengthField, NumberField, Section, SelectField, Stat, Toggle } from "./ui";

/** Width and depth, for shapes that are still a rectangle. */
function RectangleFields({ el }: { el: Land | Zone }) {
  const tr = useTr();
  const size = rectangleOf(el.pts);
  if (!size) return null;
  const set = (w: number, d: number) => editor([el]).set({ pts: resizeRectangle(el.pts, w, d) });
  return (
    <>
      <LengthField label={tr("Width")} value={size.w} min={100} max={1e6} step={100} onCommit={(w) => set(w, size.d)} />
      <LengthField label={tr("Depth")} value={size.d} min={100} max={1e6} step={100} onCommit={(d) => set(size.w, d)} />
    </>
  );
}

export function ZoneFields({ els }: { els: Zone[] }) {
  const tr = useTr();
  const units = useStudio((s) => s.project.settings.units);
  const floor = useShownFloor();
  const edit = editor(els);
  const one = els.length === 1 ? els[0] : null;
  const total = els.reduce((s, e) => s + Math.abs(signedArea(e.pts)), 0);
  const parts = zoneParts(floor);
  const free = els.reduce((s, e) => s + (parts.get(e.id)?.area ?? 0), 0);
  const recategorize = (category: string) => edit.each((e) => {
    const [was, now] = [zoneType(e.category), zoneType(category)];
    // Keep what was changed by hand
    const own = e.finish.material !== was.floor || e.finish.color !== null;
    return {
      category, ...(own ? {} : { finish: finish(now.floor) }),
      ...(e.roofed === (was.roofed ?? false) ? { roofed: now.roofed ?? false } : {}),
    };
  });
  return (
    <>
      <Section title={tr("Outdoor area")}>
        <SelectField label={tr("Type")} value={common(els, (e) => e.category)} onChange={recategorize} options={ZONE_TYPES.map((z) => [z.id, tr(z.name)])} />
        {one && <RectangleFields el={one} />}
        <Toggle label={tr("Has a roof")} value={common(els, (e) => e.roofed)} onChange={(roofed) => edit.set({ roofed })} />
        <Toggle label={tr("Show the label")} value={common(els, (e) => e.showLabel)} onChange={(showLabel) => edit.set({ showLabel })} />
        <ColorField label={tr("Plan color")} value={els[0].color} fallback={zoneType(els[0].category).color} resetLabel={tr("Use the category's color")} onLive={(color) => edit.live({ color })} onDone={done} onReset={() => edit.set({ color: null })} />
      </Section>
      <Section title={tr("Measurements")}>
        <dl>
          <Stat strong label={tr("Area")} value={formatArea(free, units)} />
          {total - free > 10_000 && <Stat label={tr("Including what lies underneath")} value={formatArea(total, units)} />}
          {one && <Stat label={tr("Perimeter")} value={formatLength(perimeterOf(one.pts), units)} />}
        </dl>
        <p className="fp-help">{common(els, (e) => e.roofed) ? tr("A roofed area counts as built area.") : tr("The part under the building or under another area is not counted.")}</p>
      </Section>
      <Section title={tr("Surface in 3D")} open={false}><FinishFields value={els[0].finish} use="floor" opacity={false} onLive={(f) => edit.live({ finish: f })} onDone={done} /></Section>
      <ShapeHelp />
    </>
  );
}

const ShapeHelp = () => {
  const tr = useTr();
  return <p className="fp-help">{tr("Drag a corner or a side to reshape. Double-click a side to add a corner, or a corner to remove it.")}</p>;
};

export function LandFields({ el }: { el: Land }) {
  const tr = useTr();
  const project = useStudio((s) => s.project);
  const { units } = project.settings;
  const edit = editor([el]);
  const [side, setSide] = useState(0);
  const n = el.pts.length;
  const at = Math.min(side, n - 1);
  const area = Math.abs(signedArea(el.pts));
  const stats = siteStats(project);
  const limit = (key: keyof Land["limits"]) => (v: number) => edit.set({ limits: { ...el.limits, [key]: v } });
  const RULES: [keyof Land["limits"], string, string, number, string | undefined][] = [
    ["coverage", "Limit building coverage", "Highest coverage", 60, "%"], ["ratio", "Limit floor area ratio", "Highest ratio", 1.2, "×"], ["green", "Require green area", "Lowest green area", 10, "%"],
  ];
  return (
    <>
      <Section title={tr("Land")}>
        <RectangleFields el={el} />
        <Toggle label={tr("Show the sizes")} value={el.showSizes} onChange={(showSizes) => edit.set({ showSizes })} />
        <dl>
          <Stat strong label={tr("Land area")} value={formatArea(area, units)} />
          <Stat label={tr("Perimeter")} value={formatLength(perimeterOf(el.pts), units)} />
          <Stat label={tr("Inside the setbacks")} value={formatArea(areaOf(buildableOf(el)), units)} />
        </dl>
      </Section>
      <Section title={tr("Setbacks")}>
        <LengthField label={tr("All sides")} value={common(el.setbacks, (v) => v)} max={1e5} step={100} onCommit={(v) => edit.set({ setbacks: el.pts.map(() => v) })} />
        <SelectField
          label={tr("Side")} value={String(at)} onChange={(v) => setSide(Number(v))}
          options={el.pts.map((p, i) => [String(i), `${i + 1}: ${formatLength(dist(p, el.pts[(i + 1) % n]), units)}, ${tr(heading(el, i))}`])}
        />
        <LengthField label={tr("Setback on this side")} value={el.setbacks[at] ?? 0} max={1e5} step={100} onCommit={(v) => edit.set({ setbacks: el.pts.map((_, i) => (i === at ? v : el.setbacks[i] ?? 0)) })} />
        <Toggle label={tr("Road on this side")} value={el.roads.includes(at)} onChange={(on) => edit.set({ roads: on ? [...el.roads, at].sort((a, b) => a - b) : el.roads.filter((r) => r !== at) })} />
      </Section>
      <Section title={tr("Building rules")}>
        {RULES.map(([key, title, field, start, suffix]) => {
          const value = el.limits[key];
          return (
            <div key={key} className="fp-rule-field">
              <Toggle label={tr(title)} value={value !== null} onChange={(on) => edit.set({ limits: { ...el.limits, [key]: on ? start : null } })} />
              {value !== null && <NumberField label={tr(field)} value={value} min={0} max={key === "ratio" ? 50 : 100} step={key === "ratio" ? 0.1 : 5} digits={2} suffix={suffix} onCommit={limit(key)} />}
            </div>
          );
        })}
        {stats && (
          <dl>
            <Stat label={tr("Building coverage")} value={percent(stats.coverage)} />
            <Stat label={tr("Floor area ratio")} value={stats.ratio.toFixed(2)} />
            <Stat label={tr("Green area")} value={percent(stats.greenShare)} />
          </dl>
        )}
        <p className="fp-help">{tr("Enter the values from your local building office. The Checks panel warns when the plan breaks one.")}</p>
      </Section>
      <ShapeHelp />
    </>
  );
}

/** Which way a side faces on the drawing. */
function heading(land: Land, i: number): string {
  const [a, b] = [land.pts[i], land.pts[(i + 1) % land.pts.length]];
  const turn = Math.sign(signedArea(land.pts)) || 1;
  const out = { x: (b.y - a.y) * turn, y: -(b.x - a.x) * turn };
  if (Math.abs(out.y) >= Math.abs(out.x)) return out.y < 0 ? "Top" : "Bottom";
  return out.x < 0 ? "Left" : "Right";
}
