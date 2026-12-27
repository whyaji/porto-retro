"use client";

import { useState } from "react";
import { TbRestore, TbRotate2, TbRotateClockwise2 } from "react-icons/tb";
import { compassPrims, type CompassStyle } from "@/lib/floor-plan/drawing/compass";
import { paletteFor } from "@/lib/floor-plan/drawing/prims";
import { primsToSvg } from "@/lib/floor-plan/io/render";
import { resetTurn, setNorth, turnProject } from "@/lib/floor-plan/model/ops";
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

function Heading({ title, reset, disabled, onReset }: { title: string; reset: string; disabled: boolean; onReset(): void }) {
  const tr = useTr();
  return (
    <div className="fp-title-row">
      <h3>{title}</h3>
      <button type="button" className="fp-btn is-small" onClick={onReset} disabled={disabled} aria-label={reset} data-tip={reset}>
        <TbRestore aria-hidden /><span>{tr("Reset")}</span>
      </button>
    </div>
  );
}

/** Style and direction of the compass, and turning the drawing itself. */
export function CompassFields() {
  const tr = useTr();
  const { north, turn: turned, canvas } = useStudio((s) => s.project.settings);
  const [angle, setAngle] = useState(15);
  const [follow, setFollow] = useState(true);

  const live = (v: number) => {
    if (!store().base) store().startDrag();
    store().previewProject((p) => setNorth(p, v));
  };
  const turn = (deg: number) => {
    if (!deg) return;
    store().commit((p) => turnProject(p, deg, follow));
    fitPlan();
  };

  const point = (v: number) => store().commit((p) => setNorth(p, v));
  const reset = () => {
    store().commit(resetTurn);
    fitPlan();
  };

  return (
    <>
      <SelectField
        label={tr("Compass")} value={canvas.compass}
        onChange={(v) => store().setView((s) => ({ ...s, canvas: { ...s.canvas, compass: v as CompassStyle } }))}
        options={[["full", tr("All four directions")], ["arrow", tr("North arrow only")], ["off", tr("Not shown")]]}
      />
      <Heading title={tr("Turn the compass")} reset={tr("Point north to the top again")} disabled={north === 0} onReset={() => point(0)} />
      <Segmented
        label={tr("North points to")} value={String(north)} onChange={(v) => point(Number(v))}
        options={[["0", tr("Top")], ["90", tr("Right")], ["180", tr("Bottom")], ["270", tr("Left")]]}
      />
      <SliderField label={tr("North")} value={Math.round(north)} min={0} max={359} step={1} show={(v) => `${v}°`} onLive={live} onDone={done} />
      <NumberField label={tr("Exact angle")} value={north} min={-360} max={360} suffix="°" onCommit={point} />
      <Heading title={tr("Turn the whole drawing")} reset={tr("Turn the drawing back to how it was drawn")} disabled={!turned} onReset={reset} />
      <div className="fp-actions is-pair">
        <button type="button" className="fp-btn is-wide" onClick={() => turn(-90)}><TbRotate2 aria-hidden /><span>{tr("90° left")}</span></button>
        <button type="button" className="fp-btn is-wide" onClick={() => turn(90)}><TbRotateClockwise2 aria-hidden /><span>{tr("90° right")}</span></button>
      </div>
      <NumberField label={tr("Other angle")} value={angle} min={-180} max={180} suffix="°" onCommit={setAngle} />
      <button type="button" className="fp-btn is-wide" onClick={() => turn(angle)} disabled={!angle}><span>{tr("Turn by {n}°", { n: angle })}</span></button>
      <Toggle label={tr("Turn the compass with it")} value={follow} onChange={setFollow} />
      <p className="fp-help">{tr("Turns every floor, the land, and all objects. Turn off the switch to keep north where it is.")}</p>
    </>
  );
}
