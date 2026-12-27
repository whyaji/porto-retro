"use client";

import { useEffect, useRef, useState } from "react";
import {
  TbArrowBigDown, TbArrowBigLeft, TbArrowBigRight, TbArrowBigUp, TbCamera, TbCube, TbEye, TbPerspective, TbSlice, TbSun, TbWalk, TbX,
} from "react-icons/tb";
import { download, fileName } from "@/lib/floor-plan/io/render";
import { formatLength } from "@/lib/floor-plan/model/units";
import { useStudio } from "@/lib/floor-plan/store";
import type { CameraPreset } from "@/lib/floor-plan/three/view";
import { useTr } from "./i18n";
import { live } from "./runtime";
import { IconButton, Popover, Segmented, SliderField, Toggle } from "./ui";

const CAMERAS: [CameraPreset, string][] = [
  ["iso-se", "From the south-east"], ["iso-sw", "From the south-west"], ["iso-ne", "From the north-east"], ["iso-nw", "From the north-west"],
  ["top", "From above"], ["south", "South side"], ["north", "North side"], ["east", "East side"], ["west", "West side"],
];
const PAD = [["KeyW", TbArrowBigUp, "Forward"], ["KeyA", TbArrowBigLeft, "Left"], ["KeyS", TbArrowBigDown, "Back"], ["KeyD", TbArrowBigRight, "Right"]] as const;

export function View3D() {
  const tr = useTr();
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [walking, setWalking] = useState(false);

  useEffect(() => {
    let dead = false;
    let scene: typeof live.scene = null;
    import("@/lib/floor-plan/three/view").then(({ SceneView }) => {
      if (dead) return;
      scene = new SceneView(host.current!, (s) => s, setWalking);
      live.scene = scene;
      setStatus("ready");
    }).catch(() => {
      if (!dead) setStatus("failed");
    });
    return () => {
      dead = true;
      scene?.destroy();
      if (live.scene === scene) live.scene = null;
    };
  }, []);

  return (
    <div className="fp-scene">
      <div ref={host} className="fp-scene-host" />
      {status !== "ready" && (
        <p className="fp-scene-note" role="status">
          {status === "loading" ? tr("Building the 3D model…") : tr("3D needs WebGL, which this browser has turned off. The 2D plan still works.")}
        </p>
      )}
      {status === "ready" && (walking ? <WalkControls /> : <SceneBar />)}
    </div>
  );
}

function WalkControls() {
  const tr = useTr();
  const press = (code: string, down: boolean) => live.scene?.hold(code, down);
  return (
    <>
      <div className="fp-float is-top">
        <span className="fp-hint">{tr("Click to look around with the mouse, or drag. W A S D to walk, Shift to run, Esc to leave.")}</span>
        <IconButton icon={TbX} label={tr("Stop walking")} text={tr("Stop walking")} keys="Esc" onClick={() => live.scene?.walk(false)} />
      </div>
      <div className="fp-pad">
        {PAD.map(([code, Icon, name]) => (
          <button
            key={code} type="button" aria-label={tr(name)} style={{ gridArea: code }}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); press(code, true); }}
            onPointerUp={() => press(code, false)} onPointerCancel={() => press(code, false)}
          ><Icon aria-hidden /></button>
        ))}
      </div>
    </>
  );
}

function SceneBar() {
  const tr = useTr();
  const project = useStudio((s) => s.project);
  const { display, units } = project.settings;
  const setView = useStudio((s) => s.setView);
  const [ortho, setOrtho] = useState(false);
  const top = project.floors.reduce((h, f) => h + f.height, 0);
  const [cut, setCut] = useState<number | null>(null);
  const patch = (p: Partial<typeof display>) => setView((s) => ({ ...s, display: { ...s.display, ...p } }));
  const section = (h: number | null) => {
    setCut(h);
    live.scene?.setSection(h);
  };

  const photo = async () => {
    const image = await live.scene?.image();
    if (image) download(image, `${fileName(project.name, "3d")}.png`);
  };
  const hour = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${h % 1 ? "30" : "00"}`;

  return (
    <div className="fp-float is-top">
      <Popover label={tr("Camera angle")} trigger={<TbCube aria-hidden />} width={210}>
        {(close) => CAMERAS.map(([id, name]) => (
          <button key={id} type="button" className="fp-item" onClick={() => { live.scene?.preset(id, project.settings.north); close(); }}>{tr(name)}</button>
        ))}
      </Popover>
      <IconButton icon={TbPerspective} label={ortho ? tr("Use perspective") : tr("Use parallel projection")} active={ortho} onClick={() => {
        live.scene?.setOrthographic(!ortho);
        setOrtho(!ortho);
      }} />
      <IconButton icon={TbWalk} label={tr("Walk through the building")} text={tr("Walk")} onClick={() => {
        setOrtho(false);
        live.scene?.walk(true);
      }} />
      <hr />
      <Segmented
        label={tr("Walls")} value={display.walls} onChange={(walls) => patch({ walls })}
        options={[["full", tr("Full")], ["cutaway", tr("Cutaway")], ["low", tr("Low")], ["hidden", tr("Hidden")]]}
      />
      <hr />
      <Popover label={tr("Cut at a height")} trigger={<TbSlice aria-hidden />} triggerClass={cut === null ? undefined : "fp-btn is-on"} width={280}>
        <Toggle label={tr("Cut the building")} value={cut !== null} onChange={(on) => section(on ? Math.round(top * 0.6) : null)} />
        {cut !== null && (
          <SliderField label={tr("Height")} value={cut} min={100} max={top + 500} step={50} show={(v) => formatLength(v, units)} onLive={section} />
        )}
      </Popover>
      <Popover label={tr("Light")} trigger={<TbSun aria-hidden />} width={300}>
        <SliderField label={tr("Time of day")} value={display.sunHour} min={5} max={20} step={0.5} show={hour} onLive={(sunHour) => patch({ sunHour })} />
        <SliderField label={tr("Sun strength")} value={display.sunPower} min={0} max={2} step={0.1} show={(v) => `${Math.round(v * 100)}%`} onLive={(sunPower) => patch({ sunPower })} />
        <Toggle label={tr("Shadows")} value={display.shadows} onChange={(shadows) => patch({ shadows })} />
        <Toggle label={tr("Lamps on")} value={display.lights} onChange={(lights) => patch({ lights })} />
      </Popover>
      <Popover label={tr("What to show")} trigger={<TbEye aria-hidden />} width={260}>
        <Toggle label={tr("Furniture")} value={display.furniture} onChange={(furniture) => patch({ furniture })} />
        <Toggle label={tr("Roof slab")} value={display.ceilings} onChange={(ceilings) => patch({ ceilings })} />
        <p className="fp-caption">{tr("Floors")}</p>
        {[...project.floors].reverse().map((f) => (
          <Toggle key={f.id} label={f.name} value={f.visible} onChange={(visible) => useStudio.getState().showFloor(f.id, visible)} />
        ))}
      </Popover>
      <IconButton icon={TbCamera} label={tr("Save a picture")} onClick={photo} />
    </div>
  );
}
