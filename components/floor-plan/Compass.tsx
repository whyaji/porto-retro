"use client";

import { useMemo, useState } from "react";
import { TbRestore, TbRotate2, TbRotateClockwise2 } from "react-icons/tb";
import { compassPrims, type CompassStyle } from "@/lib/floor-plan/drawing/compass";
import { paletteFor } from "@/lib/floor-plan/drawing/prims";
import { primsToSvg } from "@/lib/floor-plan/io/render";
import { resetTurn, setNorth, sumDeg, turnProject } from "@/lib/floor-plan/model/ops";
import type { Project } from "@/lib/floor-plan/model/schema";
import { useStudio } from "@/lib/floor-plan/store";
import { done, store } from "./editing";
import { useTr } from "./i18n";
import { PAPER } from "./PlanCanvas";
import { fitPlan, useUi } from "./runtime";
import { NumberField, Popover, Segmented, SelectField, SliderField, Toggle } from "./ui";

/** The compass in the corner of the plan. It opens its own settings. */
export function CompassDial() {
  const tr = useTr();
  const { north, canvas } = useStudio((s) => s.project.settings);
  const theme = useUi((s) => s.theme);
  if (canvas.compass === "off") return null;
  const paper = canvas.background ?? PAPER[theme];
  const drawing = primsToSvg(compassPrims({ x: 0, y: 0 }, 12, north, canvas.compass, tr), paletteFor(paper));
  return (
    <div className="fp-compass-box" style={{ ["--dial" as string]: paper }}>
      <Popover
        label={tr("Compass and rotation")} triggerClass="fp-compass" width={300}
        trigger={<svg viewBox="-13 -13 26 26" aria-hidden strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: drawing }} />}
      >
        <div className="fp-form is-pop"><CompassFields /></div>
      </Popover>
    </div>
  );
}

function Heading({ title, reset }: { title: string; reset: CompassControls["resetCompass"] }) {
  const tr = useTr();
  return (
    <div className="fp-title-row">
      <h3>{title}</h3>
      <button type="button" className="fp-btn is-small" onClick={reset.run} disabled={!reset.run} aria-label={tr(reset.label)} data-tip={tr(reset.label)}>
        <TbRestore aria-hidden /><span>{tr("Reset")}</span>
      </button>
    </div>
  );
}

interface CompassControls {
  style: CompassStyle;
  north: number;
  setStyle(style: CompassStyle): void;
  point(north: number): void;
  /** Follows a slider. `done` ends it. */
  live(north: number): void;
  done?(): void;
  turn(deg: number, withNorth: boolean): void;
  /** What each reset does. Without `run` there is nothing to reset. */
  resetCompass: { label: string; run?(): void };
  resetDrawing: { label: string; run?(): void };
}

/** Compass and rotation of the project itself. */
export function CompassFields() {
  const { north, turn, canvas } = useStudio((s) => s.project.settings);
  const point = (v: number) => store().commit((p) => setNorth(p, v));
  return (
    <Controls
      style={canvas.compass} north={north} point={point} done={done}
      setStyle={(compass) => store().setView((s) => ({ ...s, canvas: { ...s.canvas, compass } }))}
      live={(v) => {
        if (!store().base) store().startDrag();
        store().previewProject((p) => setNorth(p, v));
      }}
      turn={(deg, withNorth) => {
        store().commit((p) => turnProject(p, deg, withNorth));
        fitPlan();
      }}
      resetCompass={{ label: "Point north to the top again", run: north ? () => point(0) : undefined }}
      resetDrawing={{ label: "Turn the drawing back to how it was drawn", run: turn ? () => {
        store().commit(resetTurn);
        fitPlan();
      } : undefined }}
    />
  );
}

/** Compass and rotation for one export. Starts like the project and never changes it. */
export function useExportCompass(project: Project) {
  const { north, canvas } = project.settings;
  // `carried` is the part of north that came from turning the drawing
  const [own, setOwn] = useState({ style: canvas.compass, north, deg: 0, carried: 0 });
  const turned = useMemo(() => (own.deg ? turnProject(project, own.deg, false) : project), [project, own.deg]);
  const result = useMemo<Project>(() => ({
    ...turned, settings: { ...turned.settings, north: own.north, canvas: { ...turned.settings.canvas, compass: own.style } },
  }), [turned, own.north, own.style]);
  const point = (v: number) => setOwn((o) => ({ ...o, north: sumDeg(v, 0), carried: 0 }));
  const fields = (
    <Controls
      style={own.style} north={own.north} point={point} live={point}
      setStyle={(style) => setOwn((o) => ({ ...o, style }))}
      turn={(deg, withNorth) => setOwn((o) => {
        const by = withNorth ? deg : 0;
        return { ...o, deg: sumDeg(o.deg, deg), north: sumDeg(o.north, by), carried: sumDeg(o.carried, by) };
      })}
      resetCompass={{ label: "Point north as on your plan", run: own.north === north ? undefined : () => point(north) }}
      resetDrawing={{ label: "Turn the drawing back to how it is on your plan", run: own.deg ? () => setOwn((o) => ({ ...o, deg: 0, north: sumDeg(o.north, -o.carried), carried: 0 })) : undefined }}
    />
  );
  return { project: result, fields };
}

/** Style and direction of the compass, and turning the drawing itself. */
function Controls({ style, north, setStyle, point, live, done: end, turn, resetCompass, resetDrawing }: CompassControls) {
  const tr = useTr();
  const [angle, setAngle] = useState(15);
  const [follow, setFollow] = useState(true);
  return (
    <>
      <SelectField
        label={tr("Compass")} value={style} onChange={(v) => setStyle(v as CompassStyle)}
        options={[["full", tr("All four directions")], ["arrow", tr("North arrow only")], ["off", tr("Not shown")]]}
      />
      <Heading title={tr("Turn the compass")} reset={resetCompass} />
      <Segmented
        label={tr("North points to")} value={String(north)} onChange={(v) => point(Number(v))}
        options={[["0", tr("Top")], ["90", tr("Right")], ["180", tr("Bottom")], ["270", tr("Left")]]}
      />
      <SliderField label={tr("North")} value={Math.round(north)} min={0} max={359} step={1} show={(v) => `${v}°`} onLive={live} onDone={end} />
      <NumberField label={tr("Exact angle")} value={north} min={-360} max={360} suffix="°" onCommit={point} />
      <Heading title={tr("Turn the whole drawing")} reset={resetDrawing} />
      <div className="fp-actions is-pair">
        <button type="button" className="fp-btn is-wide" onClick={() => turn(-90, follow)}><TbRotate2 aria-hidden /><span>{tr("90° left")}</span></button>
        <button type="button" className="fp-btn is-wide" onClick={() => turn(90, follow)}><TbRotateClockwise2 aria-hidden /><span>{tr("90° right")}</span></button>
      </div>
      <NumberField label={tr("Other angle")} value={angle} min={-180} max={180} suffix="°" onCommit={setAngle} />
      <button type="button" className="fp-btn is-wide" onClick={() => turn(angle, follow)} disabled={!angle}><span>{tr("Turn by {n}°", { n: angle })}</span></button>
      <Toggle label={tr("Turn the compass with it")} value={follow} onChange={setFollow} />
      <p className="fp-help">{tr("Turns every floor, the land, and all objects. Turn off the switch to keep north where it is.")}</p>
    </>
  );
}
